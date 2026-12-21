from fastapi import FastAPI, APIRouter, HTTPException, Request, Response
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import uuid
import httpx
import json
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict
from datetime import datetime, timezone, timedelta
import bcrypt
import asyncio
import calendar
import hashlib
import secrets
import smtplib
import ssl
from email.message import EmailMessage
from email_validator import validate_email, EmailNotValidError
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
import re
from decimal import Decimal, InvalidOperation, ROUND_FLOOR

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# Environment variables - required for deployment
mongo_url = os.environ.get('MONGO_URL')
if not mongo_url:
    mongo_url = 'mongodb://localhost:27017'  # Local development fallback
    
client = AsyncIOMotorClient(mongo_url, tz_aware=True)

db_name = os.environ.get('DB_NAME')
if not db_name:
    db_name = 'test_database'  # Local development fallback
    
db = client[db_name]

APP_ENV = os.getenv("APP_ENV", "development").lower()
PRODUCTION = APP_ENV == "production"
SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_FROM = os.getenv("SMTP_FROM", "")
SMTP_ENABLED = bool(SMTP_HOST and SMTP_FROM)
JWT_SECRET = os.environ.get('JWT_SECRET', '')
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

# Expo push gateway; in-app notifications work without a device token.
EXPO_PUSH_ACCESS_TOKEN = os.getenv("EXPO_PUSH_ACCESS_TOKEN", "")
push_client = httpx.AsyncClient(base_url="https://exp.host", timeout=10.0)

# Twilio Configuration (optional - for production SMS)
TWILIO_ACCOUNT_SID = os.environ.get('TWILIO_ACCOUNT_SID', '')
TWILIO_AUTH_TOKEN = os.environ.get('TWILIO_AUTH_TOKEN', '')
TWILIO_VERIFY_SERVICE = os.environ.get('TWILIO_VERIFY_SERVICE', '')
USE_MOCK_OTP = os.getenv("ALLOW_DEV_OTP", "").lower() == "true" and os.getenv("APP_ENV", "development") == "development"
OTP_CONFIGURED = bool(TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SERVICE)

# Currency exchange rates cache
exchange_rates_cache = {
    "rates": {},
    "last_updated": None,
    "base": "USD"
}

# Initialize Twilio client if configured
twilio_client = None
if OTP_CONFIGURED and not USE_MOCK_OTP:
    try:
        from twilio.rest import Client
        twilio_client = Client(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN)
    except ImportError:
        logging.warning("Twilio not installed; phone authentication unavailable")

app = FastAPI()
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ─── MODELS ───────────────────────────────────────────────
class UserCreate(BaseModel):
    name: str
    email: str
    password: str

class UserLogin(BaseModel):
    email: str
    password: str

# Phone OTP Models
class PhoneOTPRequest(BaseModel):
    phone_number: str

class PhoneOTPVerify(BaseModel):
    phone_number: str
    code: str

class PhoneLoginRequest(BaseModel):
    phone_number: str
    code: str

class LinkPhoneRequest(BaseModel):
    phone_number: str
    code: str

class AddMemberRequest(BaseModel):
    identifier: str  # email or phone number
    name: Optional[str] = None

class GroupCreate(BaseModel):
    name: str
    member_emails: List[str] = []
    member_identifiers: List[str] = []  # Can be emails or phone numbers

class ExpenseCreate(BaseModel):
    group_id: str
    description: str
    amount: float
    currency: str = "USD"
    category: str = "General"
    paid_by: str
    payments: List[Dict] = Field(default_factory=list)
    split_type: str = "equal"
    splits: List[Dict] = []
    notes: str = ""
    operation_id: Optional[str] = None
    expected_user_id: Optional[str] = None
    expense_date: Optional[str] = None
    fx_quote_id: Optional[str] = None
    receipt_items: List[Dict] = Field(default_factory=list)

class SettlementCreate(BaseModel):
    group_id: str
    from_user: str
    to_user: str
    amount: float
    currency: str = "USD"

# ─── CATEGORIES & CURRENCIES ─────────────────────────────
CATEGORIES = [
    "Food & Drink", "Groceries", "Transportation", "Entertainment",
    "Shopping", "Utilities", "Rent", "Travel", "Healthcare",
    "Education", "Personal", "Sports", "Gifts", "Business", "Others"
]

CURRENCIES = [
    {"code": "USD", "symbol": "$", "name": "US Dollar"},
    {"code": "EUR", "symbol": "€", "name": "Euro"},
    {"code": "GBP", "symbol": "£", "name": "British Pound"},
    {"code": "INR", "symbol": "₹", "name": "Indian Rupee"},
    {"code": "JPY", "symbol": "¥", "name": "Japanese Yen"},
    {"code": "CAD", "symbol": "C$", "name": "Canadian Dollar"},
    {"code": "AUD", "symbol": "A$", "name": "Australian Dollar"},
    {"code": "CHF", "symbol": "Fr", "name": "Swiss Franc"},
    {"code": "CNY", "symbol": "¥", "name": "Chinese Yuan"},
    {"code": "SGD", "symbol": "S$", "name": "Singapore Dollar"},
    {"code": "AED", "symbol": "د.إ", "name": "UAE Dirham"},
    {"code": "BRL", "symbol": "R$", "name": "Brazilian Real"},
    {"code": "MXN", "symbol": "Mex$", "name": "Mexican Peso"},
    {"code": "KRW", "symbol": "₩", "name": "South Korean Won"},
    {"code": "THB", "symbol": "฿", "name": "Thai Baht"},
]

# Supported tender currencies with zero or two decimal places. Three-decimal
# currencies are deliberately excluded until every legacy UI/ledger is migrated.
from babel.numbers import get_currency_name, get_currency_symbol, get_currency_precision
EXTRA_CODES = "AFN ALL AMD ANG AOA ARS AWG AZN BAM BBD BDT BGN BIF BMD BND BOB BSD BTN BWP BYN BZD CDF CLP COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB FJD FKP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS IQD IRR ISK JMD KES KGS KHR KMF KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SHP SLE SOS SRD SSP STN SVC SYP SZL TJS TMT TOP TRY TTD TWD TZS UAH UGX UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW"
for code in EXTRA_CODES.split():
    if code not in {c["code"] for c in CURRENCIES} and get_currency_precision(code) in (0,2):
        CURRENCIES.append({"code":code,"name":get_currency_name(code,locale="en"),"symbol":get_currency_symbol(code,locale="en")})
CURRENCIES.sort(key=lambda row:row["code"])

# ─── AUTH HELPER ──────────────────────────────────────────
async def get_current_user(request: Request) -> dict:
    token = None
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header[7:]
    if not token:
        token = request.cookies.get("session_token")
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")

    expires_at = session["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")

    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user or user.get("deleted_at"):
        raise HTTPException(status_code=401, detail="User not found")
    return user

async def require_group(group_id: str, user: dict, owner: bool = False) -> dict:
    group = await db.groups.find_one({"group_id": group_id, "members.user_id": user["user_id"]}, {"_id": 0})
    if not group:
        raise HTTPException(404, "Group not found")
    if owner and group.get("created_by") != user["user_id"]:
        raise HTTPException(403, "Only the group owner can perform this action")
    return group

def guest_aliases(group):
    return {m["guest_id"]: m["user_id"] for m in group["members"] if m.get("guest_id")}


def resolve_participants(row, aliases):
    """Resolve historical participant IDs without rewriting original ledger entries."""
    if not aliases:
        return row
    for key in ("paid_by", "from_user", "to_user"):
        if row.get(key) in aliases:
            row[key] = aliases[row[key]]
    for field in ("payments", "splits"):
        for part in row.get(field) or []:
            part["user_id"] = aliases.get(part["user_id"], part["user_id"])
    for item in row.get("receipt_items") or []:
        item["participants"] = [aliases.get(uid, uid) for uid in item["participants"]]
    return row


async def require_expense(expense_id: str, user: dict, include_deleted: bool = False) -> dict:
    query = {"expense_id": expense_id}
    if not include_deleted:
        query["deleted_at"] = {"$exists": False}
    expense = await db.expenses.find_one(query, {"_id": 0})
    if not expense:
        raise HTTPException(404, "Expense not found")
    group = await require_group(expense["group_id"], user)
    return resolve_participants(expense, guest_aliases(group))

def amount_units(value, currency: str = "USD", positive: bool = True) -> int:
    if not isinstance(currency,str) or currency not in {c["code"] for c in CURRENCIES}:
        raise HTTPException(400, "Unsupported currency")
    scale = 10 ** get_currency_precision(currency)
    try:
        d = Decimal(str(value))
        units = d * scale
        if not d.is_finite() or units != units.to_integral_value() or d > Decimal("1000000000") or d < 0 or (positive and d == 0):
            raise ValueError()
        return int(units)
    except (InvalidOperation, ValueError, TypeError, OverflowError):
        raise HTTPException(400, "Invalid amount or currency precision")

def validated_payments(amount, currency, paid_by, payments, member_ids):
    total = amount_units(amount, currency)
    if not payments:
        if paid_by not in member_ids:
            raise HTTPException(400, "Payer must be a group member")
        return [{"user_id": paid_by, "amount": units_amount(total, currency)}]
    if not isinstance(payments, list) or not all(isinstance(p, dict) for p in payments):
        raise HTTPException(400, "Invalid payments")
    ids = [p.get("user_id") for p in payments]
    if any(not isinstance(uid, str) or uid not in member_ids for uid in ids) or len(set(ids)) != len(ids):
        raise HTTPException(400, "Payers must be unique group members")
    parts = [amount_units(p.get("amount"), currency, positive=False) for p in payments]
    if sum(parts) != total:
        raise HTTPException(400, "Payments must add up to expense amount")
    return [{"user_id": uid, "amount": units_amount(n, currency)} for uid, n in zip(ids, parts) if n > 0]

def units_amount(units: int, currency: str) -> float:
    return units / (10 ** get_currency_precision(currency))

def validated_splits(amount, currency, split_type, raw_splits, member_ids):
    total = amount_units(amount, currency)
    if split_type == "equal":
        entries = raw_splits or [{"user_id": uid} for uid in member_ids]
        weights = [Decimal(1)] * len(entries)
    elif split_type in {"percentage", "shares", "exact"}:
        entries = raw_splits
        if not entries or not all(isinstance(x, dict) for x in entries):
            raise HTTPException(400, "Splits required")
        key = {"percentage": "percentage", "shares": "shares", "exact": "amount"}[split_type]
        try:
            weights = [Decimal(str(x[key])) for x in entries]
            if any(not w.is_finite() or w < 0 or w > Decimal("1000000000") for w in weights):
                raise ValueError()
        except (InvalidOperation, ValueError, KeyError, TypeError):
            raise HTTPException(400, "Invalid split values")
    else:
        raise HTTPException(400, "Invalid split type")
    if not all(isinstance(x, dict) for x in entries):
        raise HTTPException(400, "Invalid split participants")
    ids = [x.get("user_id") for x in entries]
    if not ids or any(not isinstance(uid, str) or uid not in member_ids for uid in ids) or len(set(ids)) != len(ids):
        raise HTTPException(400, "Split participants must be unique group members")
    if split_type == "exact":
        parts = [amount_units(w, currency, positive=False) for w in weights]
        if sum(parts) != total:
            raise HTTPException(400, "Exact splits must add up to expense amount")
    else:
        denominator = sum(weights)
        if denominator <= 0 or (split_type == "percentage" and denominator != 100):
            raise HTTPException(400, "Invalid split total")
        quotas = [Decimal(total) * w / denominator for w in weights]
        parts = [int(q.to_integral_value(rounding=ROUND_FLOOR)) for q in quotas]
        order = sorted(range(len(parts)), key=lambda i: (-(quotas[i] - parts[i]), ids[i]))
        for i in order[:total - sum(parts)]:
            parts[i] += 1
    result = []
    for i, uid in enumerate(ids):
        item = {"user_id": uid, "amount": units_amount(parts[i], currency)}
        if split_type in {"percentage", "shares"}:
            item[split_type] = float(weights[i])
        result.append(item)
    return result

async def create_session(user_id: str, response: Response) -> str:
    session_token = f"st_{uuid.uuid4().hex}"
    await db.user_sessions.insert_one({
        "session_token": session_token,
        "user_id": user_id,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        "created_at": datetime.now(timezone.utc)
    })
    response.set_cookie("session_token", session_token, path="/", secure=PRODUCTION, samesite="lax", httponly=True, max_age=7*24*3600)
    return session_token

# ─── AUTH ROUTES ──────────────────────────────────────────
def normalized_email(value):
    try:
        return validate_email(str(value).strip(), check_deliverability=False, test_environment=not PRODUCTION).normalized.lower()
    except EmailNotValidError:
        raise HTTPException(400, "Invalid email address")

def password_bytes(value):
    if not isinstance(value, str) or len(value) < 8 or len(value.encode("utf-8")) > 72:
        raise HTTPException(400, "Password must have at least 8 characters and at most 72 UTF-8 bytes")
    return value.encode("utf-8")

def send_email_message(address, subject, body):
    if not SMTP_ENABLED:
        raise RuntimeError("Email service not configured")
    message = EmailMessage()
    message["From"] = SMTP_FROM
    message["To"] = address
    message["Subject"] = subject
    message.set_content(body)
    context = ssl.create_default_context()
    port = int(os.getenv("SMTP_PORT", "587"))
    username = os.getenv("SMTP_USERNAME", "")
    password = os.getenv("SMTP_PASSWORD", "")
    if os.getenv("SMTP_SSL", "false").lower() == "true":
        connection = smtplib.SMTP_SSL(SMTP_HOST, port, timeout=15, context=context)
    else:
        connection = smtplib.SMTP(SMTP_HOST, port, timeout=15)
    with connection as smtp:
        if os.getenv("SMTP_SSL", "false").lower() != "true":
            # Always use encrypted SMTP outside explicit local development.
            if PRODUCTION or os.getenv("SMTP_STARTTLS", "true").lower() == "true":
                smtp.starttls(context=context)
        if username:
            smtp.login(username, password)
        smtp.send_message(message)

