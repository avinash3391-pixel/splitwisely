"""Idempotent metadata migration. Run with the API stopped and a tested backup.
Dry-run by default. No financial amounts, identities, or historical splits are rewritten.
"""
import argparse, asyncio, json
from datetime import datetime,timezone
import server as s
from audit_database import audit

async def migrate(db,apply=False):
    report=await audit(db)
    blockers=[i for i in report["issues"] if i["issue"]!="legacy_invite_without_expiry"]
    if blockers:
        return {"status":"blocked","audit":report}
    changes={"expenses":0,"legacy_invites_revoked":0}
    async for row in db.expenses.find({"$or":[{"expense_date":{"$exists":False}},{"payments":{"$exists":False}},{"revision":{"$exists":False}}]},{"_id":0,"history":0}):
        update={}
        if "expense_date" not in row: update["expense_date"]=s.parse_due(row["created_at"]).date().isoformat()
        if "payments" not in row: update["payments"]=[{"user_id":row["paid_by"],"amount":row["amount"]}]
        if "revision" not in row: update["revision"]=0
        if update:
            changes["expenses"]+=1
            if apply: await db.expenses.update_one({"expense_id":row["expense_id"],**{k:{"$exists":False} for k in update}},{"$set":update})
    query={"active":True,"expires_at":{"$exists":False}}
    changes["legacy_invites_revoked"]=await db.group_invites.count_documents(query)
    if apply: await db.group_invites.update_many(query,{"$set":{"active":False,"migration_revoked_at":datetime.now(timezone.utc)}})
    return {"status":"applied" if apply else "dry_run","changes":changes,"post_audit":await audit(db) if apply else report}

async def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--apply-safe",action="store_true",help="Write only safe metadata after backup and stopping API")
    args=parser.parse_args()
    try:
        report=await migrate(s.db,args.apply_safe)
        print(json.dumps(report,indent=2))
        return 1 if report["status"]=="blocked" or report.get("post_audit",{}).get("status")=="review_required" and args.apply_safe else 0
    finally:s.client.close()
if __name__=="__main__":raise SystemExit(asyncio.run(main()))
