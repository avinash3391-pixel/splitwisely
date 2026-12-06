"""Supplemental receipt storage, historical FX quotations and data checks."""
import base64
import binascii
import os
import secrets
from datetime import datetime,timezone,date,timedelta
from decimal import Decimal
import httpx
from fastapi import HTTPException,Request,Response

def install(s):
    router=s.api_router
    @router.put("/expenses/{expense_id}/receipt")
    async def put_receipt(expense_id:str,request:Request):
        user=await s.get_current_user(request)
        expense=await s.require_expense(expense_id,user)
        body=await request.json()
        encoded=body.get("image_base64","")
        if not isinstance(encoded,str) or len(encoded)>2800000: raise HTTPException(400,"Receipt must be under 2 MB")
        try:
            raw=base64.b64decode(encoded,validate=True)
            if raw.startswith(b"\xff\xd8\xff"): mime="image/jpeg"
            elif raw.startswith(b"\x89PNG\r\n\x1a\n"): mime="image/png"
            else: raise ValueError()
        except (ValueError,binascii.Error): raise HTTPException(400,"Use JPEG or PNG")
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
        template=os.getenv("FX_HISTORICAL_URL","")
        if not template.startswith("https://") or "{date}" not in template:
            raise HTTPException(503,"Historical FX provider not configured")
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                response=await client.get(template.replace("{date}",day.isoformat()))
                response.raise_for_status()
            data=response.json()
            if data.get("date")!=day.isoformat() or data.get("base",data.get("base_code"))!="USD" or data.get("success") is False: raise ValueError()
            rates=data.get("rates",data.get("conversion_rates",{}))
            left=Decimal(1) if source=="USD" else Decimal(str(rates[source]))
            right=Decimal(1) if target=="USD" else Decimal(str(rates[target]))
            if not left.is_finite() or not right.is_finite() or min(left,right)<=0: raise ValueError()
            rate=right/left
            converted=(Decimal(str(amount))*rate).quantize(Decimal(1).scaleb(-s.get_currency_precision(target)))
        except Exception: raise HTTPException(503,"No verified historical exchange rate for this date")
        quote={"quote_id":secrets.token_urlsafe(24),"user_id":user["user_id"],"from":source,"to":target,"date":day.isoformat(),"amount":amount,"converted_amount":float(converted),"rate":str(rate),"quoted_at":datetime.now(timezone.utc)}
        await s.db.fx_quotes.insert_one({**quote,"expires_at":datetime.now(timezone.utc)+timedelta(days=30)})
        return {k:v for k,v in quote.items() if k!="user_id"}