async def throttle_auth(key, limit, window_seconds):
    now = datetime.now(timezone.utc)
    bucket = int(now.timestamp()) // window_seconds
    identifier = hashlib.sha256(f"{key}:{window_seconds}:{bucket}".encode()).hexdigest()
    try:
        row = await db.auth_rate_limits.find_one_and_update(
            {"_id": identifier}, {"$inc": {"count": 1}, "$setOnInsert": {"expires_at": now + timedelta(seconds=window_seconds * 2)}},
            upsert=True, return_document=ReturnDocument.AFTER)
    except DuplicateKeyError:
        row = await db.auth_rate_limits.find_one_and_update({"_id": identifier}, {"$inc": {"count": 1}}, return_document=ReturnDocument.AFTER)
    if row["count"] > limit:
        raise HTTPException(429, "Too many attempts. Please try again later.")

async def issue_email_challenge(email, purpose, payload):
    if not SMTP_ENABLED:
        raise HTTPException(503, "Email verification is not configured")
    await throttle_auth(f"email:{purpose}:{email}", 3, 900)
    code = f"{secrets.randbelow(1000000):06d}"
    challenge_id = secrets.token_urlsafe(24)
    code_hash = await asyncio.to_thread(bcrypt.hashpw, code.encode(), bcrypt.gensalt())
    await db.email_challenges.insert_one({"challenge_id": challenge_id, "email": email, "purpose": purpose, "payload": payload, "code_hash": code_hash.decode(),
        "attempts": 0, "used": False, "expires_at": datetime.now(timezone.utc) + timedelta(minutes=15)})
    try:
        await asyncio.to_thread(send_email_message, email, "Splitwisely verification code", f"Your Splitwisely code is {code}. It expires in 15 minutes. Never share this code with anyone. If you did not request it, ignore this message.")
    except Exception:
        await db.email_challenges.delete_one({"challenge_id": challenge_id})
        logger.warning("Email delivery failed", exc_info=True)
        raise HTTPException(503, "Email could not be delivered. Please try later.")
    return challenge_id

async def consume_email_challenge(challenge_id, code, purpose):
    if not isinstance(challenge_id, str) or len(challenge_id) > 100 or not isinstance(code, str) or not re.fullmatch(r"[0-9]{6}", code):
        raise HTTPException(400, "Invalid verification code")
    now = datetime.now(timezone.utc)
    row = await db.email_challenges.find_one_and_update(
        {"challenge_id": challenge_id, "purpose": purpose, "used": False, "expires_at": {"$gt": now}, "attempts": {"$lt": 5}},
        {"$inc": {"attempts": 1}}, return_document=ReturnDocument.AFTER)
    if not row or not await asyncio.to_thread(bcrypt.checkpw, code.encode(), row["code_hash"].encode()):
        raise HTTPException(400, "Invalid or expired verification code")
    consumed = await db.email_challenges.update_one({"_id": row["_id"], "used": False, "expires_at": {"$gt": datetime.now(timezone.utc)}}, {"$set": {"used": True}})
    if not consumed.modified_count:
        raise HTTPException(400, "Verification code already used")
    return row

async def create_verified_account(email, name, password_hash, response, verified=False):
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        # A placeholder may contain financial history; never claim it without email proof.
        if not verified or not existing.get("is_placeholder") or existing.get("password_hash"):
            raise HTTPException(409, "Email already registered. Sign in or reset your password.")
        user_id = existing["user_id"]
        result = await db.users.update_one({"user_id": user_id, "is_placeholder": True, "$or": [{"password_hash": ""}, {"password_hash": {"$exists": False}}]},
            {"$set": {"name": name, "password_hash": password_hash, "is_placeholder": False, "email_verified": True}})
        if not result.modified_count:
            raise HTTPException(409, "Account already registered")
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        try:
            await db.users.insert_one({"user_id": user_id, "email": email, "name": name, "password_hash": password_hash, "email_verified": verified,
                "picture": "", "default_currency": "USD", "created_at": datetime.now(timezone.utc)})
        except DuplicateKeyError:
            raise HTTPException(409, "Email already registered")
    token = await create_session(user_id, response)
    return {"user_id": user_id, "email": email, "name": name, "token": token}

@api_router.post("/auth/signup")
async def signup(data: UserCreate, response: Response, request: Request):
    email = normalized_email(data.email)
    name = data.name.strip()
    if not 1 <= len(name) <= 100:
        raise HTTPException(400, "Enter a valid name")
    password = password_bytes(data.password)
    await throttle_auth("signup-ip:" + (request.client.host if request.client else "unknown"), 20, 900)
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing and (not existing.get("is_placeholder") or existing.get("password_hash")):
        raise HTTPException(409, "Email already registered. Sign in or reset your password.")
    password_hash = (await asyncio.to_thread(bcrypt.hashpw, password, bcrypt.gensalt())).decode()
    if SMTP_ENABLED or PRODUCTION or existing:
        challenge = await issue_email_challenge(email, "signup", {"name": name, "password_hash": password_hash})
        return {"verification_required": True, "challenge_id": challenge, "email": email}
    return await create_verified_account(email, name, password_hash, response)

@api_router.post("/auth/signup/verify")
async def verify_signup(request: Request, response: Response):
    body = await request.json()
    row = await consume_email_challenge(body.get("challenge_id"), body.get("code"), "signup")
    return await create_verified_account(row["email"], row["payload"]["name"], row["payload"]["password_hash"], response, verified=True)

@api_router.post("/auth/login")
async def login(data: UserLogin, response: Response, request: Request):
    email = normalized_email(data.email)
    await throttle_auth("login-email:" + email, 12, 900)
    await throttle_auth("login-ip:" + (request.client.host if request.client else "unknown"), 60, 900)
    user = await db.users.find_one({"email": email}, {"_id": 0})
    if not user or not user.get("password_hash") or len(data.password.encode("utf-8")) > 72:
        raise HTTPException(401, "Invalid credentials")
    if not await asyncio.to_thread(bcrypt.checkpw, data.password.encode(), user["password_hash"].encode()):
        raise HTTPException(401, "Invalid credentials")
    if PRODUCTION and not user.get("email_verified"):
        raise HTTPException(403, "Verify your email by resetting your password before signing in")
    token = await create_session(user["user_id"], response)
    return {"user_id": user["user_id"], "email": user["email"], "name": user["name"], "token": token}

@api_router.post("/auth/password-reset/request")
async def request_password_reset(request: Request):
    body = await request.json()
    email = normalized_email(body.get("email"))
    if not SMTP_ENABLED:
        raise HTTPException(503, "Password recovery is not configured")
    await throttle_auth("reset-ip:" + (request.client.host if request.client else "unknown"), 15, 900)
    user = await db.users.find_one({"email": email, "is_placeholder": {"$ne": True}}, {"_id": 0})
    if user and user.get("password_hash"):
        challenge = await issue_email_challenge(email, "reset", {"user_id": user["user_id"]})
    else:
        await throttle_auth(f"email:reset:{email}", 3, 900)
        challenge = secrets.token_urlsafe(24)
    return {"challenge_id": challenge, "message": "If this email belongs to an eligible account, a code has been sent."}

@api_router.post("/auth/password-reset/confirm")
async def confirm_password_reset(request: Request):
    body = await request.json()
    password = password_bytes(body.get("password"))
    row = await consume_email_challenge(body.get("challenge_id"), body.get("code"), "reset")
    password_hash = (await asyncio.to_thread(bcrypt.hashpw, password, bcrypt.gensalt())).decode()
    uid = row["payload"]["user_id"]
    updated = await db.users.update_one({"user_id": uid, "email": row["email"], "is_placeholder": {"$ne": True}}, {"$set": {"password_hash": password_hash, "email_verified": True}})
    if not updated.matched_count:
        raise HTTPException(400, "Account no longer exists")
    await db.user_sessions.delete_many({"user_id": uid})
    return {"message": "Password updated. Sign in with the new password."}

@api_router.post("/auth/google-session")
async def google_session(request: Request, response: Response):
    if PRODUCTION or os.getenv("ALLOW_LEGACY_GOOGLE_AUTH", "false").lower() != "true":
        raise HTTPException(503, "Legacy Google login is disabled; use a verified sign-in method")
    body = await request.json()
    session_id = body.get("session_id")
    if not session_id:
        raise HTTPException(status_code=400, detail="session_id required")

    async with httpx.AsyncClient() as http_client:
        resp = await http_client.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": session_id}
        )
        if resp.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid session_id")
        auth_data = resp.json()

    email = auth_data["email"].lower()
    name = auth_data.get("name", "")
    picture = auth_data.get("picture", "")

    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one({"email": email}, {"$set": {"name": name, "picture": picture}})
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id, "email": email, "name": name,
            "picture": picture, "password_hash": "", "default_currency": "USD",
            "created_at": datetime.now(timezone.utc)
        })

    token = await create_session(user_id, response)
    return {"user_id": user_id, "email": email, "name": name, "token": token, "picture": picture}

@api_router.get("/auth/me")
async def get_me(request: Request):
    user = await get_current_user(request)
    return {k:v for k,v in user.items() if k not in {"password_hash","google_sub"}}

@api_router.post("/auth/logout")
async def logout(request: Request, response: Response):
    token = None
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header[7:]
    if not token:
        token = request.cookies.get("session_token")
    if token:
        await db.user_sessions.delete_one({"session_token": token})
    response.delete_cookie("session_token", path="/")
    return {"message": "Logged out"}

# ─── PHONE OTP ROUTES ─────────────────────────────────────
@api_router.post("/auth/phone/send-otp")
async def send_phone_otp(data: PhoneOTPRequest):
    """Send OTP to phone number for verification"""
    if not USE_MOCK_OTP and twilio_client is None:
        raise HTTPException(503, "Phone verification is not configured")
    phone = data.phone_number.strip()
    if not re.fullmatch(r"\+[1-9][0-9]{6,14}", phone):
        raise HTTPException(400, "Invalid phone number")
    if not phone.startswith('+'):
        raise HTTPException(status_code=400, detail="Phone number must include country code (e.g., +1234567890)")
    
    if USE_MOCK_OTP:
        # Mock OTP for development - store OTP in database
        otp_code = "123456"  # Fixed code for testing
        await db.phone_otps.update_one(
            {"phone_number": phone},
            {
                "$set": {
                    "phone_number": phone,
                    "code": otp_code,
                    "created_at": datetime.now(timezone.utc),
                    "expires_at": datetime.now(timezone.utc) + timedelta(minutes=10),
                    "verified": False
                }
            },
            upsert=True
        )
        logger.info(f"[MOCK OTP] Sent OTP {otp_code} to {phone}")
        return {"status": "pending", "mock": True, "message": "Development mode: Use code 123456"}
    else:
        # Real Twilio OTP
        try:
            verification = twilio_client.verify.services(TWILIO_VERIFY_SERVICE) \
                .verifications.create(to=phone, channel="sms")
            return {"status": verification.status}
        except Exception as e:
            logger.error(f"Twilio error: {e}")
            raise HTTPException(status_code=400, detail=str(e))

@api_router.post("/auth/phone/verify-otp")
async def verify_phone_otp(data: PhoneOTPVerify):
    """Verify OTP code"""
    if not USE_MOCK_OTP and twilio_client is None:
        raise HTTPException(503, "Phone verification is not configured")
    phone = data.phone_number.strip()
    if not re.fullmatch(r"\+[1-9][0-9]{6,14}", phone):
        raise HTTPException(400, "Invalid phone number")
    code = data.code.strip()
    
    if USE_MOCK_OTP:
        # Check mock OTP from database
        otp_record = await db.phone_otps.find_one({"phone_number": phone})
        if not otp_record:
            return {"valid": False, "message": "No OTP sent to this number"}
        
        expires_at = otp_record.get("expires_at")
        if isinstance(expires_at, str):
            expires_at = datetime.fromisoformat(expires_at)
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
            
        if expires_at < datetime.now(timezone.utc):
            return {"valid": False, "message": "OTP expired"}
        
        if otp_record.get("code") == code:
            await db.phone_otps.update_one(
                {"phone_number": phone},
                {"$set": {"verified": True}}
            )
            return {"valid": True}
        return {"valid": False, "message": "Invalid OTP code"}
    else:
        # Real Twilio verification
        try:
            check = twilio_client.verify.services(TWILIO_VERIFY_SERVICE) \
                .verification_checks.create(to=phone, code=code)
            return {"valid": check.status == "approved"}
        except Exception as e:
            logger.error(f"Twilio verify error: {e}")
            return {"valid": False, "message": str(e)}

