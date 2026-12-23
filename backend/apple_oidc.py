"""Native iOS sign-in. Use fresh authorization for deletion instead of storing Apple tokens."""
import asyncio
from datetime import datetime, timedelta, timezone
import os
import secrets
import uuid

from fastapi import HTTPException, Request, Response
import httpx
import jwt
from pymongo.errors import DuplicateKeyError

APPLE = "https://appleid.apple.com"
keys = jwt.PyJWKClient(APPLE + "/auth/keys", timeout=10)


def configured():
    return all(os.getenv(key) for key in ("APPLE_BUNDLE_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"))


def credentials():
    if not configured():
        raise HTTPException(503, "Apple sign-in is unavailable")
    now = datetime.now(timezone.utc)
    bundle = os.environ["APPLE_BUNDLE_ID"]
    secret = jwt.encode({"iss": os.environ["APPLE_TEAM_ID"], "iat": now, "exp": now + timedelta(minutes=5),
                         "aud": APPLE, "sub": bundle}, os.environ["APPLE_PRIVATE_KEY"].replace("\\n", "\n"),
                        algorithm="ES256", headers={"kid": os.environ["APPLE_KEY_ID"]})
    return {"client_id": bundle, "client_secret": secret}


def verify_identity(token, audience):
    key = keys.get_signing_key_from_jwt(token).key
    return jwt.decode(token, key, algorithms=["RS256"], audience=audience, issuer=APPLE,
                      options={"require": ["exp", "iat", "sub", "nonce"]})


async def exchange(s, body, deleting=None):
    nonce, code = body.get("nonce"), body.get("authorization_code")
    if not isinstance(nonce, str) or not isinstance(code, str) or not 1 <= len(code) <= 4096:
        raise HTTPException(400, "Authorize with Apple first")
    challenge = await s.db.apple_flows.find_one_and_delete({
        "_id": nonce, "expires_at": {"$gt": datetime.now(timezone.utc)}})
    if not challenge:
        raise HTTPException(400, "This sign-in has expired. Try again.")
    try:
        auth = credentials()
        async with httpx.AsyncClient(timeout=12) as client:
            result = await client.post(APPLE + "/auth/token", data={
                **auth, "code": code, "grant_type": "authorization_code"})
            result.raise_for_status()
            tokens = result.json()
            claims = await asyncio.to_thread(verify_identity, tokens["id_token"], auth["client_id"])
            if not claims.get("sub") or claims.get("nonce") != nonce:
                raise ValueError()
            if deleting:
                if claims["sub"] != deleting:
                    raise ValueError()
                revoked = await client.post(APPLE + "/auth/revoke", data={
                    **auth, "token": tokens["refresh_token"], "token_type_hint": "refresh_token"})
                revoked.raise_for_status()
            return claims
    except (jwt.InvalidTokenError, KeyError, ValueError):
        raise HTTPException(401, "Could not verify this Apple account")
    except (httpx.HTTPError, jwt.PyJWTError):
        raise HTTPException(503, "Apple authorization failed. Please retry.")


def install(s):
    @s.api_router.post("/auth/apple/start")
    async def start(request: Request):
        if not configured():
            raise HTTPException(503, "Apple sign-in is unavailable")
        await s.throttle_auth("apple:" + (request.client.host if request.client else "unknown"), 30, 900)
        nonce = secrets.token_urlsafe(32)
        await s.db.apple_flows.insert_one({"_id": nonce, "expires_at": datetime.now(timezone.utc)+timedelta(minutes=5)})
        return {"nonce": nonce}

    @s.api_router.post("/auth/apple/finish")
    async def finish(request: Request, response: Response):
        body = await request.json()
        claims = await exchange(s, body)
        user = await s.db.users.find_one({"apple_sub": claims["sub"], "deleted_at": {"$exists": False}})
        if not user:
            if claims.get("email_verified") not in (True, "true") or not claims.get("email"):
                raise HTTPException(400, "Share a verified email address to create an account")
            email = s.normalized_email(claims["email"])
            name = body.get("name")
            user = {"user_id": "user_"+uuid.uuid4().hex, "apple_sub": claims["sub"], "email": email,
                    "email_verified": True, "password_hash": "", "default_currency": "USD",
                    "name": (name.strip()[:100] if isinstance(name, str) else "") or "Apple user",
                    "created_at": datetime.now(timezone.utc)}
            try:
                await s.db.users.insert_one(user)
            except DuplicateKeyError:
                raise HTTPException(409, "An account already exists. Use its original sign-in method.")
        token = await s.create_session(user["user_id"], response)
        return {**{k:user[k] for k in ("user_id","name","email")}, "token":token}
