"""Supplemental receipt storage, historical FX quotations and data checks."""
import base64
import binascii
import os
import secrets
from datetime import datetime,timezone,date,timedelta
from decimal import Decimal
import httpx
from fastapi import HTTPException,Request,Response

from io import BytesIO
import asyncio
import ssl
from PIL import Image, ImageOps


def receipt_image(encoded, for_scan=False):
    """Decode a single bounded image. Strip embedded metadata before storage or transfer."""
    limit = 9_000_000 if for_scan else 2_000_000
    if not isinstance(encoded, str) or not encoded or len(encoded) > 4*((limit+2)//3):
        raise HTTPException(400, f"Choose a photo smaller than {limit // 1000000} MB")
    try:
        raw = base64.b64decode(encoded, validate=True)
        formats = ["JPEG", "PNG", "WEBP"] if for_scan else ["JPEG", "PNG"]
        with Image.open(BytesIO(raw), formats=formats) as photo:
            if len(raw) > limit or photo.width * photo.height > 20_000_000 or getattr(photo, "is_animated", False):
                raise ValueError()
            photo.load()
            clean = ImageOps.exif_transpose(photo).convert("RGB")
            clean.thumbnail((2400, 2400))
            clean.info.clear()
            out = BytesIO()
            clean.save(out, format="JPEG", quality=87)
            if out.tell() > limit:
                raise ValueError()
            return out.getvalue(), "image/jpeg"
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError, binascii.Error):
        raise HTTPException(400, "Choose a valid single JPEG or PNG under 20 megapixels")


def review_draft(result, amount_units, units_amount, categories):
    code = result["currency"]
    total = units_amount(amount_units(result["total"], code), code)
    items = result.get("items") or []
    if not isinstance(items, list) or len(items) > 100:
        raise ValueError()
    lines = []
    for item in items:
        if not isinstance(item, dict) or not isinstance(item.get("name"), str):
            raise ValueError()
        price = item.get("price")
        if price is not None:
            number = Decimal(str(price))
            price = units_amount(amount_units(abs(number), code, False), code) * (-1 if number < 0 else 1)
        lines.append({"name": item["name"].strip()[:100], "price": price})
    store = result.get("store")
    category = result.get("suggested_category")
    try:
        day = date.fromisoformat(result.get("date")).isoformat()
    except (TypeError, ValueError):
        day = None
    return {"total": total, "currency": code, "items": lines, "date": day,
            "store": store.strip()[:160] if isinstance(store, str) else None,
            "suggested_category": category if category in categories else "Others",
            "requires_review": True}


async def fetch_rates(day=None):
    """Obtain a dated USD reference table. No personal or transaction data is sent."""
    template = os.getenv("FX_HISTORICAL_URL" if day else "FX_RATES_URL", "")
    if template and (not template.startswith("https://") or (day and "{date}" not in template)):
        raise ValueError("Invalid FX provider configuration")
    url = template or "https://api.frankfurter.dev/v2/rates?base=USD" + ("&date={date}" if day else "")
    if day:
        url = url.replace("{date}", day.isoformat())
    async with httpx.AsyncClient(timeout=15, verify=ssl.create_default_context()) as client:
        response = await client.get(url)
        response.raise_for_status()
        rows = response.json()
    if isinstance(rows, dict):
        if rows.get("result") == "error" or rows.get("success") is False or rows.get("base", rows.get("base_code")) != "USD":
            raise ValueError("Unexpected base")
        rows = [{"quote": code, "rate": value, "date": rows.get("date"), "base": "USD"}
                for code, value in rows.get("rates", rows.get("conversion_rates", {})).items()]
    rates, dates = {"USD": 1.0}, {}
    today = datetime.now(timezone.utc).date()
    for row in rows:
        code = row["quote"]
        if row["base"] != "USD" or not isinstance(code, str) or len(code) != 3 or code == "USD":
            continue
        stamp = date.fromisoformat(row["date"]) if row.get("date") else None
        if day and stamp != day:
            continue
        if not day and stamp and not 0 <= (today-stamp).days <= 5:
            continue
        rate = Decimal(str(row["rate"]))
        if rate.is_finite() and 0 < rate < 10**12:
            rates[code] = float(rate)
            dates[code] = stamp.isoformat() if stamp else None
    if len(rates) < 2:
        raise ValueError("No usable rates for this date")
    return rates, dates


def install(s):
    router=s.api_router
    @router.put("/expenses/{expense_id}/receipt")
    async def put_receipt(expense_id:str,request:Request):
        user=await s.get_current_user(request)
        expense=await s.require_expense(expense_id,user)
        body=await request.json()
        encoded=body.get("image_base64","")
        raw, mime = await asyncio.to_thread(receipt_image, encoded)
        await s.db.receipts.update_one({"expense_id":expense_id},{"$set":{"group_id":expense["group_id"],"data":raw,"mime":mime,"uploaded_by":user["user_id"],"updated_at":datetime.now(timezone.utc)}},upsert=True)
        return {"status":"saved"}
    @router.get("/expenses/{expense_id}/receipt")
    async def get_receipt(expense_id:str,request:Request):
        await s.require_expense(expense_id,await s.get_current_user(request))
        row=await s.db.receipts.find_one({"expense_id":expense_id})
        if not row: raise HTTPException(404,"No receipt attached")
        return {"image_base64":base64.b64encode(row["data"]).decode(),"mime":row["mime"]}
    @router.delete("/expenses/{expense_id}/receipt")
    async def delete_receipt(expense_id:str,request:Request):
        await s.require_expense(expense_id,await s.get_current_user(request))
        await s.db.receipts.delete_one({"expense_id":expense_id})
        return {"status":"removed"}

    @router.post("/currency/historical-quote")
    async def historical_quote(request:Request):
        user=await s.get_current_user(request)
        body=await request.json()
        source,target=body.get("from"),body.get("to")
        amount=s.units_amount(s.amount_units(body.get("amount"),source),source)
        s.amount_units(0,target,False)
        try:
            day=date.fromisoformat(body.get("date",""))
            if day>datetime.now(timezone.utc).date(): raise ValueError()
        except (ValueError,TypeError): raise HTTPException(400,"Invalid historical date")
        await s.throttle_auth("history:" + user["user_id"], 60, 900)
        try:
            rates, _ = await fetch_rates(day)
            left=Decimal(1) if source=="USD" else Decimal(str(rates[source]))
            right=Decimal(1) if target=="USD" else Decimal(str(rates[target]))
            if not left.is_finite() or not right.is_finite() or min(left,right)<=0: raise ValueError()
            rate=right/left
            converted=(Decimal(str(amount))*rate).quantize(Decimal(1).scaleb(-s.get_currency_precision(target)))
        except Exception: raise HTTPException(503,"No verified historical exchange rate for this date")
        quote={"quote_id":secrets.token_urlsafe(24),"user_id":user["user_id"],"from":source,"to":target,"date":day.isoformat(),"amount":amount,"converted_amount":float(converted),"rate":str(rate),"quoted_at":datetime.now(timezone.utc)}
        await s.db.fx_quotes.insert_one({**quote,"expires_at":datetime.now(timezone.utc)+timedelta(days=30)})
        return {k:v for k,v in quote.items() if k!="user_id"}