@api_router.post("/auth/phone/login")
async def phone_login(data: PhoneLoginRequest, response: Response):
    """Login or register with phone number"""
    if not USE_MOCK_OTP and twilio_client is None:
        raise HTTPException(503, "Phone verification is not configured")
    phone = data.phone_number.strip()
    if not re.fullmatch(r"\+[1-9][0-9]{6,14}", phone):
        raise HTTPException(400, "Invalid phone number")
    code = data.code.strip()
    
    # First verify OTP
    if USE_MOCK_OTP:
        otp_record = await db.phone_otps.find_one({"phone_number": phone})
        if not otp_record or otp_record.get("code") != code:
            raise HTTPException(status_code=401, detail="Invalid OTP")
        
        expires_at = otp_record.get("expires_at")
        if isinstance(expires_at, str):
            expires_at = datetime.fromisoformat(expires_at)
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < datetime.now(timezone.utc):
            raise HTTPException(status_code=401, detail="OTP expired")
    else:
        try:
            check = twilio_client.verify.services(TWILIO_VERIFY_SERVICE) \
                .verification_checks.create(to=phone, code=code)
            if check.status != "approved":
                raise HTTPException(status_code=401, detail="Invalid OTP")
        except Exception as e:
            raise HTTPException(status_code=401, detail=str(e))
    
    # Check if user exists with this phone
    existing = await db.users.find_one({"phone_number": phone}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        name = existing.get("name", "")
        email = existing.get("email", "")
        await db.users.update_one({"user_id": user_id}, {"$set": {"is_placeholder": False, "phone_verified": not USE_MOCK_OTP}})
    else:
        # Create new user with phone
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        name = f"User {phone[-4:]}"  # Default name from last 4 digits
        email = ""
        await db.users.insert_one({
            "user_id": user_id,
            "phone_number": phone,
            "phone_verified": not USE_MOCK_OTP,
            "email": email,
            "name": name,
            "password_hash": "",
            "default_currency": "USD",
            "created_at": datetime.now(timezone.utc)
        })
    
    token = await create_session(user_id, response)
    return {"user_id": user_id, "email": email, "name": name, "phone_number": phone, "token": token}

@api_router.post("/auth/phone/link")
async def link_phone_to_account(data: LinkPhoneRequest, request: Request, response: Response):
    """Link phone number to existing account (unified account)"""
    user = await get_current_user(request)
    if not USE_MOCK_OTP and twilio_client is None:
        raise HTTPException(503, "Phone verification is not configured")
    phone = data.phone_number.strip()
    if not re.fullmatch(r"\+[1-9][0-9]{6,14}", phone):
        raise HTTPException(400, "Invalid phone number")
    code = data.code.strip()
    
    # Verify OTP first
    if USE_MOCK_OTP:
        otp_record = await db.phone_otps.find_one({"phone_number": phone})
        if not otp_record or otp_record.get("code") != code or otp_record["expires_at"].replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc):
            raise HTTPException(status_code=401, detail="Invalid OTP")
    else:
        try:
            check = twilio_client.verify.services(TWILIO_VERIFY_SERVICE) \
                .verification_checks.create(to=phone, code=code)
            if check.status != "approved":
                raise HTTPException(status_code=401, detail="Invalid OTP")
        except Exception as e:
            raise HTTPException(status_code=401, detail=str(e))
    
    # Check if phone is already linked to another account
    existing = await db.users.find_one({"phone_number": phone, "user_id": {"$ne": user["user_id"]}})
    if existing:
        raise HTTPException(status_code=400, detail="Phone number already linked to another account")
    
    # Link phone to current user
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"phone_number": phone}}
    )
    
    return {"message": "Phone number linked successfully", "phone_number": phone}

# ─── PUSH NOTIFICATIONS ───────────────────────────────────
class RegisterPushBody(BaseModel):
    user_id: str
    platform: str
    device_token: str

@api_router.post("/register-push", status_code=201)
async def register_push(body: RegisterPushBody, request: Request):
    user = await get_current_user(request)
    if body.user_id != user["user_id"]:
        raise HTTPException(403, "Cannot register another user's device")
    if body.platform not in {"android", "ios"} or not re.fullmatch(r"(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]", body.device_token):
        raise HTTPException(400, "A valid Expo push token is required")
    await db.push_devices.update_one({"token": body.device_token}, {"$set": {"user_id": user["user_id"], "platform": body.platform, "updated_at": datetime.now(timezone.utc)}}, upsert=True)
    return {"status": "registered"}

@api_router.post("/unregister-push")
async def unregister_push(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    await db.push_devices.delete_one({"user_id": user["user_id"], "token": body.get("device_token")})
    return {"status": "unregistered"}

async def send_push(recipients: list, data: dict, idempotency_key: str = None) -> int:
    """Persist an in-app notification and enqueue optional push delivery."""
    created = 0
    for uid in set(recipients):
        if uid.startswith("guest_"):
            continue
        nid = hashlib.sha256((idempotency_key + ":" + uid).encode()).hexdigest() if idempotency_key else uuid.uuid4().hex
        now = datetime.now(timezone.utc)
        record = {"notification_id": nid, "user_id": uid, "title": str(data["title"])[:120], "message": str(data["message"])[:1000],
                  "action_url": data.get("action_url", "/notifications"), "created_at": now, "read_at": None,
                  "push_status": "pending", "attempts": 0, "next_attempt": now}
        try:
            await db.notifications.insert_one(record)
            created += 1
        except DuplicateKeyError:
            pass
    return created

async def notification_worker():
    while True:
        try:
            for _ in range(20):
                now = datetime.now(timezone.utc)
                row = await db.notifications.find_one_and_update({"$or": [{"push_status": "pending", "next_attempt": {"$lte": now}}, {"push_status": "processing", "lease_until": {"$lte": now}}]},
                    {"$set": {"push_status": "processing", "lease_until": now + timedelta(minutes=2)}, "$inc": {"attempts": 1}},
                    return_document=ReturnDocument.AFTER)
                if not row:
                    break
                query = {"_id": row["_id"], "attempts": row["attempts"]}
                try:
                    recipient=await db.users.find_one({"user_id":row["user_id"],"deleted_at":{"$exists":False}},{"notification_preferences":1})
                    devices = await db.push_devices.find({"user_id": row["user_id"]}, {"_id": 0}).to_list(100) if recipient and recipient.get("notification_preferences",{}).get("push_enabled",True) else []
                    if not devices:
                        status = "no_device"
                    else:
                        headers = {"Authorization": "Bearer " + EXPO_PUSH_ACCESS_TOKEN} if EXPO_PUSH_ACCESS_TOKEN else {}
                        # Avoid private expense details on lock screens and shared devices.
                        payload = [{"to": device["token"], "title": "Splitwisely", "body": "You have a new notification.", "sound": "default", "data": {"action_url": "/notifications"}} for device in devices]
                        response = await push_client.post("/--/api/v2/push/send", json=payload, headers=headers)
                        response.raise_for_status()
                        tickets = response.json().get("data", [])
                        if not isinstance(tickets, list) or len(tickets) != len(devices):
                            raise RuntimeError("Unexpected Expo push response")
                        accepted = 0
                        for device, ticket in zip(devices, tickets):
                            if ticket.get("status") == "ok":
                                accepted += 1
                            elif ticket.get("details", {}).get("error") == "DeviceNotRegistered":
                                await db.push_devices.delete_one({"user_id": row["user_id"], "token": device["token"]})
                        status = "gateway_accepted" if accepted else "gateway_rejected"
                    await db.notifications.update_one(query, {"$set": {"push_status": status}, "$unset": {"lease_until": ""}})
                except Exception:
                    await db.notifications.update_one(query, {"$set": {"push_status": "failed" if row["attempts"] >= 5 else "pending", "next_attempt": now + timedelta(seconds=60 * row["attempts"])}, "$unset": {"lease_until": ""}})
        except Exception:
            logger.warning("Notification worker iteration failed", exc_info=True)
        await asyncio.sleep(15)

@api_router.get("/notifications")
async def list_notifications(request: Request, offset: int = 0, limit: int = 100):
    user = await get_current_user(request)
    if offset < 0 or not 1 <= limit <= 100:
        raise HTTPException(400, "Invalid pagination")
    return await db.notifications.find({"user_id": user["user_id"]}, {"_id": 0, "lease_until": 0, "next_attempt": 0}).sort("created_at", -1).skip(offset).to_list(limit)

@api_router.post("/notifications/read-all")
async def read_all_notifications(request: Request):
    user = await get_current_user(request)
    await db.notifications.update_many({"user_id": user["user_id"], "read_at": None}, {"$set": {"read_at": datetime.now(timezone.utc)}})
    return {"status": "ok"}

@api_router.post("/notifications/{notification_id}/read")
async def read_notification(notification_id: str, request: Request):
    user = await get_current_user(request)
    row = await db.notifications.update_one({"notification_id": notification_id, "user_id": user["user_id"]}, {"$set": {"read_at": datetime.now(timezone.utc)}})
    if not row.matched_count:
        raise HTTPException(404, "Notification not found")
    return {"status": "ok"}

@api_router.post("/send-reminder")
async def send_payment_reminder(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    group_id = body.get("group_id")
    group = await require_group(group_id, user)
    currencies = (await compute_currency_balances([group_id]))[group_id]
    recipients = {d["from_user"] for net in currencies.values() for d in simplify_debts(net) if d["to_user"] == user["user_id"]}
    if not recipients:
        return {"message": "No pending payments to remind", "reminders_sent": 0}
    recipients = {uid for uid in recipients if not uid.startswith("guest_")}
    if not recipients:
        return {"message": "Invite your guests before sending payment reminders.", "reminders_sent": 0}
    count = await send_push(list(recipients), {"title": "Payment reminder", "message": f"{user['name']} reminded you about outstanding payments in '{group['name']}'", "action_url": f"/group/{group_id}"},
        idempotency_key=f"reminder:{group_id}:{user['user_id']}:{datetime.now(timezone.utc).strftime('%Y%m%d%H')}")
    if count:
        await add_activity("reminder_sent", group_id, f"{user['name']} requested payment", user["user_id"], user["name"])
    return {"message": f"{count} in-app reminders created; push delivery depends on device registration." if count else "These members were already reminded this hour.", "reminders_sent": count}

# ─── USER ROUTES ──────────────────────────────────────────
@api_router.get("/users/search")
async def search_users(q: str, request: Request):
    user=await get_current_user(request)
    await throttle_auth("user-search:"+user["user_id"],30,900)
    q=q.strip()
    if len(q)<3 or len(q)>254: return []
    # Do not expose a searchable directory of names, emails and phone numbers.
    query={"phone_number":q} if q.startswith("+") else {"email":q.lower()}
    rows=await db.users.find({**query,"deleted_at":{"$exists":False},"is_placeholder":{"$ne":True}},{"_id":0,"user_id":1,"name":1,"email":1,"phone_number":1}).to_list(1)
    return rows

@api_router.post("/users/find-or-create")
async def find_or_create_user(data: AddMemberRequest, request: Request):
    """Find user by email or phone, or create placeholder for inviting"""
    await get_current_user(request)
    identifier = data.identifier.strip()
    name = data.name or ""
    
    # Determine if it's email or phone
    is_phone = identifier.startswith('+') or identifier.replace(' ', '').replace('-', '').isdigit()
    
    if is_phone:
        # Normalize phone number
        phone = identifier if identifier.startswith('+') else f"+{identifier}"
        existing = await db.users.find_one({"phone_number": phone}, {"_id": 0, "password_hash": 0})
        if existing:
            return existing
        # Create placeholder user
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        user = {
            "user_id": user_id,
            "phone_number": phone,
            "email": "",
            "name": name or f"User {phone[-4:]}",
            "password_hash": "",
            "default_currency": "USD",
            "is_placeholder": True,
            "created_at": datetime.now(timezone.utc)
        }
        await db.users.insert_one(user)
        del user["password_hash"]
        return user
    else:
        # It's an email
        email = identifier.lower()
        existing = await db.users.find_one({"email": email}, {"_id": 0, "password_hash": 0})
        if existing:
            return existing
        # Create placeholder user
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        user = {
            "user_id": user_id,
            "email": email,
            "phone_number": "",
            "name": name or email.split('@')[0],
            "password_hash": "",
            "default_currency": "USD",
            "is_placeholder": True,
            "created_at": datetime.now(timezone.utc)
        }
        await db.users.insert_one(user)
        del user["password_hash"]
        return user

@api_router.put("/users/profile")
async def update_profile(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    update = {}
    if "name" in body:
        name=str(body["name"]).strip()
        if not 1<=len(name)<=100: raise HTTPException(400,"Invalid name")
        update["name"]=name
    if "default_currency" in body:
        amount_units(0,body["default_currency"],False)
        update["default_currency"]=body["default_currency"]
    if "picture" in body:
        picture=body["picture"]
        if not isinstance(picture,str) or len(picture)>2800000 or picture and not picture.startswith("data:image/jpeg;base64,"): raise HTTPException(400,"Use a JPEG profile image under 2 MB")
        update["picture"]=picture
    if update:
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": update})
    updated = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "password_hash": 0})
    return updated

# ─── GROUP ROUTES ─────────────────────────────────────────
async def find_or_create_member(identifier: str, current_user_id: str = None) -> dict:
    """Helper to find or create a user by email or phone"""
    identifier = identifier.strip()
    if not identifier:
        return None
    
    # Determine if it's phone or email
    is_phone = identifier.startswith('+') or (identifier.replace(' ', '').replace('-', '').isdigit() and len(identifier) >= 6)
    
    if is_phone:
        phone = identifier if identifier.startswith('+') else f"+{identifier}"
        existing = await db.users.find_one({"phone_number": phone}, {"_id": 0, "password_hash": 0})
        if existing:
            return {"user_id": existing["user_id"], "email": existing.get("email", ""), "name": existing["name"], "phone_number": phone}
        # Create placeholder
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        user = {
            "user_id": user_id,
            "phone_number": phone,
            "email": "",
            "name": f"User {phone[-4:]}",
            "password_hash": "",
            "default_currency": "USD",
            "is_placeholder": True,
            "created_at": datetime.now(timezone.utc)
        }
        await db.users.insert_one(user)
        return {"user_id": user_id, "email": "", "name": user["name"], "phone_number": phone}
    else:
        email = identifier.lower()
        existing = await db.users.find_one({"email": email}, {"_id": 0, "password_hash": 0})
        if existing:
            return {"user_id": existing["user_id"], "email": email, "name": existing["name"], "phone_number": existing.get("phone_number", "")}
        # Create placeholder
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        user = {
            "user_id": user_id,
            "email": email,
            "phone_number": "",
            "name": email.split("@")[0],
            "password_hash": "",
            "default_currency": "USD",
            "is_placeholder": True,
            "created_at": datetime.now(timezone.utc)
        }
        await db.users.insert_one(user)
        return {"user_id": user_id, "email": email, "name": user["name"], "phone_number": ""}

@api_router.post("/groups")
async def create_group(data: GroupCreate, request: Request):
    user = await get_current_user(request)
    if not 1<=len(data.name.strip())<=100: raise HTTPException(400,"Invalid group name")
    group_id = f"grp_{uuid.uuid4().hex[:12]}"

    members = [{"user_id": user["user_id"], "email": user["email"], "name": user["name"], "phone_number": user.get("phone_number", "")}]
    
    # Support both member_emails (backward compat) and member_identifiers (new)
    all_identifiers = list(data.member_emails) + list(data.member_identifiers)
    
    for identifier in all_identifiers:
        identifier = identifier.strip()
        if not identifier:
            continue
        # Skip if same as current user
        if identifier.lower() == user.get("email", "").lower():
            continue
        if identifier == user.get("phone_number", ""):
            continue
        
        member = await find_or_create_member(identifier, user["user_id"])
        if member and not any(m["user_id"] == member["user_id"] for m in members):
            members.append({
                "user_id": member["user_id"],
                "email": member.get("email", ""),
                "name": member["name"],
                "phone_number": member.get("phone_number", "")
            })

    group = {
        "group_id": group_id, "name": data.name.strip()[:100], "members": members,
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc),
        "updated_at": datetime.now(timezone.utc)
    }
    await db.groups.insert_one(group)

    await add_activity("group_created", group_id, f"{user['name']} created group '{data.name}'", user["user_id"], user["name"])

    return await get_group_response(group_id)

