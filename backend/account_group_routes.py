"""Account and ledger operations. Shared records are retained for other participants."""
from datetime import datetime, timezone
import re
from fastapi import HTTPException, Request, Response

def install(s):
    router=s.api_router

    @router.get("/account/export")
    async def account_export(request: Request, format: str = "json"):
        user=await s.get_current_user(request)
        uid=user["user_id"]
        groups=await s.db.groups.find({"members.user_id":uid},{"_id":0}).to_list(None)
        gids=[g["group_id"] for g in groups]
        if format == "xlsx":
            aliases = {g["group_id"]: s.guest_aliases(g) for g in groups}
            async def ledger(collection):
                return [s.resolve_participants(row, aliases[row["group_id"]]) async for row in collection.find(
                    {"group_id": {"$in": gids}, "deleted_at": {"$exists": False}}, {"_id": 0, "history": 0})]
            return await s.excel_report.download(groups, await ledger(s.db.expenses), await ledger(s.db.settlements))
        if format != "json":
            raise HTTPException(400, "Unsupported format")
        # Export shared transactions the user can already access, not private account credentials.
        return {"profile":{k:user.get(k) for k in ("user_id","name","email","phone_number","default_currency","created_at","notification_preferences","upi_id")},
            "groups":groups,"expenses":await s.db.expenses.find({"group_id":{"$in":gids}},{"_id":0}).to_list(None),
            "settlements":await s.db.settlements.find({"group_id":{"$in":gids}},{"_id":0}).to_list(None),
            "notifications":await s.db.notifications.find({"user_id":uid},{"_id":0}).to_list(None)}

    @router.post("/account/delete")
    async def delete_account(request: Request,response: Response):
        user=await s.get_current_user(request)
        body=await request.json()
        if body.get("confirm")!="DELETE":
            raise HTTPException(400,"Type DELETE to confirm")
        uid=user["user_id"]
        # Require recent session authentication, not merely possession of an old session.
        token=request.headers.get("Authorization","").removeprefix("Bearer ") or request.cookies.get("session_token")
        session=await s.db.user_sessions.find_one({"session_token":token,"user_id":uid})
        from datetime import timedelta
        if not session or s.parse_due(session["created_at"]) < datetime.now(timezone.utc)-timedelta(minutes=10):
            raise HTTPException(403,"Sign in again before deleting your account")
        groups=await s.db.groups.find({"members.user_id":uid},{"_id":0}).to_list(None)
        nets=await s.compute_currency_balances([g["group_id"] for g in groups])
        if any(net.get(uid,0)!=0 for currencies in nets.values() for net in currencies.values()):
            raise HTTPException(409,"Settle outstanding balances before deleting your account")
        if any(g.get("created_by")==uid and g.get("kind")!="friend" and len(g["members"])>1 for g in groups):
            raise HTTPException(409,"Transfer ownership of shared groups before deletion")
        if user.get("apple_sub"):
            await s.apple_oidc.exchange(s, body, deleting=user["apple_sub"])
        # Keep the stable ledger identity; remove personal profile and credential data.
        now=datetime.now(timezone.utc)
        await s.db.groups.update_many({"members.user_id":uid},{"$set":{"members.$[m].name":"Deleted member","members.$[m].email":"","members.$[m].phone_number":"","members.$[m].inactive":True}},array_filters=[{"m.user_id":uid}])
        await s.db.activities.update_many({"created_by":uid},{"$set":{"created_by_name":"Deleted member","description":"Activity by deleted member"}})
        await s.db.expense_comments.delete_many({"user_id":uid})
        await s.db.recurring_expenses.update_many({"$or":[{"created_by":uid},{"paid_by":uid},{"splits.user_id":uid}]},{"$set":{"active":False}})
        await s.db.group_invites.update_many({"created_by":uid},{"$set":{"active":False}})
        await s.db.friendships.delete_many({"$or":[{"sender":uid},{"recipient":uid}]})
        await s.db.notifications.delete_many({"user_id":uid})
        await s.db.push_devices.delete_many({"user_id":uid})
        await s.db.email_challenges.delete_many({"email":user.get("email","")})
        if user.get("phone_number"):
            await s.db.phone_otps.delete_many({"phone_number":user["phone_number"]})
        await s.db.google_flows.delete_many({"user_id":uid})
        await s.db.fx_quotes.delete_many({"user_id":uid})
        await s.db.receipts.delete_many({"uploaded_by":uid})
        await s.db.expenses.update_many({"history.user_id":uid},{"$set":{"history.$[h].user_name":"Deleted member"}},array_filters=[{"h.user_id":uid}])
        await s.db.users.update_one({"user_id":uid},{"$set":{"deleted_at":now,"name":"Deleted member","email":"","phone_number":"","picture":"","password_hash":"","is_placeholder":False},"$unset":{"apple_sub":"","google_sub":"","upi_id":"","notification_preferences":"","email_verified":"","phone_verified":"","default_split":""}})
        await s.db.user_sessions.delete_many({"user_id":uid})
        response.delete_cookie("session_token",path="/")
        return {"status":"deleted","retention":"Shared financial records remain under a deleted-member identifier."}

    @router.put("/account/preferences")
    async def preferences(request: Request):
        user=await s.get_current_user(request)
        body=await request.json()
        update={}
        if "push_enabled" in body:
            if not isinstance(body["push_enabled"],bool):
                raise HTTPException(400,"Invalid preference")
            update["notification_preferences.push_enabled"]=body["push_enabled"]
        if "default_split" in body:
            if body["default_split"] not in {"equal","percentage","shares","exact"}:
                raise HTTPException(400,"Invalid split mode")
            update["default_split"]=body["default_split"]
        if "upi_id" in body:
            upi=str(body["upi_id"]).strip()
            if upi and not re.fullmatch(r"[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,64}",upi):
                raise HTTPException(400,"Invalid UPI address")
            update["upi_id"]=upi
        if update:
            await s.db.users.update_one({"user_id":user["user_id"]},{"$set":update})
        return {"status":"saved"}

    @router.get("/groups/{group_id}/payment-address/{member_id}")
    async def payment_address(group_id:str,member_id:str,request:Request):
        user=await s.get_current_user(request)
        group=await s.require_group(group_id,user)
        if member_id not in {m["user_id"] for m in group["members"]}:
            raise HTTPException(404,"Member not found")
        recipient=await s.db.users.find_one({"user_id":member_id,"deleted_at":{"$exists":False}},{"upi_id":1,"name":1,"_id":0})
        return {"upi_id":(recipient or {}).get("upi_id",""),"name":(recipient or {}).get("name","")}

    @router.put("/groups/{group_id}/settings")
    async def group_settings(group_id:str,request:Request):
        user=await s.get_current_user(request)
        group=await s.require_group(group_id,user,owner=True)
        if group.get("kind")=="friend":
            raise HTTPException(400,"Private ledger settings are not editable")
        body=await request.json()
        update={}
        if "name" in body:
            name=str(body["name"]).strip()
            if not 1<=len(name)<=100: raise HTTPException(400,"Enter a valid group name")
            update["name"]=name
        if "type" in body:
            if body["type"] not in {"trip","home","couple","other"}: raise HTTPException(400,"Invalid group type")
            update["type"]=body["type"]
        if "owner_id" in body:
            if body["owner_id"] not in {m["user_id"] for m in group["members"] if not m.get("inactive")}: raise HTTPException(400,"Invalid owner")
            if not await s.db.users.find_one({"user_id":body["owner_id"],"is_placeholder":{"$ne":True},"deleted_at":{"$exists":False}}): raise HTTPException(400,"Owner must have an active account")
            update["created_by"]=body["owner_id"]
        if "archived" in body:
            if not isinstance(body["archived"],bool): raise HTTPException(400,"Invalid archive status")
            update["archived"]=body["archived"]
        if update:
            result=await s.db.groups.update_one({"group_id":group_id,"created_by":user["user_id"]},{"$set":{**update,"updated_at":datetime.now(timezone.utc)}})
            if not result.matched_count: raise HTTPException(409,"Ownership changed")
        return await s.get_group_response(group_id)

    @router.delete("/groups/{group_id}/members/{member_id}")
    async def remove_member(group_id:str,member_id:str,request:Request):
        user=await s.get_current_user(request)
        group=await s.require_group(group_id,user,owner=member_id!=user["user_id"])
        if group.get("kind")=="friend" or member_id==group["created_by"]:
            raise HTTPException(409,"Transfer ownership first; private ledgers cannot remove participants")
        if member_id not in {m["user_id"] for m in group["members"]}: raise HTTPException(404,"Member not found")
        if member_id in s.guest_aliases(group).values():
            raise HTTPException(409, "Claimed guest memberships must be retained for ledger history")
        # Financial history remains visible to its participants. Refuse removal if referenced.
        if await s.db.expenses.find_one({"group_id":group_id,"$or":[{"paid_by":member_id},{"payments.user_id":member_id},{"splits.user_id":member_id}]}) or await s.db.settlements.find_one({"group_id":group_id,"$or":[{"from_user":member_id},{"to_user":member_id}]}) or await s.db.recurring_expenses.find_one({"group_id":group_id,"$or":[{"paid_by":member_id},{"splits.user_id":member_id}]}):
            raise HTTPException(409,"Member has financial history; archive the group instead")
        await s.db.groups.update_one({"group_id":group_id,"members.user_id":member_id,"created_by":{"$ne":member_id}},{"$pull":{"members":{"user_id":member_id}}})
        return {"status":"removed"}

    @router.get("/groups/{group_id}/invites")
    async def list_invites(group_id:str,request:Request):
        await s.require_group(group_id,await s.get_current_user(request),owner=True)
        return await s.db.group_invites.find({"group_id":group_id},{"_id":0}).sort("created_at",-1).to_list(100)

    @router.delete("/groups/{group_id}/invites/{code}")
    async def revoke_invite(group_id:str,code:str,request:Request):
        await s.require_group(group_id,await s.get_current_user(request),owner=True)
        result=await s.db.group_invites.update_one({"group_id":group_id,"invite_code":code},{"$set":{"active":False}})
        if not result.matched_count: raise HTTPException(404,"Invite not found")
        return {"status":"revoked"}

    @router.post("/settlements/{settlement_id}/void")
    async def void_settlement(settlement_id:str,request:Request):
        user=await s.get_current_user(request)
        row=await s.db.settlements.find_one({"settlement_id":settlement_id},{"_id":0})
        if not row: raise HTTPException(404,"Payment not found")
        group=await s.require_group(row["group_id"],user)
        if group.get("archived"): raise HTTPException(409,"Group is archived")
        s.resolve_participants(row, s.guest_aliases(group))
        if user["user_id"] not in {row["from_user"],row["to_user"]}: raise HTTPException(403,"Only payment participants can void a payment")
        body=await request.json()
        reason=str(body.get("reason","")).strip()
        if not 1<=len(reason)<=500: raise HTTPException(400,"Enter a correction reason")
        result=await s.db.settlements.update_one({"settlement_id":settlement_id,"voided_at":{"$exists":False}},{"$set":{"voided_at":datetime.now(timezone.utc),"voided_by":user["user_id"],"void_reason":reason}})
        if result.modified_count:
            await s.add_activity("settlement_voided",row["group_id"],"A recorded payment was voided: "+reason,user["user_id"],user["name"])
        return {"status":"voided"}
