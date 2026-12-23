"""Real MongoDB acceptance flows. Only creates/drops a randomly named CI database."""
import os
import uuid
from datetime import datetime, timedelta, timezone
import asyncio
import pytest
import httpx
from motor.motor_asyncio import AsyncIOMotorClient
import server

@pytest.mark.asyncio
@pytest.mark.skipif(os.getenv("RUN_MONGO_TESTS") != "true", reason="Requires explicit Mongo integration opt-in")
async def test_multi_user_expense_invite_friend_and_recurring_workflows(monkeypatch):
    connection = AsyncIOMotorClient(os.getenv("MONGO_URL", "mongodb://localhost:27017"), serverSelectionTimeoutMS=10000, tz_aware=True)
    database_name = "splitwisely_ci_" + uuid.uuid4().hex
    monkeypatch.setattr(server, "db", connection[database_name])
    monkeypatch.setenv("RUN_RECURRING_WORKER", "false")
    monkeypatch.setenv("RUN_NOTIFICATION_WORKER", "false")
    try:
        await server.startup()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="http://test") as client:
            async def req(method, route, token=None, data=None, expected=200):
                response = await client.request(method, "/api" + route, headers={"Authorization":"Bearer "+token} if token else {}, json=data)
                assert response.status_code == expected, (method,route,response.status_code,response.text)
                return response.json()

            a,b,c = [await req("POST","/auth/signup",data={"email": n+"@example.test","name":n,"password":"A-test-password123!"}) for n in ["alice","bob","charlie"]]
            at,bt,ct = [u["token"] for u in [a,b,c]]
            aid,bid,cid = [u["user_id"] for u in [a,b,c]]
            group = await req("POST","/groups",at,{"name":"Trip"})
            gid = group["group_id"]
            await req("GET",f"/groups/{gid}",ct,expected=404)
            await req("POST",f"/groups/{gid}/invite-link",ct,{},expected=404)
            invite = await req("POST",f"/groups/{gid}/invite-link",at,{})
            code = invite["invite_code"]
            await server.db.group_invites.update_one({"invite_code":code},{"$set":{"max_uses":1}})
            assert (await req("GET",f"/groups/invite/{code}"))["group_name"] == "Trip"
            assert (await req("POST",f"/groups/join/{code}",bt,{}))["group_id"] == gid
            await req("POST",f"/groups/join/{code}",ct,{},expected=409)
            await req("POST",f"/groups/join/{code}",bt,{})
            expired = await req("POST",f"/groups/{gid}/invite-link",at,{})
            await server.db.group_invites.update_one({"invite_code":expired["invite_code"]},{"$set":{"expires_at":datetime.now(timezone.utc)-timedelta(days=1)}})
            await req("POST",f"/groups/join/{expired['invite_code']}",ct,{},expected=404)

            payload={"group_id":gid,"description":"Dinner","amount":100,"currency":"INR","paid_by":aid,"payments":[{"user_id":aid,"amount":80},{"user_id":bid,"amount":20}],"split_type":"equal","splits":[{"user_id":aid},{"user_id":bid}]}
            await req("POST","/expenses",ct,payload,expected=404)
            expense=await req("POST","/expenses",at,payload)
            eid=expense["expense_id"]
            await req("GET",f"/expenses/{eid}",ct,expected=404)
            await req("POST",f"/expenses/{eid}/comments",ct,{"text":"not allowed"},expected=404)
            await req("POST",f"/expenses/{eid}/comments",bt,{"text":"Thanks"})
            debts=(await req("GET",f"/groups/{gid}/balances",at))["simplified_debts"]
            assert len(debts)==1 and debts[0]["from_user"]==bid and debts[0]["amount"]==30 and debts[0]["currency"]=="INR"
            reminder=await req("POST","/send-reminder",at,{"group_id":gid})
            assert reminder["reminders_sent"]==1
            assert (await req("POST","/send-reminder",at,{"group_id":gid}))["reminders_sent"]==0
            notice=next(n for n in await req("GET","/notifications",bt) if n["title"]=="Payment reminder")
            await req("POST",f"/notifications/{notice['notification_id']}/read",ct,{},expected=404)
            await req("POST",f"/notifications/{notice['notification_id']}/read",bt,{})
            await req("POST","/expenses",at,{**payload,"description":"Taxi","amount":20,"currency":"USD","payments":[]})
            debts=(await req("GET",f"/groups/{gid}/balances",bt))["simplified_debts"]
            assert {x["currency"]:x["amount"] for x in debts}=={"INR":30,"USD":10}
            await req("POST","/settlements",bt,{"group_id":gid,"from_user":bid,"to_user":aid,"amount":10,"currency":"USD"})
            await req("PUT",f"/expenses/{eid}",at,{"description":"Dinner edited","revision":0})
            await req("PUT",f"/expenses/{eid}",at,{"description":"stale","revision":0},expected=409)
            await req("DELETE",f"/expenses/{eid}",at)
            assert not (await req("GET",f"/groups/{gid}/balances",at))["simplified_debts"]
            assert len(await req("GET",f"/groups/{gid}/deleted-expenses",bt))==1
            await req("POST",f"/expenses/{eid}/restore",ct,{},expected=404)
            await req("POST",f"/expenses/{eid}/restore",bt,{})
            assert len(await req("GET",f"/expenses/{eid}/history",at))==3
            assert (await req("GET",f"/groups/{gid}/balances",at))["simplified_debts"][0]["amount"]==30
            assert {x["currency"] for x in (await req("GET",f"/groups/{gid}/export",at))["by_currency"]}=={"USD","INR"}
            assert (await req("GET","/analytics/spending?currency=INR",at))["total_spent"]==50

            old = await req("POST","/expenses",at,{**payload,"expense_date":"2020-01-01"})
            assert (await req("GET","/analytics/spending?currency=INR",at))["total_spent"] == 50
            await req("DELETE",f"/expenses/{old['expense_id']}",at)
            request=await req("POST","/friends/requests",ct,{"identifier":b["email"]})
            rid=request["request_id"]
            await req("POST",f"/friends/requests/{rid}/respond",at,{"action":"accept"},expected=404)
            friendship=await req("POST",f"/friends/requests/{rid}/respond",bt,{"action":"accept"})
            private=friendship["group_id"]
            assert (await req("GET",f"/groups/{private}",ct))["kind"]=="friend"
            await req("POST",f"/groups/{private}/invite-link",ct,{},expected=400)
            await req("GET",f"/groups/{private}",at,expected=404)
            await req("POST","/expenses",ct,{"group_id":private,"description":"Coffee","amount":40,"currency":"INR","paid_by":cid})
            assert any(f.get("private_group_id")==private for f in await req("GET","/friends",bt))

            rec=await req("POST","/recurring-expenses",at,{"group_id":gid,"description":"Rent","amount":100,"currency":"INR","paid_by":aid,"frequency":"monthly"})
            saved=await server.db.recurring_expenses.find_one({"recurring_id":rec["recurring_id"]},{"_id":0})
            await asyncio.gather(server.materialize_recurring(saved,datetime.now(timezone.utc)),server.materialize_recurring(saved,datetime.now(timezone.utc)))
            assert await server.db.expenses.count_documents({"recurring_id":rec["recurring_id"]})==1
            await req("POST",f"/recurring-expenses/{rec['recurring_id']}/trigger",at,{},expected=409)
            assert (await req("GET","/recurring-expenses?group_id="+gid,at))[0]["next_due"]!=rec["next_due"]
            # V2 release expansion: offline replay, itemized receipts, settlement correction, privacy and group controls.
            op=uuid.uuid4().hex
            item_payload={"group_id":gid,"description":"Itemized dinner","amount":90,"currency":"INR","paid_by":aid,
                "split_type":"exact","splits":[{"user_id":aid,"amount":50},{"user_id":bid,"amount":40}],
                "receipt_items":[{"name":"Food A","amount":55,"participants":[aid]},{"name":"Food B","amount":45,"participants":[bid]},{"name":"Discount","amount":-10,"participants":[aid,bid]}],
                "operation_id":op,"expected_user_id":aid,"expense_date":"2026-01-10"}
            first=await req("POST","/expenses",at,item_payload)
            second=await req("POST","/expenses",at,item_payload)
            assert first["expense_id"]==second["expense_id"]
            await req("POST","/expenses",at,{**item_payload,"description":"Changed replay"},expected=409)
            await req("POST","/expenses",bt,item_payload,expected=403)
            await req("POST","/expenses",at,{**item_payload,"operation_id":uuid.uuid4().hex,"receipt_items":[],"splits":[{"user_id":aid,"amount":1}]},expected=400)
            item_id=first["expense_id"]
            found=await req("GET","/expenses/search/all?currency=INR&start_date=2026-01-10&end_date=2026-01-10",at)
            assert item_id in [e["expense_id"] for e in found]
            import base64
            from PIL import Image
            from io import BytesIO
            buf = BytesIO()
            Image.new("RGB", (2, 2), "white").save(buf, format="PNG")
            image = base64.b64encode(buf.getvalue()).decode()
            await req("PUT",f"/expenses/{item_id}/receipt",at,{"image_base64":"aW52YWxpZA=="},expected=400)
            await req("PUT",f"/expenses/{item_id}/receipt",at,{"image_base64":image})
            attachment = await req("GET",f"/expenses/{item_id}/receipt",bt)
            assert attachment["mime"]=="image/jpeg"
            assert Image.open(BytesIO(base64.b64decode(attachment["image_base64"]))).size == (2, 2)
            await req("GET",f"/expenses/{item_id}/receipt",ct,expected=404)
            await req("DELETE",f"/expenses/{item_id}/receipt",at)
            await req("GET",f"/expenses/{item_id}/receipt",bt,expected=404)
            transfer={"group_id":gid,"from_user":bid,"to_user":aid,"amount":1,"currency":"INR","operation_id":uuid.uuid4().hex}
            payment=await req("POST","/settlements",bt,transfer)
            assert payment==await req("POST","/settlements",bt,transfer)
            await req("POST","/settlements",bt,{**transfer,"amount":2},expected=409)
            pid=payment["settlement_id"]
            before=await req("GET",f"/groups/{gid}/balances",at)
            await req("POST",f"/settlements/{pid}/void",ct,{"reason":"wrong amount"},expected=404)
            await req("POST",f"/settlements/{pid}/void",at,{"reason":"wrong amount"})
            after=await req("GET",f"/groups/{gid}/balances",at)
            assert next(d["amount"] for d in after["simplified_debts"] if d["currency"]=="INR")==next(d["amount"] for d in before["simplified_debts"] if d["currency"]=="INR")+1
            await req("POST",f"/settlements/{pid}/void",at,{"reason":"retry"})
            await req("PUT","/account/preferences",bt,{"upi_id":"bob@bank","default_split":"shares","push_enabled":False})
            assert (await req("GET",f"/groups/{gid}/payment-address/{bid}",at))["upi_id"]=="bob@bank"
            await req("GET",f"/groups/{gid}/payment-address/{bid}",ct,expected=404)
            await req("POST","/settlements",bt,transfer,expected=409)
            from openpyxl import load_workbook
            await req("GET", f"/groups/{gid}/export?format=xlsx", ct, expected=404)
            for path in (f"/groups/{gid}/export", "/account/export"):
                response = await client.get("/api"+path+"?format=xlsx", headers={"Authorization":"Bearer "+at})
                assert response.status_code==200 and "no-store" in response.headers["cache-control"]
                book = load_workbook(BytesIO(response.content))
                assert "Dinner edited" in [cell.value for cell in book["Expenses"]["C"]]
                assert pid not in [cell.value for cell in book["Payments"]["G"]]
            assert (await req("GET","/account/export",at))["profile"]["user_id"]==aid
            await req("PUT",f"/groups/{gid}/settings",bt,{"name":"Not allowed"},expected=403)
            await req("PUT",f"/groups/{gid}/settings",at,{"name":"Renamed","type":"trip","archived":True})
            await req("POST","/expenses",at,{**payload,"operation_id":uuid.uuid4().hex},expected=409)
            await req("PUT",f"/groups/{gid}/settings",at,{"archived":False})
            await req("DELETE",f"/groups/{gid}/members/{bid}",at,expected=409)
            await req("POST","/account/delete",at,{"confirm":"DELETE"},expected=409)
            d=await req("POST","/auth/signup",data={"email":"deletion@example.test","name":"Deletion","password":"A-test-password123!"})
            await req("POST","/account/delete",d["token"],{"confirm":"DELETE"})
            await req("GET","/auth/me",d["token"],expected=401)
            assert (await server.db.users.find_one({"user_id":d["user_id"]}))["email"]==""
            assert len(await req("GET","/currencies"))>100
            quote_id=uuid.uuid4().hex
            await server.db.fx_quotes.insert_one({"quote_id":quote_id,"user_id":aid,"from":"USD","to":"INR","amount":10,"converted_amount":800,"date":"2026-01-10","rate":"80","expires_at":datetime.now(timezone.utc)+timedelta(days=1)})
            fx_payload={"group_id":gid,"description":"Historical conversion","amount":800,"currency":"INR","paid_by":aid,"expense_date":"2026-01-10","fx_quote_id":quote_id}
            await req("POST","/expenses",bt,fx_payload,expected=400)
            await req("POST","/expenses",at,{**fx_payload,"amount":801},expected=400)
            fx=await req("POST","/expenses",at,fx_payload)
            assert fx["fx_conversion"]["amount"]==10 and fx["fx_conversion"]["rate"]=="80"
            await req("PUT",f"/expenses/{fx['expense_id']}",at,{"amount":900},expected=400)
            trip = (await req("POST", "/groups", at, {"name": "Weekend"}))["group_id"]
            path = "/groups/" + trip
            guest = (await req("POST", path + "/guests", at, {"name": "Sam"}))["user_id"]
            await req("POST", path + "/guests", at, {"name": " sam "}, expected=409)
            cake = await req("POST", "/expenses", at, {
                "group_id": trip, "description": "Cake", "amount": 175, "currency": "INR",
                "paid_by": aid, "splits": [{"user_id": aid}, {"user_id": guest}]})
            assert (await req("POST", "/send-reminder", at, {"group_id": trip}))["reminders_sent"] == 0
            assert not await server.db.notifications.find_one({"user_id": guest})
            link = path + "/invite-link?guest_id=" + guest
            code = (await req("POST", link, at, {}))["invite_code"]
            public = (await req("POST", path + "/invite-link", at, {}))["invite_code"]
            await req("POST", "/groups/join/" + public, ct, {"guest_id": guest})
            await req("POST", link, ct, {}, expected=403)
            assert "members" not in await req("GET", "/groups/invite/" + code)
            assert (await req("GET", "/groups/invite/" + code, bt))["guest_name"] == "Sam"
            await req("POST", "/groups/join/" + code, bt, {})
            await req("POST", "/groups/join/" + code, bt, {})
            await req("GET", "/groups/invite/" + code, bt, expected=404)
            details = await req("GET", "/expenses/" + cake["expense_id"], bt)
            assert {r["user_id"] for r in details["splits"]} == {aid, bid}
            assert len((await req("GET", path, bt))["members"]) == 3
            debt = (await req("GET", path + "/balances", bt))["simplified_debts"][0]
            assert debt["from_user"] == bid and debt["amount"] == 87.5
            await req("DELETE", path + "/members/" + bid, at, expected=409)
            from audit_database import audit
            assert (await audit(server.db))["status"]=="passed"
            from migrate_v2 import migrate
            dry=await migrate(server.db)
            assert dry["status"]=="dry_run"
            applied=await migrate(server.db,True)
            assert applied["status"]=="applied" and applied["post_audit"]["status"]=="passed"
            assert (await migrate(server.db))["changes"]["expenses"]==0
    finally:
        await connection.drop_database(database_name)
        connection.close()