@api_router.get("/groups")
async def list_groups(request: Request):
    user = await get_current_user(request)
    groups = await db.groups.find({"members.user_id": user["user_id"]}, {"_id": 0}).to_list(None)
    all_balances = await compute_currency_balances([g["group_id"] for g in groups])
    preferred = user.get("default_currency", "USD")
    for group in groups:
        group["your_balances"] = [{"currency": c, "balance": net.get(user["user_id"], 0)} for c, net in sorted(all_balances[group["group_id"]].items()) if net.get(user["user_id"], 0) != 0]
        group["your_balance"] = next((b["balance"] for b in group["your_balances"] if b["currency"] == preferred), 0)
        group["balance_currency"] = preferred
    return groups


@api_router.get("/groups/{group_id}")
async def get_group(group_id: str, request: Request):
    user = await get_current_user(request)
    await require_group(group_id, user)
    return await get_group_response(group_id)

@api_router.post("/groups/{group_id}/guests")
async def add_guest(group_id: str, request: Request):
    user = await get_current_user(request)
    group = await require_group(group_id, user, owner=True)
    if group.get("archived") or group.get("kind") == "friend":
        raise HTTPException(409, "Guests require an active group")
    raw = (await request.json()).get("name")
    name = " ".join(raw.split()) if isinstance(raw, str) else ""
    if not 1 <= len(name) <= 60:
        raise HTTPException(400, "Enter a name up to 60 characters")
    guest = {"user_id": "guest_" + uuid.uuid4().hex, "name": name, "email": "", "guest": True}
    result = await db.groups.update_one(
        {"group_id": group_id, "created_by": user["user_id"], "archived": {"$ne": True},
         "members.name": {"$not": {"$regex": "^" + re.escape(name) + "$", "$options": "i"}}},
        {"$push": {"members": guest}})
    if not result.modified_count:
        raise HTTPException(409, "Group changed or name already taken. Try a distinct name.")
    await add_activity("member_added", group_id, f"{user['name']} added {name} as a guest", user["user_id"], user["name"])
    return guest


@api_router.post("/groups/{group_id}/members")
async def add_group_member(group_id: str, request: Request):
    user = await get_current_user(request)
    authorized = await require_group(group_id, user)
    if authorized.get("archived"): raise HTTPException(409,"Group is archived")
    if authorized.get("kind") == "friend":
        raise HTTPException(400, "A private friendship cannot have more members")
    body = await request.json()
    identifier = body.get("identifier") or body.get("email", "")
    identifier = identifier.strip()
    
    if not identifier:
        raise HTTPException(status_code=400, detail="Email or phone number required")

    group = await db.groups.find_one({"group_id": group_id}, {"_id": 0})
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    member = await find_or_create_member(identifier, user["user_id"])
    if not member:
        raise HTTPException(status_code=400, detail="Invalid identifier")
    
    # Check if already a member
    if any(m["user_id"] == member["user_id"] for m in group["members"]):
        raise HTTPException(status_code=400, detail="Already a member")

    new_member = {
        "user_id": member["user_id"],
        "email": member.get("email", ""),
        "name": member["name"],
        "phone_number": member.get("phone_number", "")
    }
    result=await db.groups.update_one({"group_id":group_id,"archived":{"$ne":True},"members.user_id":{"$ne":member["user_id"]}},{"$push":{"members":new_member}})
    if not result.modified_count: raise HTTPException(409,"Group changed or member already added")

    await add_activity("member_added", group_id, f"{user['name']} added {member['name']}", user["user_id"], user["name"])

    return await get_group_response(group_id)

@api_router.delete("/groups/{group_id}")
async def delete_group(group_id: str, request: Request):
    group = await require_group(group_id, await get_current_user(request), owner=True)
    if group.get("kind") == "friend":
        raise HTTPException(400, "Private friendship history cannot be deleted as a group")
    # Preserve shared history. Deleting a group is archival, not a destructive ledger cascade.
    await db.groups.update_one({"group_id":group_id,"created_by":group["created_by"]},{"$set":{"archived":True,"updated_at":datetime.now(timezone.utc)}})
    await db.group_invites.update_many({"group_id":group_id},{"$set":{"active":False}})
    return {"message":"Group archived; transaction history retained"}

# ─── EXPENSE ROUTES ───────────────────────────────────────
@api_router.post("/expenses")
async def create_expense(data: ExpenseCreate, request: Request):
    user = await get_current_user(request)
    if data.expected_user_id and data.expected_user_id != user['user_id']: raise HTTPException(403,'Offline operation belongs to another account')
    group = await require_group(data.group_id,user)
    amount_units(data.amount,data.currency)
    try: fingerprint = hashlib.sha256(json.dumps(data.model_dump(),sort_keys=True,separators=(",",":"),allow_nan=False).encode()).hexdigest() if data.operation_id else None
    except (ValueError,TypeError): raise HTTPException(400,"Invalid expense values")
    if data.operation_id:
        if not re.fullmatch(r"[A-Za-z0-9_-]{16,100}",data.operation_id):
            raise HTTPException(400,"Invalid operation ID")
        expense_id = "exp_op_" + hashlib.sha256((user["user_id"]+":"+data.operation_id).encode()).hexdigest()
        existing = await db.expenses.find_one({"expense_id":expense_id},{"_id":0,"history":0})
        if existing:
            if existing.get("operation_fingerprint")!=fingerprint: raise HTTPException(409,"Operation ID already used with different data")
            return existing
    else:
        expense_id = f"exp_{uuid.uuid4().hex[:12]}"
    if group.get("archived"): raise HTTPException(409,"Group is archived")
    member_ids = [m["user_id"] for m in group["members"] if not m.get("inactive")]
    payments = validated_payments(data.amount, data.currency, data.paid_by, data.payments, member_ids)
    if not data.description.strip():
        raise HTTPException(400, "Description required")
    splits = validated_splits(data.amount, data.currency, data.split_type, data.splits, member_ids)
    receipt_items = validate_receipt_items(data.receipt_items,data.amount,data.currency,splits,member_ids)
    expense_date = validated_expense_date(data.expense_date)
    fx = await expense_fx(data.fx_quote_id,user,data.amount,data.currency,expense_date) if data.fx_quote_id else None

    expense = {
        "expense_id": expense_id, "group_id": data.group_id,
        "description": data.description, "amount": data.amount,
        "currency": data.currency, "category": data.category,
        "paid_by": payments[0]["user_id"], "payments": payments, "split_type": data.split_type,
        "splits": splits, "notes": data.notes, "receipt_items":receipt_items, "expense_date":expense_date,
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc)
    }
    if fx: expense["fx_conversion"]=fx
    if fingerprint: expense["operation_fingerprint"]=fingerprint
    try:
        await db.expenses.insert_one(expense)
    except DuplicateKeyError:
        existing=await db.expenses.find_one({"expense_id":expense_id},{"_id":0,"history":0})
        if fingerprint and existing and existing.get("operation_fingerprint")==fingerprint: return existing
        raise HTTPException(409,"Expense ID conflict")

    payer_name = "Multiple people" if len(payments) > 1 else next((m["name"] for m in group["members"] if m["user_id"] == payments[0]["user_id"]), "Someone")
    await add_activity(
        "expense_added", data.group_id,
        f"{payer_name} paid {data.currency} {data.amount:.2f} for '{data.description}'",
        user["user_id"], user["name"]
    )

    return {k: v for k, v in expense.items() if k != "_id"}

@api_router.get("/expenses")
async def list_expenses(group_id: str, request: Request, offset: int = 0, limit: int = 500):
    group = await require_group(group_id, await get_current_user(request))
    if offset < 0 or not 1 <= limit <= 500:
        raise HTTPException(400, "Invalid pagination")
    rows = await db.expenses.find({"group_id": group_id, "deleted_at": {"$exists": False}}, {"_id": 0, "history": 0}).sort("created_at", -1).skip(offset).to_list(limit)
    aliases = guest_aliases(group)
    return [resolve_participants(row, aliases) for row in rows]

def expense_revision_filter(expense):
    return {"expense_id": expense["expense_id"], "revision": expense["revision"] if "revision" in expense else {"$exists": False}}

def expense_audit(expense, user, action):
    return {"action": action, "user_id": user["user_id"], "user_name": user["name"], "at": datetime.now(timezone.utc),
            "before": {k: expense.get(k) for k in ("description", "amount", "currency", "category", "notes", "paid_by", "payments", "splits", "split_type","expense_date","receipt_items","fx_conversion")}}

@api_router.get("/groups/{group_id}/deleted-expenses")
async def list_deleted_expenses(group_id: str, request: Request):
    group = await require_group(group_id, await get_current_user(request))
    rows = await db.expenses.find({"group_id": group_id, "deleted_at": {"$exists": True}}, {"_id": 0, "history": 0}).sort("deleted_at", -1).to_list(500)
    aliases = guest_aliases(group)
    return [resolve_participants(row, aliases) for row in rows]

@api_router.get("/expenses/{expense_id}/history")
async def get_expense_history(expense_id: str, request: Request):
    expense = await require_expense(expense_id, await get_current_user(request), include_deleted=True)
    return list(reversed(expense.get("history", [])))

@api_router.post("/expenses/{expense_id}/restore")
async def restore_expense(expense_id: str, request: Request):
    user = await get_current_user(request)
    expense = await require_expense(expense_id, user, include_deleted=True)
    if (await require_group(expense["group_id"],user)).get("archived"): raise HTTPException(409,"Group is archived")
    if "deleted_at" not in expense:
        return {"message": "Expense already active"}
    result = await db.expenses.update_one({**expense_revision_filter(expense), "deleted_at": {"$exists": True}},
        {"$unset": {"deleted_at": "", "deleted_by": ""}, "$inc": {"revision": 1}, "$push": {"history": expense_audit(expense, user, "restored")}})
    if not result.modified_count:
        raise HTTPException(409, "Expense changed; refresh and retry")
    await add_activity("expense_restored", expense["group_id"], f"{user['name']} restored '{expense['description']}'", user["user_id"], user["name"])
    return {"message": "Expense restored"}

@api_router.delete("/expenses/{expense_id}")
async def delete_expense(expense_id: str, request: Request):
    user = await get_current_user(request)
    expense = await require_expense(expense_id, user)
    if (await require_group(expense["group_id"],user)).get("archived"): raise HTTPException(409,"Group is archived")
    result = await db.expenses.update_one({**expense_revision_filter(expense), "deleted_at": {"$exists": False}},
        {"$set": {"deleted_at": datetime.now(timezone.utc), "deleted_by": user["user_id"]}, "$inc": {"revision": 1}, "$push": {"history": expense_audit(expense, user, "deleted")}})
    if not result.modified_count:
        raise HTTPException(409, "Expense changed; refresh and retry")

    await add_activity(
        "expense_deleted", expense["group_id"],
        f"{user['name']} deleted expense '{expense['description']}'",
        user["user_id"], user["name"]
    )
    return {"message": "Expense deleted"}

# ─── SETTLEMENT ROUTES ────────────────────────────────────
@api_router.post("/settlements")
async def create_settlement(data: SettlementCreate, request: Request):
    user = await get_current_user(request)
    group = await require_group(data.group_id, user)
    if group.get("archived"): raise HTTPException(409,"Group is archived")
    ids = {m["user_id"] for m in group["members"] if not m.get("inactive")}
    if data.from_user == data.to_user or not {data.from_user, data.to_user}.issubset(ids) or user["user_id"] not in {data.from_user, data.to_user}:
        raise HTTPException(400, "Settlement must involve you and another group member")
    amount_units(data.amount, data.currency)
    settlement_id = f"stl_{uuid.uuid4().hex[:12]}"

    settlement = {
        "settlement_id": settlement_id, "group_id": data.group_id,
        "from_user": data.from_user, "to_user": data.to_user,
        "amount": data.amount, "currency": data.currency,
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc)
    }
    await db.settlements.insert_one(settlement)

    group = await db.groups.find_one({"group_id": data.group_id}, {"_id": 0})
    from_name = next((m["name"] for m in group["members"] if m["user_id"] == data.from_user), "Someone")
    to_name = next((m["name"] for m in group["members"] if m["user_id"] == data.to_user), "Someone")

    await add_activity(
        "settlement", data.group_id,
        f"{from_name} paid {to_name} {data.currency} {data.amount:.2f}",
        user["user_id"], user["name"]
    )

    return {k: v for k, v in settlement.items() if k != "_id"}

