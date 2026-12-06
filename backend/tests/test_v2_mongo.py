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
    connection = AsyncIOMotorClient(os.getenv("MONGO_URL", "mongodb://localhost:27017"), serverSelectionTimeoutMS=10000)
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
    finally:
        await connection.drop_database(database_name)
        connection.close()
