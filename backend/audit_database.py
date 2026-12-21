"""Read-only preflight for legacy data. Does not silently repair financial history.
Usage: python audit_database.py (after taking a backup and configuring backend/.env).
Exit 1 for inconsistencies; no personal data or credentials are printed.
"""
import asyncio
import json
from collections import Counter
from decimal import Decimal
import server as s

async def audit(db):
    issues=[]
    def flag(kind,identifier):
        issues.append({"issue":kind,"record":identifier})
    for field in ("email","phone_number","google_sub"):
        async for row in db.users.aggregate([{"$match":{field:{"$type":"string","$ne":""}}},{"$group":{"_id":"$"+field,"count":{"$sum":1}}},{"$match":{"count":{"$gt":1}}}]):
            flag("duplicate_"+field,"redacted")
    groups={g["group_id"]:g async for g in db.groups.find({},{"_id":0})}
    users={u["user_id"] async for u in db.users.find({},{"user_id":1})}
    for gid,g in groups.items():
        ids=[m["user_id"] for m in g.get("members",[])]
        if len(ids)!=len(set(ids)): flag("duplicate_member",gid)
        if g.get("created_by") not in ids: flag("missing_owner",gid)
        if any(m["user_id"] not in users and not (m.get("guest") and m["user_id"].startswith("guest_")) for m in g["members"]): flag("unknown_group_member",gid)
    async for e in db.expenses.find({},{"history":0}):
        eid=e["expense_id"]
        g=groups.get(e["group_id"])
        if not g: flag("orphan_expense",eid); continue
        s.resolve_participants(e, s.guest_aliases(g))
        ids={m["user_id"] for m in g["members"]}
        try:
            amount=s.amount_units(e["amount"],e.get("currency","USD"))
            splits=e["splits"]
            if not splits or len({p["user_id"] for p in splits})!=len(splits) or any(p["user_id"] not in ids for p in splits): raise ValueError()
            if sum(s.amount_units(p["amount"],e.get("currency","USD"),False) for p in splits)!=amount: flag("split_total_mismatch",eid)
            s.validated_payments(e["amount"],e.get("currency","USD"),e["paid_by"],e.get("payments",[]),ids)
        except Exception: flag("invalid_expense",eid)
        if not e.get("currency"): flag("missing_currency",eid)
    async for p in db.settlements.find({}):
        pid=p["settlement_id"]
        g=groups.get(p["group_id"])
        if not g: flag("orphan_payment",pid); continue
        try:
            ids={m["user_id"] for m in g["members"]}
            s.resolve_participants(p, s.guest_aliases(g))
            if p["from_user"]==p["to_user"] or not {p["from_user"],p["to_user"]}.issubset(ids): raise ValueError()
            s.amount_units(p["amount"],p["currency"])
        except Exception: flag("invalid_payment",pid)
    async for i in db.group_invites.find({"active":True}):
        if not i.get("expires_at"): flag("legacy_invite_without_expiry",i["invite_code"])
    async for r in db.recurring_expenses.find({"active":True}):
        try: s.parse_due(r["next_due"])
        except Exception: flag("invalid_schedule",r["recurring_id"])
    return {"status":"review_required" if issues else "passed","issue_counts":dict(Counter(x["issue"] for x in issues)),"issues":issues}

async def main():
    try:
        report=await audit(s.db)
        print(json.dumps(report,indent=2))
        return 1 if report["issues"] else 0
    finally: s.client.close()

if __name__=="__main__":
    raise SystemExit(asyncio.run(main()))