@api_router.get("/settlements")
async def list_settlements(group_id: str, request: Request):
    group = await require_group(group_id, await get_current_user(request))
    settlements = await db.settlements.find(
        {"group_id": group_id}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    rows = settlements
    aliases = guest_aliases(group)
    return [resolve_participants(row, aliases) for row in rows]

# ─── ACTIVITY ROUTES ──────────────────────────────────────
async def add_activity(activity_type: str, group_id: str, description: str, user_id: str, user_name: str):
    activity_id = f"act_{uuid.uuid4().hex[:12]}"
    await db.activities.insert_one({
        "activity_id": activity_id,
        "type": activity_type, "group_id": group_id,
        "description": description,
        "created_by": user_id, "created_by_name": user_name,
        "created_at": datetime.now(timezone.utc)
    })
    if activity_type in {"expense_added", "expense_edited", "expense_deleted", "expense_restored", "settlement", "member_added"}:
        try:
            group = await db.groups.find_one({"group_id": group_id}, {"members": 1})
            if group:
                await send_push([m["user_id"] for m in group["members"] if m["user_id"] != user_id],
                    {"title": "Group activity", "message": description, "action_url": "/group/" + group_id}, activity_id)
        except Exception:
            logger.warning("Activity notification could not be queued", exc_info=True)

@api_router.get("/activities")
async def list_activities(request: Request, group_id: Optional[str] = None):
    user = await get_current_user(request)
    if group_id:
        await require_group(group_id, user)
        query = {"group_id": group_id}
    else:
        groups = await db.groups.find(
            {"members.user_id": user["user_id"]}, {"group_id": 1, "_id": 0}
        ).to_list(100)
        group_ids = [g["group_id"] for g in groups]
        query = {"group_id": {"$in": group_ids}}

    activities = await db.activities.find(query, {"_id": 0}).sort("created_at", -1).to_list(200)
    return activities

# ─── BALANCE & DEBT SIMPLIFICATION ───────────────────────
def ledger_cents(value):
    # Legacy database stores decimal major units as BSON doubles.
    return int((Decimal(str(value)) * 100).quantize(Decimal("1")))

async def compute_currency_balances(group_ids: List[str]) -> dict:
    """Return group -> currency -> user -> major-unit balance, without FX netting."""
    nets = {gid: {} for gid in group_ids}
    if not group_ids:
        return nets
    def add(gid, currency, uid, amount):
        net = nets[gid].setdefault(currency, {})
        net[uid] = net.get(uid, 0) + amount
    async for exp in db.expenses.find({"group_id": {"$in": group_ids}, "deleted_at": {"$exists": False}}, {"_id": 0}):
        currency = exp.get("currency", "USD")
        payments = exp.get("payments") or [{"user_id": exp["paid_by"], "amount": exp.get("amount", sum(part["amount"] for part in exp["splits"]))}]
        for payment in payments:
            add(exp["group_id"], currency, payment["user_id"], ledger_cents(payment["amount"]))
        for split in exp["splits"]:
            add(exp["group_id"], currency, split["user_id"], -ledger_cents(split["amount"]))
    async for stl in db.settlements.find({"group_id": {"$in": group_ids}, "voided_at":{"$exists":False}}, {"_id": 0}):
        currency = stl.get("currency", "USD")
        units = ledger_cents(stl["amount"])
        add(stl["group_id"], currency, stl["from_user"], units)
        add(stl["group_id"], currency, stl["to_user"], -units)
    pending = [gid for gid, currencies in nets.items()
               if any(uid.startswith("guest_") for net in currencies.values() for uid in net)]
    if pending:
        async for group in db.groups.find({"group_id": {"$in": pending}}, {"group_id": 1, "members": 1}):
            for old, new in guest_aliases(group).items():
                for net in nets[group["group_id"]].values():
                    if old in net:
                        net[new] = net.get(new, 0) + net.pop(old)
    return {gid: {currency: {uid: units / 100 for uid, units in net.items()} for currency, net in currencies.items()} for gid, currencies in nets.items()}

async def compute_net_balances(group_id: str, currency: str = "USD") -> Dict[str, float]:
    return (await compute_currency_balances([group_id])).get(group_id, {}).get(currency, {})

async def compute_batch_net_balances(group_ids: List[str], currency: str = "USD") -> Dict[str, Dict[str, float]]:
    return {gid: currencies.get(currency, {}) for gid, currencies in (await compute_currency_balances(group_ids)).items()}

def currency_group_response(group, currencies):
    names = {m["user_id"]: m["name"] for m in group["members"]}
    balances, debts = [], []
    for currency, net in sorted(currencies.items()):
        balances.extend({"user_id": uid, "name": names.get(uid, "Unknown"), "balance": amount, "currency": currency} for uid, amount in net.items() if amount != 0)
        debts.extend({**debt, "from_name": names.get(debt["from_user"], "Unknown"), "to_name": names.get(debt["to_user"], "Unknown"), "currency": currency} for debt in simplify_debts(net))
    return {"balances": balances, "simplified_debts": debts}

def simplify_debts(net_balances: Dict[str, float]) -> List[Dict]:
    debtors, creditors = [], []
    for uid, balance in net_balances.items():
        amount = ledger_cents(balance)
        if amount < 0:
            debtors.append([-amount, uid])
        elif amount > 0:
            creditors.append([amount, uid])
    debtors.sort(reverse=True)
    creditors.sort(reverse=True)
    transactions = []
    i = j = 0
    while i < len(debtors) and j < len(creditors):
        amount = min(debtors[i][0], creditors[j][0])
        if amount:
            transactions.append({"from_user": debtors[i][1], "to_user": creditors[j][1], "amount": amount / 100})
        debtors[i][0] -= amount
        creditors[j][0] -= amount
        if debtors[i][0] == 0:
            i += 1
        if creditors[j][0] == 0:
            j += 1
    return transactions

@api_router.get("/groups/{group_id}/balances")
async def get_group_balances(group_id: str, request: Request):
    group = await require_group(group_id, await get_current_user(request))
    return currency_group_response(group, (await compute_currency_balances([group_id]))[group_id])


@api_router.get("/user/balance")
async def get_user_balance(request: Request):
    user = await get_current_user(request)
    uid = user["user_id"]
    preferred = user.get("default_currency", "USD")
    groups = await db.groups.find({"members.user_id": uid}, {"_id": 0}).to_list(None)
    all_balances = await compute_currency_balances([g["group_id"] for g in groups])
    totals = {}
    for group in groups:
        names = {m["user_id"]: m["name"] for m in group["members"]}
        for currency, net in all_balances[group["group_id"]].items():
            row = totals.setdefault(currency, {"total_owed": 0, "total_owe": 0, "people": {}})
            value = ledger_cents(net.get(uid, 0))
            row["total_owed"] += max(value, 0)
            row["total_owe"] += max(-value, 0)
            for debt in simplify_debts(net):
                if debt["from_user"] == uid:
                    other, sign = debt["to_user"], -1
                elif debt["to_user"] == uid:
                    other, sign = debt["from_user"], 1
                else:
                    continue
                person = row["people"].setdefault(other, {"name": names.get(other, "Unknown"), "amount": 0})
                person["amount"] += sign * ledger_cents(debt["amount"])
    by_currency = []
    for currency, row in sorted(totals.items()):
        by_currency.append({"currency": currency, "total_owed": row["total_owed"] / 100, "total_owe": row["total_owe"] / 100, "net_balance": (row["total_owed"] - row["total_owe"]) / 100, "by_person": [{"user_id": other, "name": p["name"], "amount": p["amount"] / 100} for other, p in row["people"].items() if p["amount"]]})
    legacy = next((r for r in by_currency if r["currency"] == preferred), {"currency": preferred, "total_owed": 0, "total_owe": 0, "net_balance": 0, "by_person": []})
    return {**legacy, "by_currency": by_currency}


async def get_group_response(group_id: str):
    group = await db.groups.find_one({"group_id": group_id}, {"_id": 0})
    if not group:
        raise HTTPException(404, "Group not found")
    group.update(currency_group_response(group, (await compute_currency_balances([group_id]))[group_id]))
    return group


# ─── AI ROUTES ────────────────────────────────────────────
@api_router.post("/ai/categorize")
async def ai_categorize(request: Request):
    await get_current_user(request)
    body = await request.json()
    description = str(body.get("description", ""))[:500]
    rules = {
        "Groceries": ("grocery", "groceries", "supermarket", "vegetables"),
        "Food & Drink": ("restaurant", "dinner", "lunch", "pizza", "coffee", "breakfast", "food"),
        "Transportation": ("uber", "ola", "taxi", "petrol", "fuel", "parking"),
        "Utilities": ("electricity", "water bill", "internet", "gas bill"),
        "Rent": ("rent",), "Travel": ("hotel", "flight", "airfare"),
        "Healthcare": ("doctor", "hospital", "medicine", "pharmacy"),
        "Entertainment": ("movie", "cinema", "netflix"), "Shopping": ("clothing", "shopping"),
        "Education": ("school", "tuition", "course"),
    }
    if OPENAI_API_KEY:
        try:
            answer = await openai_completion([
                {"role": "system", "content": "Return only a category from: " + ", ".join(CATEGORIES)},
                {"role": "user", "content": description}
            ])
            category = answer.strip()
            if category in CATEGORIES:
                return {"category": category, "source": "ai"}
        except Exception:
            logger.warning("AI categorization unavailable; using local rules")
    text = description.lower()
    return {"category": next((k for k, terms in rules.items() if any(term in text for term in terms)), "Others"), "source": "rules"}

async def openai_completion(messages, json_mode=False):
    payload = {"model": OPENAI_MODEL, "messages": messages, "max_tokens": 1500 if json_mode else 30}
    if json_mode:
        payload["response_format"] = {"type": "json_object"}
    async with httpx.AsyncClient(timeout=45) as ai_client:
        response = await ai_client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": "Bearer " + OPENAI_API_KEY},
            json=payload,
        )
        response.raise_for_status()
    return response.json()["choices"][0]["message"]["content"]

@api_router.post("/ai/scan-receipt")
async def ai_scan_receipt(request: Request):
    await get_current_user(request)
    if not OPENAI_API_KEY:
        raise HTTPException(503, "Receipt scanning is not configured")
    body = await request.json()
    image = body.get("image_base64", "")
    if not isinstance(image, str) or not image or len(image) > 12_000_000:
        raise HTTPException(400, "Provide a receipt image smaller than 9 MB")
    import base64
    import binascii
    try:
        raw = base64.b64decode(image, validate=True)
        if raw.startswith(b"\xff\xd8\xff"):
            mime = "image/jpeg"
        elif raw.startswith(b"\x89PNG\r\n\x1a\n"):
            mime = "image/png"
        elif raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
            mime = "image/webp"
        else:
            raise ValueError("Unsupported image")
    except (binascii.Error, ValueError):
        raise HTTPException(400, "Unsupported or invalid receipt image")
    try:
        answer = await openai_completion([
            {"role": "system", "content": "Extract receipt facts only. Return JSON with store, date, total, currency, items (name and price), suggested_category. Use null when unreadable; never invent values."},
            {"role": "user", "content": [
                {"type": "text", "text": "Extract the receipt details for user review."},
                {"type": "image_url", "image_url": {"url": "data:" + mime + ";base64," + image}}
            ]}
        ], json_mode=True)
        result = json.loads(answer)
        if not isinstance(result, dict):
            raise ValueError("Invalid receipt")
        amount_units(result.get("total"), result.get("currency"))
        if not isinstance(result.get("items"), list):
            raise ValueError("Invalid receipt items")
        if result.get("suggested_category") not in CATEGORIES:
            result["suggested_category"] = "Others"
        result["requires_review"] = True
        return result
    except Exception:
        logger.warning("Receipt extraction failed")
        raise HTTPException(422, "Could not reliably read receipt; enter the expense manually")

@api_router.get("/analytics/spending")
async def get_spending_analytics(request: Request, days: int = 30, currency: Optional[str] = None):
    user = await get_current_user(request)
    if not 1 <= days <= 3660:
        raise HTTPException(400, "Invalid date range")
    groups = await db.groups.find({"members.user_id": user["user_id"]}, {"_id": 0}).to_list(None)
    names = {g["group_id"]: g["name"] for g in groups}
    aliases = {g["group_id"]: guest_aliases(g) for g in groups}
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    by_currency = {}
    async for exp in db.expenses.find({"group_id": {"$in": list(names)}, "created_at": {"$gte": cutoff}, "deleted_at": {"$exists": False}}, {"_id": 0}):
        resolve_participants(exp, aliases[exp["group_id"]])
        share = sum(ledger_cents(part["amount"]) for part in exp.get("splits", []) if part["user_id"] == user["user_id"])
        if share <= 0:
            continue
        code = exp.get("currency", "USD")
        row = by_currency.setdefault(code, {"total": 0, "count": 0, "category": {}, "month": {}, "group": {}})
        row["total"] += share
        row["count"] += 1
        for key, label in [("category", exp.get("category", "Others")), ("month", str(exp["created_at"])[:7]), ("group", names[exp["group_id"]])]:
            row[key][label] = row[key].get(label, 0) + share
    preferred = currency or user.get("default_currency", "USD")
    if currency is None and preferred not in by_currency and by_currency:
        preferred = sorted(by_currency)[0]
    row = by_currency.get(preferred, {"total": 0, "count": 0, "category": {}, "month": {}, "group": {}})
    def values(key, descending=True):
        return [{key: name, "amount": amount / 100} for name, amount in sorted(row[key].items(), key=(lambda x: -x[1]) if descending else (lambda x: x[0]))]
    return {"currency": preferred, "available_currencies": sorted(by_currency), "total_spent": row["total"] / 100, "expense_count": row["count"], "by_category": values("category"), "by_month": values("month", False), "by_group": values("group"), "top_category": max(row["category"], key=row["category"].get) if row["category"] else "None"}


