"""Optional local rehearsal using only fresh databases, synthetic users and a synthetic ledger."""
from datetime import datetime, timezone
import os
import shutil
import subprocess
import uuid

from motor.motor_asyncio import AsyncIOMotorClient
import pytest
import server
from audit_database import audit
from migrate_v2 import migrate


@pytest.mark.asyncio
@pytest.mark.skipif(os.getenv("RUN_RESTORE_TEST") != "true", reason="Local MongoDB tools required")
async def test_restore_roundtrip(tmp_path, monkeypatch):
    assert shutil.which("mongodump") and shutil.which("mongorestore")
    connection = AsyncIOMotorClient("mongodb://127.0.0.1:27017", tz_aware=True, serverSelectionTimeoutMS=5000)
    source = "splitwisely_fixture_" + uuid.uuid4().hex
    restored = "splitwisely_restore_" + uuid.uuid4().hex
    monkeypatch.setattr(server, "db", connection[source])
    monkeypatch.setenv("RUN_RECURRING_WORKER", "false")
    monkeypatch.setenv("RUN_NOTIFICATION_WORKER", "false")
    archive = str(tmp_path / "fixture.archive")
    try:
        await server.startup()
        members = [{"user_id": name, "name": name} for name in ("Ada", "Sam")]
        await server.db.users.insert_many([dict(m) for m in members])
        await server.db.groups.insert_one({"group_id":"g", "name":"Weekend trip", "created_by":"Ada", "members":members})
        await server.db.expenses.insert_one({"group_id":"g", "expense_id":"e", "paid_by":"Ada", "description":"Cake",
            "currency":"INR", "amount":175, "created_at":datetime.now(timezone.utc),
            "splits":[{"user_id":m["user_id"],"amount":87.5} for m in members]})
        before = await server.compute_currency_balances(["g"])
        assert before["g"]["INR"]["Ada"] == 87.5
        subprocess.run(["mongodump","--db",source,"--archive="+archive,"--gzip","--quiet"],check=True,timeout=60)
        subprocess.run(["mongorestore","--archive="+archive,"--gzip","--quiet","--stopOnError",
                        "--nsFrom="+source+".*","--nsTo="+restored+".*"],check=True,timeout=60)
        monkeypatch.setattr(server, "db", connection[restored])
        for collection in ("users","groups","expenses"):
            assert await server.db[collection].count_documents({}) == await connection[source][collection].count_documents({})
            assert await server.db[collection].index_information() == await connection[source][collection].index_information()
        assert (await audit(server.db))["status"] == "passed"
        assert (await migrate(server.db, True))["status"] == "applied"
        assert await server.compute_currency_balances(["g"]) == before
        assert (await migrate(server.db))["changes"]["expenses"] == 0
    finally:
        await connection.drop_database(source)
        await connection.drop_database(restored)
        connection.close()
