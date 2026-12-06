"""Independent Google OIDC sign-in using a server-side code exchange.
A separate, unguessable polling credential keeps session tokens out of URLs.
"""
import asyncio
import hashlib
import os
import secrets
from datetime import datetime, timezone, timedelta
from urllib.parse import urlencode
import httpx
from fastapi import HTTPException, Request, Response
from fastapi.responses import HTMLResponse
from google.oauth2 import id_token
from google.auth.transport import requests as google_requests
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

def install(s):
    router = s.api_router
    def config():
        cid, secret, callback = (os.getenv(k, "") for k in ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"))
        if not cid or not secret or not callback.startswith("https://"):
            raise HTTPException(503, "Google sign-in is not configured")
        return cid, secret, callback

    @router.get("/auth/google/available")
    async def available():
        try:
            config()
            return {"available": True}
        except HTTPException:
            return {"available": False}

    @router.post("/auth/google/start")
    async def start(request: Request):
        cid, _, callback = config()
        await s.throttle_auth("google:" + (request.client.host if request.client else "unknown"), 30, 900)
        state, nonce, poll = (secrets.token_urlsafe(32) for _ in range(3))
        verifier = secrets.token_urlsafe(48)
        import base64
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        await s.db.google_flows.insert_one({"state":state,"nonce":nonce,"poll_hash":hashlib.sha256(poll.encode()).hexdigest(),"verifier":verifier,"status":"pending","expires_at":datetime.now(timezone.utc)+timedelta(minutes=10)})
        params = {"client_id":cid,"redirect_uri":callback,"response_type":"code","scope":"openid email profile","state":state,"nonce":nonce,"code_challenge":challenge,"code_challenge_method":"S256","prompt":"select_account"}
        return {"url":"https://accounts.google.com/o/oauth2/v2/auth?"+urlencode(params),"poll_token":poll}

    @router.get("/auth/google/callback", response_class=HTMLResponse)
    async def callback(state: str, code: str = "", error: str = ""):
        cid, secret, redirect = config()
        row = await s.db.google_flows.find_one_and_update({"state":state,"status":"pending","expires_at":{"$gt":datetime.now(timezone.utc)}},{"$set":{"status":"processing"}},return_document=ReturnDocument.AFTER)
        if not row:
            return HTMLResponse("Sign-in request expired. Return to Splitwisely.",status_code=400)
        try:
            if error or not code:
                raise ValueError("Authorization declined")
            async with httpx.AsyncClient(timeout=15) as client:
                response = await client.post("https://oauth2.googleapis.com/token",data={"code":code,"client_id":cid,"client_secret":secret,"redirect_uri":redirect,"grant_type":"authorization_code","code_verifier":row["verifier"]})
                response.raise_for_status()
            claims = await asyncio.to_thread(id_token.verify_oauth2_token,response.json()["id_token"],google_requests.Request(),cid)
            if claims.get("nonce")!=row["nonce"] or claims.get("email_verified") is not True or not claims.get("sub"):
                raise ValueError("Unverified identity")
            email=s.normalized_email(claims["email"])
            subject=claims["sub"]
            authoritative=email.endswith("@gmail.com") or bool(claims.get("hd"))
            # Never merge an existing unverified password account into a Google identity.
            user=await s.db.users.find_one({"google_sub":subject,"deleted_at":{"$exists":False}})
            if not user:
                existing=await s.db.users.find_one({"email":email})
                if existing:
                    if not authoritative or existing.get("deleted_at") or existing.get("google_sub") not in (None,subject) or (not existing.get("is_placeholder") and not existing.get("email_verified")):
                        raise ValueError("Existing account requires verified recovery")
                    uid=existing["user_id"]
                    result=await s.db.users.update_one({"user_id":uid,"google_sub":{"$exists":False},"deleted_at":{"$exists":False}},{"$set":{"google_sub":subject,"email_verified":True,"is_placeholder":False}})
                    if not result.modified_count:
                        raise ValueError("Account changed")
                else:
                    if not authoritative:
                        raise ValueError("Use email verification for this Google identity")
                    import uuid
                    uid="user_"+uuid.uuid4().hex
                    await s.db.users.insert_one({"user_id":uid,"email":email,"name":str(claims.get("name") or email.split("@")[0])[:100],"google_sub":subject,"email_verified":True,"password_hash":"","default_currency":"USD","created_at":datetime.now(timezone.utc)})
            else:
                uid=user["user_id"]
            await s.db.google_flows.update_one({"_id":row["_id"]},{"$set":{"status":"ready","user_id":uid},"$unset":{"verifier":"","nonce":""}})
            return HTMLResponse("Sign-in complete. Close this tab or browser and return to Splitwisely.",headers={"Cache-Control":"no-store"})
        except Exception:
            await s.db.google_flows.update_one({"_id":row["_id"]},{"$set":{"status":"failed"},"$unset":{"verifier":"","nonce":""}})
            return HTMLResponse("Sign-in could not be completed. Return to Splitwisely and try again or use email recovery.",status_code=400,headers={"Cache-Control":"no-store"})

    @router.post("/auth/google/finish")
    async def finish(request: Request,response: Response):
        body=await request.json()
        poll=body.get("poll_token","")
        if not isinstance(poll,str) or len(poll)>100:
            raise HTTPException(400,"Invalid sign-in request")
        query={"poll_hash":hashlib.sha256(poll.encode()).hexdigest(),"expires_at":{"$gt":datetime.now(timezone.utc)}}
        row=await s.db.google_flows.find_one(query)
        if not row or row["status"] in {"failed","consumed"}:
            raise HTTPException(400,"Sign-in expired or failed")
        if row["status"]!="ready":
            return {"status":"pending"}
        user=await s.db.users.find_one({"user_id":row["user_id"],"deleted_at":{"$exists":False}})
        if not user:
            raise HTTPException(400,"Account unavailable")
        consumed=await s.db.google_flows.update_one({**query,"status":"ready"},{"$set":{"status":"consumed"}})
        if not consumed.modified_count:
            raise HTTPException(409,"Sign-in already used")
        token=await s.create_session(user["user_id"],response)
        return {"status":"ready","token":token,"user_id":user["user_id"],"email":user.get("email",""),"name":user["name"]}