# ─── FRIENDS ROUTES ───────────────────────────────────────
def friendship_key(a: str, b: str) -> str:
    return hashlib.sha256(":".join(sorted([a, b])).encode()).hexdigest()

def member_summary(user):
    return {"user_id": user["user_id"], "name": user["name"], "email": user.get("email", ""), "phone_number": user.get("phone_number", "")}

@api_router.get("/friends/requests")
async def list_friend_requests(request: Request):
    user = await get_current_user(request)
    uid = user["user_id"]
    rows = await db.friendships.find({"$or": [{"sender": uid}, {"recipient": uid}], "status": "pending"}, {"_id": 0}).sort("created_at", -1).to_list(None)
    return [{"request_id": row["pair_key"], "direction": "incoming" if row["recipient"] == uid else "outgoing", "name": row["sender_name"] if row["recipient"] == uid else row["recipient_name"], "created_at": row["created_at"]} for row in rows]

@api_router.post("/friends/requests")
async def create_friend_request(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    identifier = str(body.get("identifier", "")).strip()
    if not identifier or len(identifier) > 254:
        raise HTTPException(400, "Enter a registered email or phone number")
    query = {"phone_number": identifier} if identifier.startswith("+") else {"email": identifier.lower()}
    other = await db.users.find_one({**query, "is_placeholder": {"$ne": True}}, {"_id": 0})
    if not other or other["user_id"] == user["user_id"]:
        raise HTTPException(400, "Cannot send request to this account; share a group invitation instead")
    key = friendship_key(user["user_id"], other["user_id"])
    row = {"pair_key": key, "sender": user["user_id"], "recipient": other["user_id"], "sender_name": user["name"], "recipient_name": other["name"], "status": "pending", "created_at": datetime.now(timezone.utc)}
    try:
        await db.friendships.insert_one(row)
    except DuplicateKeyError:
        current = await db.friendships.find_one({"pair_key": key})
        if current and current["status"] == "accepted":
            raise HTTPException(409, "Already friends")
        raise HTTPException(409, "A request already exists for this friend")
    await send_push([other["user_id"]], {"title": "Friend request", "message": user["name"] + " sent you a friend request.", "action_url": "/friends"})
    return {"request_id": key, "status": "pending"}

@api_router.post("/friends/requests/{request_id}/respond")
async def respond_friend_request(request_id: str, request: Request):
    user = await get_current_user(request)
    body = await request.json()
    action = body.get("action")
    if action not in {"accept", "decline", "cancel"}:
        raise HTTPException(400, "Invalid action")
    if action in {"decline", "cancel"}:
        field = "sender" if action == "cancel" else "recipient"
        removed = await db.friendships.delete_one({"pair_key": request_id, field: user["user_id"], "status": "pending"})
        if not removed.deleted_count:
            raise HTTPException(404, "Friend request not found")
        return {"status": action}
    row = await db.friendships.find_one({"pair_key": request_id, "recipient": user["user_id"], "status": {"$in": ["pending", "accepted"]}}, {"_id": 0})
    if not row:
        raise HTTPException(404, "Friend request not found")
    other = await db.users.find_one({"user_id": row["sender"]}, {"_id": 0})
    if not other:
        raise HTTPException(404, "Friend no longer exists")
    group_id = "friend_" + request_id
    # Update status first: accept is retryable if interrupted before the group upsert.
    accepted = await db.friendships.update_one({"pair_key": request_id, "recipient": user["user_id"], "status": {"$in": ["pending", "accepted"]}}, {"$set": {"status": "accepted", "group_id": group_id}})
    if not accepted.matched_count:
        raise HTTPException(409, "Friend request was cancelled")
    now = datetime.now(timezone.utc)
    try:
        await db.groups.update_one({"group_id": group_id}, {"$setOnInsert": {"group_id": group_id, "kind": "friend", "name": other["name"] + " & " + user["name"], "members": [member_summary(other), member_summary(user)], "created_by": other["user_id"], "created_at": now, "updated_at": now}}, upsert=True)
    except DuplicateKeyError:
        pass
    await send_push([other["user_id"]], {"title": "Friend request accepted", "message": user["name"] + " accepted your friend request.", "action_url": "/group/" + group_id}, "friend-accepted:" + request_id)
    return {"status": "accepted", "group_id": group_id}

@api_router.get("/friends")
async def get_friends(request: Request):
    user = await get_current_user(request)
    uid = user["user_id"]
    preferred = user.get("default_currency", "USD")
    groups = await db.groups.find({"members.user_id": uid}, {"_id": 0}).to_list(None)
    all_balances = await compute_currency_balances([g["group_id"] for g in groups])
    friends = {}
    for group in groups:
        for member in group["members"]:
            other = member["user_id"]
            if other == uid:
                continue
            friend = friends.setdefault(other, {"user_id": other, "name": member["name"], "email": member.get("email", ""), "shared_groups": [], "amounts": {}})
            if group.get("kind") == "friend":
                friend["private_group_id"] = group["group_id"]
            else:
                friend["shared_groups"].append(group["name"])
        for currency, net in all_balances[group["group_id"]].items():
            for debt in simplify_debts(net):
                if debt["from_user"] == uid:
                    other, sign = debt["to_user"], -1
                elif debt["to_user"] == uid:
                    other, sign = debt["from_user"], 1
                else:
                    continue
                if other in friends:
                    amounts = friends[other]["amounts"]
                    amounts[currency] = amounts.get(currency, 0) + sign * ledger_cents(debt["amount"])
    result = []
    for friend in friends.values():
        amounts = friend.pop("amounts")
        friend["balances"] = [{"currency": c, "balance": n / 100} for c, n in sorted(amounts.items()) if n]
        friend["balance"] = amounts.get(preferred, 0) / 100
        friend["balance_currency"] = preferred
        result.append(friend)
    return result


# ─── EXPENSE DETAIL/EDIT ─────────────────────────────────
@api_router.get("/expenses/{expense_id}")
async def get_expense_detail(expense_id: str, request: Request):
    expense = await require_expense(expense_id, await get_current_user(request))
    expense.pop("history", None)

    group = await db.groups.find_one({"group_id": expense["group_id"]}, {"_id": 0})
    member_map = {m["user_id"]: m["name"] for m in group["members"]} if group else {}
    expense["paid_by_name"] = member_map.get(expense["paid_by"], "Unknown")
    expense["payments"] = [{**p, "name": member_map.get(p["user_id"], "Unknown")} for p in expense.get("payments", [])]
    expense["group_name"] = group["name"] if group else "Unknown"
    for split in expense.get("splits", []):
        split["name"] = member_map.get(split["user_id"], "Unknown")

    return expense

@api_router.put("/expenses/{expense_id}")
async def update_expense(expense_id: str, request: Request):
    user = await get_current_user(request)
    expense = await require_expense(expense_id, user)
    body = await request.json()
    if "revision" in body and body["revision"] != expense.get("revision", 0):
        raise HTTPException(409, "Expense changed; refresh and retry")

    update = {}
    for field in ["description", "amount", "currency", "category", "notes"]:
        if field in body:
            update[field] = body[field]

    group = await require_group(expense["group_id"], user)
    if group.get("archived"): raise HTTPException(409,"Group is archived")
    if "expense_date" in body: update["expense_date"]=validated_expense_date(body["expense_date"])
    currency = update.get("currency", expense["currency"])
    amount = update.get("amount", expense["amount"])
    amount_units(amount, currency)
    if not str(update.get("description", expense["description"])).strip():
        raise HTTPException(400, "Description required")
    if any(k in body for k in ("amount", "currency", "split_type", "splits", "paid_by", "payments")):
        split_type = body.get("split_type", expense["split_type"])
        payer = body.get("paid_by", expense["paid_by"])
        member_ids = [m["user_id"] for m in group["members"]]
        old_payments = expense.get("payments", [])
        if "payments" in body:
            raw_payments = body["payments"]
        elif len(old_payments) > 1:
            raw_payments = old_payments
        else:
            raw_payments = []
        payments = validated_payments(amount, currency, payer, raw_payments, member_ids)
        raw = body.get("splits", expense["splits"])
        if split_type == "exact" and "splits" not in body and amount != expense["amount"]:
            raise HTTPException(400, "Provide updated exact splits")
        update.update({"split_type": split_type, "paid_by": payments[0]["user_id"], "payments": payments, "splits": validated_splits(amount, currency, split_type, raw, member_ids)})

    if "fx_quote_id" in body and body["fx_quote_id"]:
        update["fx_conversion"]=await expense_fx(body["fx_quote_id"],user,amount,currency,update.get("expense_date",expense.get("expense_date",validated_expense_date(None))))
    elif expense.get("fx_conversion") and (amount!=expense["amount"] or currency!=expense["currency"] or update.get("expense_date",expense.get("expense_date"))!=expense.get("expense_date")):
        raise HTTPException(400,"Converted expense amount, currency or date requires a new matching historical quote")
    if "receipt_items" in body or any(k in body for k in ("amount","currency","splits","split_type")):
        update["receipt_items"]=validate_receipt_items(body.get("receipt_items",expense.get("receipt_items",[])),amount,currency,update.get("splits",expense["splits"]),[m["user_id"] for m in group["members"]])
    if update:
        result = await db.expenses.update_one({**expense_revision_filter(expense), "deleted_at": {"$exists": False}},
            {"$set": update, "$inc": {"revision": 1}, "$push": {"history": expense_audit(expense, user, "edited")}})
        if not result.modified_count:
            raise HTTPException(409, "Expense changed; refresh and retry")

    await add_activity(
        "expense_edited", expense["group_id"],
        f"{user['name']} edited expense '{body.get('description', expense['description'])}'",
        user["user_id"], user["name"]
    )

    updated = await db.expenses.find_one({"expense_id": expense_id}, {"_id": 0, "history": 0})
    return updated

# ─── REMINDERS ────────────────────────────────────────────
@api_router.post("/reminders")
async def send_reminder(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    to_user_id, group_id = body.get("to_user_id"), body.get("group_id")
    group = await require_group(group_id, user)
    currency = body.get("currency", user.get("default_currency", "USD"))
    units = amount_units(body.get("amount"), currency)
    balances = (await compute_currency_balances([group_id]))[group_id].get(currency, {})
    due = next((d["amount"] for d in simplify_debts(balances) if d["from_user"] == to_user_id and d["to_user"] == user["user_id"]), 0)
    if not due or units > amount_units(due, currency):
        raise HTTPException(400, "Reminder must match an outstanding payment")
    if to_user_id.startswith("guest_"):
        raise HTTPException(409, "Invite this guest before requesting payment")
    amount = units_amount(units, currency)
    count = await send_push([to_user_id], {"title": "Payment reminder", "message": f"{user['name']} requested {currency} {amount:.2f} in '{group['name']}'", "action_url": "/group/" + group_id}, f"reminder:{group_id}:{user['user_id']}:{datetime.now(timezone.utc).strftime('%Y%m%d%H')}")
    if not count:
        return {"status": "already_reminded", "message": "Already reminded this hour"}
    reminder = {"reminder_id": "rem_" + uuid.uuid4().hex, "from_user": user["user_id"], "from_name": user["name"], "to_user": to_user_id,
                "to_name": next(m["name"] for m in group["members"] if m["user_id"] == to_user_id), "group_id": group_id, "amount": amount, "currency": currency,
                "status": "in_app_created", "created_at": datetime.now(timezone.utc)}
    await db.reminders.insert_one(reminder)
    await add_activity("reminder_sent", group_id, f"{user['name']} requested payment", user["user_id"], user["name"])
    return {k: v for k,v in reminder.items() if k != "_id"}

@api_router.get("/reminders")
async def get_reminders(request: Request):
    user = await get_current_user(request)
    reminders = await db.reminders.find(
        {"$or": [{"from_user": user["user_id"]}, {"to_user": user["user_id"]}]},
        {"_id": 0}
    ).sort("created_at", -1).to_list(50)
    return reminders

# ─── UTILITY ROUTES ───────────────────────────────────────
@api_router.get("/categories")
async def get_categories():
    return CATEGORIES

# ─── RECURRING EXPENSES ───────────────────────────────────
@api_router.post("/recurring-expenses")
async def create_recurring_expense(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    group = await require_group(body.get("group_id"), user)
    if group.get("archived"): raise HTTPException(409,"Group is archived")
    ids = [m["user_id"] for m in group["members"] if not m.get("inactive")]
    if body.get("paid_by") not in ids:
        raise HTTPException(400, "Payer must be a group member")
    currency = body.get("currency", "USD")
    amount = body.get("amount")
    amount_units(amount, currency)
    description = str(body.get("description", "")).strip()
    if not description:
        raise HTTPException(400, "Description required")
    frequency = body.get("frequency", "monthly")
    if frequency not in {"weekly", "fortnightly", "monthly", "yearly"}:
        raise HTTPException(400, "Unsupported recurrence")
    try:
        due = parse_due(body.get("next_due") or datetime.now(timezone.utc))
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(400, "Invalid first due date")
    if due < datetime.now(timezone.utc) - timedelta(days=1):
        raise HTTPException(400, "First due date cannot be in the past")
    split_type = body.get("split_type", "equal")
    splits = validated_splits(amount, currency, split_type, body.get("splits", []), ids)
    recurring = {"recurring_id": "rec_" + uuid.uuid4().hex, "group_id": group["group_id"], "description": description,
                 "amount": amount, "currency": currency, "category": body.get("category", "Others"),
                 "paid_by": body["paid_by"], "split_type": split_type, "splits": splits, "frequency": frequency,
                 "next_due": due.isoformat(), "anchor_day": due.day, "anchor_month": due.month,
                 "active": True, "created_by": user["user_id"], "created_at": datetime.now(timezone.utc)}
    await db.recurring_expenses.insert_one(recurring)
    await add_activity("recurring_created", group["group_id"], f"{user['name']} scheduled '{description}' ({frequency})", user["user_id"], user["name"])
    return {k: v for k, v in recurring.items() if k != "_id"}

def parse_due(value):
    due = datetime.fromisoformat(value.replace("Z", "+00:00")) if isinstance(value, str) else value
    if not isinstance(due, datetime):
        raise ValueError("Invalid schedule date")
    return due.replace(tzinfo=timezone.utc) if due.tzinfo is None else due.astimezone(timezone.utc)

def next_occurrence(due, frequency, anchor_day, anchor_month=None):
    if frequency in {"weekly", "fortnightly"}:
        return due + timedelta(days=7 if frequency == "weekly" else 14)
    if frequency == "monthly":
        year, month = due.year + (due.month == 12), due.month % 12 + 1
    elif frequency == "yearly":
        year, month = due.year + 1, anchor_month or due.month
    else:
        raise ValueError("Unsupported recurrence")
    return due.replace(year=year, month=month, day=min(anchor_day, calendar.monthrange(year, month)[1]))

async def materialize_recurring(rec, now):
    if not rec.get("active"):
        raise HTTPException(409, "Schedule is inactive")
    due = parse_due(rec["next_due"])
    if due > now:
        raise HTTPException(409, "Next expense is not due yet")
    group = await db.groups.find_one({"group_id": rec["group_id"]}, {"_id": 0})
    if not group:
        raise HTTPException(404, "Group not found")
    if group.get("archived"): raise HTTPException(409,"Group is archived")
    member_ids = [m["user_id"] for m in group["members"] if not m.get("inactive")]
    resolve_participants(rec, guest_aliases(group))
    if rec["paid_by"] not in member_ids:
        raise HTTPException(409, "Schedule payer is no longer a member")
    split_type = rec.get("split_type", "equal")
    splits = validated_splits(rec["amount"], rec["currency"], split_type, rec.get("splits", []), member_ids)
    expense_id = "exp_rec_" + hashlib.sha256((rec["recurring_id"] + ":" + due.isoformat()).encode()).hexdigest()
    expense = {"expense_id": expense_id, "group_id": rec["group_id"], "description": rec["description"] + " (recurring)",
               "amount": rec["amount"], "currency": rec["currency"], "category": rec["category"], "paid_by": rec["paid_by"],
               "split_type": split_type, "splits": splits, "notes": "Scheduled recurring expense", "recurring_id": rec["recurring_id"],
               "scheduled_for": due, "created_by": rec["created_by"], "created_at": due}
    # Deterministic ID plus a unique index means retries/multiple workers cannot duplicate a due occurrence.
    try:
        inserted = await db.expenses.update_one({"expense_id": expense_id}, {"$setOnInsert": expense}, upsert=True)
    except DuplicateKeyError:
        inserted = None
    following = next_occurrence(due, rec["frequency"], rec.get("anchor_day", due.day), rec.get("anchor_month", due.month))
    await db.recurring_expenses.update_one({"recurring_id": rec["recurring_id"], "active": True, "next_due": rec["next_due"]},
                                          {"$set": {"next_due": following.isoformat(), "anchor_day": rec.get("anchor_day", due.day), "anchor_month": rec.get("anchor_month", due.month), "last_generated_at": now}})
    if inserted is not None and inserted.upserted_id:
        creator = next((m["name"] for m in group["members"] if m["user_id"] == rec["created_by"]), "Schedule")
        await add_activity("expense_added", rec["group_id"], f"Recurring expense: {rec['description']}", rec["created_by"], creator)
    return expense

async def recurring_worker():
    while True:
        try:
            now = datetime.now(timezone.utc)
            async for rec in db.recurring_expenses.find({"active": True}, {"_id": 0}):
                try:
                    # Limit per-cycle catch-up to one occurrence per schedule.
                    if parse_due(rec["next_due"]) <= now:
                        await materialize_recurring(rec, now)
                except Exception:
                    logger.warning("Recurring expense could not be generated: %s", rec.get("recurring_id"), exc_info=True)
        except Exception:
            logger.warning("Recurring worker iteration failed", exc_info=True)
        await asyncio.sleep(60)

@api_router.get("/recurring-expenses")
async def list_recurring_expenses(request: Request, group_id: Optional[str] = None):
    user = await get_current_user(request)
    if group_id:
        await require_group(group_id, user)
        query = {"group_id": group_id}
    else:
        groups = await db.groups.find(
            {"members.user_id": user["user_id"]}, {"group_id": 1, "_id": 0}
        ).to_list(100)
        query = {"group_id": {"$in": [g["group_id"] for g in groups]}}

    recurring = await db.recurring_expenses.find(query, {"_id": 0}).to_list(100)
    aliases = {g["group_id"]: guest_aliases(g) async for g in db.groups.find(
        {"group_id": {"$in": list({r["group_id"] for r in recurring})}}, {"group_id": 1, "members": 1})}
    return [resolve_participants(r, aliases.get(r["group_id"])) for r in recurring]

@api_router.delete("/recurring-expenses/{recurring_id}")
async def delete_recurring(recurring_id: str, request: Request):
    user = await get_current_user(request)
    rec = await db.recurring_expenses.find_one({"recurring_id": recurring_id})
    if not rec:
        raise HTTPException(404, "Recurring expense not found")
    await require_group(rec["group_id"], user)
    await db.recurring_expenses.delete_one({"recurring_id": recurring_id})
    return {"message": "Recurring expense deleted"}

@api_router.post("/recurring-expenses/{recurring_id}/trigger")
async def trigger_recurring(recurring_id: str, request: Request):
    user = await get_current_user(request)
    rec = await db.recurring_expenses.find_one({"recurring_id": recurring_id}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "Recurring expense not found")
    await require_group(rec["group_id"], user)
    return await materialize_recurring(rec, datetime.now(timezone.utc))

@api_router.get("/expenses/search/all")
async def search_expenses(request: Request, q: str = "", category: str = "", min_amount: float = 0, max_amount: float = 1000000000, currency: str = "", group_id: str = "", start_date: str = "", end_date: str = "", offset: int = 0, limit: int = 100):
    user = await get_current_user(request)
    groups = await db.groups.find(
        {"members.user_id": user["user_id"]}, {"group_id": 1, "name": 1, "members": 1, "_id": 0}
    ).to_list(None)
    aliases = {g["group_id"]: guest_aliases(g) for g in groups}
    group_ids = [g["group_id"] for g in groups]
    group_map = {g["group_id"]: g["name"] for g in groups}

    query: dict = {"group_id": {"$in": group_ids}, "deleted_at": {"$exists": False}}
    if offset<0 or not 1<=limit<=200 or min_amount<0 or max_amount<min_amount: raise HTTPException(400,"Invalid search filters")
    if group_id:
        if group_id not in group_ids: raise HTTPException(404,"Group not found")
        query["group_id"]=group_id
    if currency:
        amount_units(0,currency,False)
        query["currency"]=currency
    if start_date or end_date:
        # Legacy records use creation date when no expense_date has been recorded.
        if start_date: validated_expense_date(start_date)
        if end_date: validated_expense_date(end_date)
        if start_date and end_date and start_date>end_date: raise HTTPException(400,"Invalid date range")
        date_filter={}
        legacy_filter={}
        if start_date: date_filter["$gte"]=start_date; legacy_filter["$gte"]=datetime.fromisoformat(start_date).replace(tzinfo=timezone.utc)
        if end_date: date_filter["$lte"]=end_date; legacy_filter["$lt"]=datetime.fromisoformat(end_date).replace(tzinfo=timezone.utc)+timedelta(days=1)
        query["$and"]=[{"$or":[{"expense_date":date_filter},{"expense_date":{"$exists":False},"created_at":legacy_filter}]}]
    if q:
        query["$or"]=[{key:{"$regex":re.escape(q[:200]),"$options":"i"}} for key in ("description","notes")]
    if category:
        query["category"] = category
    if min_amount > 0:
        query["amount"] = {"$gte": min_amount}
    if max_amount < 1000000000:
        query.setdefault("amount", {})
        query["amount"]["$lte"] = max_amount

    expenses = await db.expenses.find(query, {"_id": 0, "history": 0}).sort([("created_at",-1),("expense_id",1)]).skip(offset).to_list(limit)
    for exp in expenses:
        resolve_participants(exp, aliases[exp["group_id"]])
        exp["group_name"] = group_map.get(exp["group_id"], "Unknown")
    return expenses

# ─── GROUP INVITE LINKS ──────────────────────────────────
@api_router.post("/groups/{group_id}/invite-link")
async def create_invite_link(group_id: str, request: Request, guest_id: Optional[str] = None):
    user = await get_current_user(request)
    authorized = await require_group(group_id, user)
    if authorized.get("archived"): raise HTTPException(409,"Group is archived")
    if authorized.get("kind") == "friend":
        raise HTTPException(400, "Private friendships cannot be shared")
    group = await db.groups.find_one({"group_id": group_id}, {"_id": 0})
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    if guest_id is not None:
        if group["created_by"] != user["user_id"]:
            raise HTTPException(403, "Only the owner can invite a guest")
        if not any(m.get("guest") and m["user_id"] == guest_id for m in group["members"]):
            raise HTTPException(409, "Guest is unavailable")
    invite_code = "inv_" + (uuid.uuid4().hex if guest_id else uuid.uuid4().hex[:16])
    await db.group_invites.insert_one({
        "invite_code": invite_code,
        "group_id": group_id,
        "group_name": group["name"],
        "created_by": user["user_id"],
        "uses": 0,
        "max_uses": 1 if guest_id else 50,
        "guest_id": guest_id,
        "active": True,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        "created_at": datetime.now(timezone.utc)
    })
    return {"invite_code": invite_code, "group_name": group["name"]}

@api_router.get("/groups/invite/{invite_code}")
async def preview_invite(invite_code: str, request: Request):
    invite = await db.group_invites.find_one({"invite_code": invite_code, "active": True, "expires_at": {"$gt": datetime.now(timezone.utc)}, "$expr": {"$lt": ["$uses", "$max_uses"]}}, {"_id": 0})
    if not invite:
        raise HTTPException(404, "Invalid or expired invitation")
    group = await db.groups.find_one({"group_id": invite["group_id"],"archived":{"$ne":True}}, {"name": 1, "members": 1, "_id": 0})
    if not group:
        raise HTTPException(404, "Invalid or expired invitation")
    preview = {"group_name": group["name"], "expires_at": invite["expires_at"]}
    if request.headers.get("Authorization"):
        user = await get_current_user(request)
        members = group["members"]
        preview["inviter"] = next((m["name"] for m in members if m["user_id"] == invite["created_by"]), None)
        preview["already_joined"] = any(m["user_id"] == user["user_id"] for m in members)
        preview["members"] = [{"name": m["name"], "guest": bool(m.get("guest"))} for m in members if not m.get("inactive")]
        if invite.get("guest_id"):
            guest = next((m for m in members if m.get("guest") and m["user_id"] == invite["guest_id"]), None)
            if not guest:
                raise HTTPException(409, "This guest has already joined or was removed")
            preview["guest_name"] = guest["name"]
    return preview

@api_router.post("/groups/join/{invite_code}")
async def join_via_invite(invite_code: str, request: Request):
    user = await get_current_user(request)
    invite = await db.group_invites.find_one({"invite_code": invite_code, "active": True, "expires_at": {"$gt": datetime.now(timezone.utc)}}, {"_id": 0})
    if not invite:
        raise HTTPException(status_code=404, detail="Invalid or expired invite link")

    group = await db.groups.find_one({"group_id": invite["group_id"]}, {"_id": 0})
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    if group.get("archived"): raise HTTPException(409,"Group is archived")
    if any(m["user_id"] == user["user_id"] for m in group["members"]):
        return {"message": "Already a member", "group_id": group["group_id"]}

    new_member = {"user_id": user["user_id"], "email": user["email"], "name": user["name"]}
    reserved = await db.group_invites.update_one(
        {"invite_code": invite_code, "active": True, "expires_at": {"$gt": datetime.now(timezone.utc)}, "$expr": {"$lt": ["$uses", "$max_uses"]}},
        {"$inc": {"uses": 1}}
    )
    if not reserved.modified_count:
        raise HTTPException(409, "Invite expired or usage limit reached")
    try:
        condition = {"group_id": invite["group_id"], "archived": {"$ne": True},
                     "members.user_id": {"$ne": user["user_id"]}}
        if invite.get("guest_id"):
            guest_id = invite["guest_id"]
            condition.update({"created_by": invite["created_by"],
                              "members": {"$elemMatch": {"user_id": guest_id, "guest": True}}})
            new_member["guest_id"] = guest_id
            joined = await db.groups.update_one(condition, {"$set": {"members.$[guest]": new_member}},
                                                array_filters=[{"guest.user_id": guest_id, "guest.guest": True}])
        else:
            joined = await db.groups.update_one(condition, {"$push": {"members": new_member}})
    except Exception:
        await db.group_invites.update_one({"invite_code": invite_code}, {"$inc": {"uses": -1}})
        raise
    if not joined.modified_count:
        await db.group_invites.update_one({"invite_code": invite_code}, {"$inc": {"uses": -1}})
        current = await db.groups.find_one({"group_id": invite["group_id"], "members.user_id": user["user_id"]})
        if not current:
            raise HTTPException(404, "Group not found")
        return {"message": "Already a member", "group_id": invite["group_id"]}

    await add_activity(
        "member_added", invite["group_id"],
        f"{user['name']} joined via invite link",
        user["user_id"], user["name"]
    )

    return {"message": "Joined group", "group_id": invite["group_id"], "group_name": group["name"]}

# ─── EXPENSE COMMENTS ────────────────────────────────────
@api_router.post("/expenses/{expense_id}/comments")
async def add_comment(expense_id: str, request: Request):
    user = await get_current_user(request)
    await require_expense(expense_id, user)
    body = await request.json()
    text = body.get("text", "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Comment text required")

    comment = {
        "comment_id": f"cmt_{uuid.uuid4().hex[:12]}",
        "expense_id": expense_id,
        "user_id": user["user_id"],
        "user_name": user["name"],
        "text": text,
        "created_at": datetime.now(timezone.utc)
    }
    await db.expense_comments.insert_one(comment)
    return {k: v for k, v in comment.items() if k != "_id"}

@api_router.get("/expenses/{expense_id}/comments")
async def get_comments(expense_id: str, request: Request):
    await require_expense(expense_id, await get_current_user(request))
    comments = await db.expense_comments.find(
        {"expense_id": expense_id}, {"_id": 0}
    ).sort("created_at", 1).to_list(100)
    return comments

@api_router.get("/currencies")
async def get_currencies():
    return [{**c,'minor_units':get_currency_precision(c['code'])} for c in CURRENCIES]

@api_router.get("/")
async def root():
    return {"message": "Splitwisely API", "version": "1.0.0"}

# ─── APP SETUP ────────────────────────────────────────────

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=[x.strip() for x in os.getenv("CORS_ORIGINS", "http://localhost:8081,http://127.0.0.1:8081").split(",") if x.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── CURRENCY CONVERSION ──────────────────────────────────
@api_router.get("/currency/rates")
async def get_exchange_rates():
    """Explicitly configured FX provider. Never substitute invented rates."""
    now = datetime.now(timezone.utc)
    cached = exchange_rates_cache["last_updated"]
    if cached and (now - cached).total_seconds() < 3600 and exchange_rates_cache["rates"]:
        return {"base": "USD", "rates": exchange_rates_cache["rates"], "last_updated": cached.isoformat(), "stale": False}
    url = os.getenv("FX_RATES_URL", "")
    if not url or not url.startswith("https://"):
        raise HTTPException(503, "Currency conversion provider is not configured")
    try:
        async with httpx.AsyncClient(timeout=10) as fx_client:
            result = await fx_client.get(url)
            result.raise_for_status()
        data = result.json()
        if data.get("result") == "error" or data.get("success") is False or data.get("base_code", data.get("base", "USD")) != "USD":
            raise ValueError("Invalid FX response")
        rates = {}
        for key, value in data.get("conversion_rates", data.get("rates", {})).items():
            rate = Decimal(str(value))
            if rate.is_finite() and rate > 0:
                rates[key] = float(rate)
        if len(rates) < 2:
            raise ValueError("No usable FX rates")
        rates["USD"] = 1.0
        exchange_rates_cache.update({"rates": rates, "base": "USD", "last_updated": now})
        return {"base": "USD", "rates": rates, "last_updated": now.isoformat(), "stale": False}
    except Exception:
        if cached and exchange_rates_cache["rates"]:
            return {"base": "USD", "rates": exchange_rates_cache["rates"], "last_updated": cached.isoformat(), "stale": True}
        raise HTTPException(503, "Exchange rates are unavailable")

@api_router.post("/currency/convert")
async def convert_currency(request: Request):
    await get_current_user(request)
    body = await request.json()
    source = str(body.get("from", "USD")).upper()
    target = str(body.get("to", "USD")).upper()
    amount = units_amount(amount_units(body.get("amount"), source, positive=False), source)
    if source == target:
        return {"original_amount": amount, "from_currency": source, "to_currency": target, "converted_amount": amount, "rate": 1, "stale": False}
    rates_data = await get_exchange_rates()
    if rates_data["stale"]:
        raise HTTPException(503, "Exchange rates are stale; retry when rates refresh")
    rates = rates_data["rates"]
    if source not in rates or target not in rates:
        raise HTTPException(400, "Unsupported currency pair")
    rate = Decimal(str(rates[target])) / Decimal(str(rates[source]))
    scale = Decimal(1).scaleb(-get_currency_precision(target))
    converted = (Decimal(str(amount)) * rate).quantize(scale)
    return {"original_amount": amount, "from_currency": source, "to_currency": target, "converted_amount": float(converted),
            "rate": float(rate), "last_updated": rates_data["last_updated"], "stale": False}

@api_router.get("/groups/{group_id}/export")
async def export_group_summary(group_id: str, request: Request, format: str = "json", currency: Optional[str] = None):
    import csv
    import io
    user = await get_current_user(request)
    group = await require_group(group_id, user)
    currencies = (await compute_currency_balances([group_id]))[group_id]
    names = {m["user_id"]: m["name"] for m in group["members"]}
    expenses = await db.expenses.find({"group_id": group_id, "deleted_at": {"$exists": False}}, {"_id": 0, "history": 0}).to_list(None)
    settlements = await db.settlements.find({"group_id": group_id}, {"_id": 0}).to_list(None)
    aliases = guest_aliases(group)
    for row in expenses + settlements:
        resolve_participants(row, aliases)
    rows = [{"date": str(e["created_at"]), "description": e["description"], "amount": e["amount"], "currency": e.get("currency", "USD"), "category": e.get("category", "Others"), "paid_by": names.get(e["paid_by"], "Unknown")} for e in expenses]
    if format == "csv":
        stream = io.StringIO()
        fields = ["date", "description", "amount", "currency", "category", "paid_by"]
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        def safe_cell(value):
            return "'" + value if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")) else value
        writer.writerows({k: safe_cell(v) for k, v in row.items()} for row in rows)
        return Response(content=stream.getvalue(), media_type="text/csv")
    if format != "json":
        raise HTTPException(400, "Unsupported format")
    breakdown = []
    for code in sorted(set(currencies) | {row["currency"] for row in rows}):
        subset = [row for row in rows if row["currency"] == code]
        cats, paid = {}, {}
        for row in subset:
            n = ledger_cents(row["amount"])
            cats[row["category"]] = cats.get(row["category"], 0) + n
            paid[row["paid_by"]] = paid.get(row["paid_by"], 0) + n
        net = currencies.get(code, {})
        breakdown.append({"currency": code, "total_expenses": len(subset), "total_amount": sum(ledger_cents(row["amount"]) for row in subset) / 100,
                          "category_breakdown": [{"category": name, "total": n / 100} for name, n in cats.items()],
                          "paid_by_member": [{"name": name, "amount": n / 100} for name, n in paid.items()],
                          "current_balances": [{"name": names.get(uid, "Unknown"), "balance": n} for uid, n in net.items()],
                          "settlements_needed": [{"from": names.get(d["from_user"], "Unknown"), "to": names.get(d["to_user"], "Unknown"), "amount": d["amount"]} for d in simplify_debts(net)]})
    preferred = currency or user.get("default_currency", "USD")
    legacy = next((r for r in breakdown if r["currency"] == preferred), {"currency": preferred, "total_amount": 0, "category_breakdown": [], "paid_by_member": [], "current_balances": [], "settlements_needed": []})
    return {**legacy, "group_name": group["name"], "export_date": datetime.now(timezone.utc).isoformat(), "members": list(names.values()), "total_expenses": len(expenses), "total_settlements": len(settlements), "by_currency": breakdown, "expenses": rows}


async def expense_fx(quote_id,user,amount,currency,day):
    if not isinstance(quote_id,str) or len(quote_id)>100: raise HTTPException(400,"Invalid FX quote")
    quote=await db.fx_quotes.find_one({"quote_id":quote_id,"user_id":user["user_id"],"expires_at":{"$gt":datetime.now(timezone.utc)}},{"_id":0,"user_id":0,"expires_at":0})
    if not quote or quote["to"]!=currency or quote["date"]!=day or amount_units(quote["converted_amount"],currency)!=amount_units(amount,currency):
        raise HTTPException(400,"FX quote must match the expense amount, currency and date")
    return quote

def validated_expense_date(value):
    if not value: return datetime.now(timezone.utc).date().isoformat()
    from datetime import date
    try: return date.fromisoformat(value).isoformat()
    except (ValueError,TypeError): raise HTTPException(400,"Date must be YYYY-MM-DD")

def validate_receipt_items(items,amount,currency,splits,member_ids):
    if not items: return []
    if not isinstance(items,list) or len(items)>100: raise HTTPException(400,"Invalid receipt items")
    totals={}
    result=[]
    for item in items:
        if not isinstance(item,dict) or not isinstance(item.get("name"),str) or not item["name"].strip(): raise HTTPException(400,"Item name required")
        participants=item.get("participants")
        if not isinstance(participants,list) or not participants: raise HTTPException(400,"Item participants required")
        try:
            value=Decimal(str(item.get("amount")))
            if not value.is_finite() or not value: raise ValueError()
        except (ValueError,InvalidOperation): raise HTTPException(400,"Invalid item amount")
        sign=-1 if value<0 else 1
        parts=validated_splits(abs(value),currency,"equal",[{"user_id":uid} for uid in participants],member_ids)
        for part in parts: totals[part["user_id"]]=totals.get(part["user_id"],0)+sign*amount_units(part["amount"],currency,False)
        result.append({"name":item["name"][:200],"amount":sign*units_amount(amount_units(abs(value),currency),currency),"participants":[p["user_id"] for p in parts]})
    expected={p["user_id"]:amount_units(p["amount"],currency,False) for p in splits}
    if {k:v for k,v in totals.items() if v}!={k:v for k,v in expected.items() if v} or sum(totals.values())!=amount_units(amount,currency):
        raise HTTPException(400,"Item allocations must reconcile with expense splits")
    return result

import sys
import google_oidc
import account_group_routes
import receipt_fx_routes
google_oidc.install(sys.modules[__name__])
account_group_routes.install(sys.modules[__name__])
receipt_fx_routes.install(sys.modules[__name__])
app.include_router(api_router)

@app.get("/health")
async def health():
    try:
        await db.command("ping")
        return {"status":"ok"}
    except Exception:
        raise HTTPException(503,"Database unavailable")

@app.on_event("startup")
async def startup():
    if PRODUCTION:
        if not os.getenv('MONGO_URL') or not os.getenv('DB_NAME'):
            raise RuntimeError('Production requires explicit Mongo configuration')
        origins=[x.strip() for x in os.getenv('CORS_ORIGINS','').split(',') if x.strip()]
        if not origins or any(not x.startswith('https://') for x in origins):
            raise RuntimeError('Production requires explicit HTTPS CORS origins')
        if not SMTP_ENABLED:
            raise RuntimeError('Production email verification and recovery require SMTP')
    await db.users.create_index("user_id", unique=True)
    await db.users.create_index("google_sub",unique=True,sparse=True)
    await db.google_flows.create_index("state",unique=True)
    await db.google_flows.create_index("poll_hash",unique=True)
    await db.google_flows.create_index("expires_at",expireAfterSeconds=0)
    await db.users.create_index("email")
    await db.users.create_index("email", name="unique_nonempty_email", unique=True, partialFilterExpression={"email": {"$type": "string", "$gt": ""}})
    await db.email_challenges.create_index("challenge_id", unique=True)
    await db.email_challenges.create_index("expires_at", expireAfterSeconds=0)
    await db.auth_rate_limits.create_index("expires_at", expireAfterSeconds=0)
    await db.users.create_index("phone_number")
    await db.users.create_index("phone_number", name="unique_nonempty_phone", unique=True, partialFilterExpression={"phone_number": {"$type": "string", "$gt": ""}})
    await db.user_sessions.create_index("session_token", unique=True)
    await db.user_sessions.create_index("expires_at", expireAfterSeconds=0)
    await db.groups.create_index("group_id", unique=True)
    await db.friendships.create_index("pair_key", unique=True)
    await db.friendships.create_index([("recipient", 1), ("status", 1)])
    await db.friendships.create_index([("sender", 1), ("status", 1)])
    await db.groups.create_index("members.user_id")
    await db.fx_quotes.create_index("quote_id",unique=True)
    await db.fx_quotes.create_index("expires_at",expireAfterSeconds=0)
    await db.receipts.create_index("expense_id",unique=True)
    await db.expenses.create_index("expense_id", unique=True)
    await db.expenses.create_index("group_id")
    await db.expenses.create_index([("group_id", 1), ("created_at", -1)])
    await db.settlements.create_index("settlement_id", unique=True)
    await db.settlements.create_index("group_id")
    await db.activities.create_index("group_id")
    await db.activities.create_index("created_at")
    await db.recurring_expenses.create_index("group_id")
    await db.group_invites.create_index("invite_code", unique=True)
    await db.expense_comments.create_index("expense_id")
    await db.phone_otps.create_index("phone_number")
    await db.push_devices.create_index("token", unique=True)
    await db.push_devices.create_index("user_id")
    await db.notifications.create_index("notification_id", unique=True)
    await db.notifications.create_index([("user_id", 1), ("created_at", -1)])
    await db.notifications.create_index([("push_status", 1), ("next_attempt", 1)])
    if os.getenv("RUN_NOTIFICATION_WORKER", "true").lower() == "true":
        app.state.notification_task = asyncio.create_task(notification_worker())
    if os.getenv("RUN_RECURRING_WORKER", "true").lower() == "true":
        app.state.recurring_task = asyncio.create_task(recurring_worker())
    logger.info("Splitwisely API started. Indexes created.")

@app.on_event("shutdown")
async def shutdown_db_client():
    for name in ("recurring_task", "notification_task"):
        task = getattr(app.state, name, None)
        if task:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
    await push_client.aclose()
    client.close()
