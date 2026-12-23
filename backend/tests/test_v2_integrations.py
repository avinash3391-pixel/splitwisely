"""Test external integration boundaries without billing, mail delivery or money movement."""
from datetime import datetime, timezone
from io import BytesIO
import json
import os
import re
from types import SimpleNamespace
from unittest.mock import Mock, AsyncMock
import uuid
from urllib.parse import parse_qs, urlparse

import httpx
from motor.motor_asyncio import AsyncIOMotorClient
from openpyxl import load_workbook
import pytest
import excel_report
import apple_oidc
import google_oidc
import server


def test_excel_cells_preserve_text_and_currency_totals():
    group = {"group_id": "g", "name": "=1+1", "members": [
        {"name": "Sam", "user_id": "a"}, {"name": "Sam", "user_id": "b"}]}
    expense = {"group_id": "g", "expense_id": "e", "description": "=1+2", "notes": "https://example.org",
               "expense_date": "2026-10-01", "currency": "INR", "amount": 175,
               "payments": [{"user_id": "a", "amount": 100}, {"user_id": "b", "amount": 75}],
               "splits": [{"user_id": "a", "amount": 87.5}, {"user_id": "b", "amount": 87.5}]}
    payment = {"group_id": "g", "settlement_id": "p", "from_user": "b", "to_user": "a",
               "amount": 12.5, "currency": "INR", "created_at": datetime.now(timezone.utc)}
    book = load_workbook(BytesIO(excel_report.workbook([group], [expense, {
        **expense, "currency": "JPY", "expense_id": "e2", "splits": expense["payments"]}],
        [payment, {**payment, "voided_at": payment["created_at"]}])))
    assert book.sheetnames == ["Summary", "Expenses", "Splits", "Balances", "Payments"]
    sheet = book["Expenses"]
    assert sheet["H3"].value != sheet["I3"].value
    assert sheet["C4"].data_type == "s" and sheet["C4"].value == "=1+2"
    assert sheet["A4"].value == datetime(2026, 10, 1) and sheet["J4"].hyperlink is None
    assert [sheet[c].value for c in ("H4", "I4")] == [12.5, -12.5]
    assert all(row[-1] == 0 for row in book["Balances"].iter_rows(min_row=4, values_only=True))
    assert book["Payments"].max_row == 4 and book["Summary"].max_row == 5


@pytest.mark.asyncio
@pytest.mark.skipif(os.getenv("RUN_MONGO_TESTS") != "true", reason="Requires disposable MongoDB")
async def test_provider_flows(monkeypatch):
    connection = AsyncIOMotorClient(os.environ["MONGO_URL"], tz_aware=True)
    name = "splitwisely_ci_" + uuid.uuid4().hex
    monkeypatch.setattr(server, "db", connection[name])
    monkeypatch.setenv("RUN_RECURRING_WORKER", "false")
    monkeypatch.setenv("RUN_NOTIFICATION_WORKER", "false")
    mailbox = []
    monkeypatch.setattr(server, "SMTP_ENABLED", True)
    monkeypatch.setattr(server, "send_email_message", lambda address, subject, text: mailbox.append(re.search(r"\d{6}", text)[0]))
    try:
        await server.startup()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="http://test/api/") as client:
            async def post(path, data, status=200, token=None):
                client.cookies.clear()
                r = await client.post(path, json=data, headers={"Authorization": "Bearer "+token} if token else {})
                assert r.status_code == status, (path, r.text)
                return r.json()

            credentials = {"email": "alex@example.test", "password": "test-valid-password1!"}
            start = await post("auth/signup", {**credentials, "name": "Alex"})
            verified = await post("auth/signup/verify", {"challenge_id": start["challenge_id"], "code": mailbox.pop()})
            reset = await post("auth/password-reset/request", {"email": credentials["email"]})
            new = {**reset, "password": "updated-password123", "code": mailbox.pop()}
            await post("auth/password-reset/confirm", new)
            await post("auth/password-reset/confirm", new, 400)
            assert (await client.get("auth/me", headers={"Authorization":"Bearer "+verified["token"]})).status_code == 401
            await post("auth/login", credentials, 401)
            token = (await post("auth/login", {**credentials, "password":new["password"]}))["token"]

            phone = {"phone_number": "+12025550126"}
            login = {**phone, "code":"123456"}
            monkeypatch.setattr(server, "USE_MOCK_OTP", True)
            await post("auth/phone/send-otp", phone)
            await post("auth/phone/login", {**login, "code":"000000"}, 400)
            await post("auth/phone/link", login, token=token)
            await post("auth/phone/login", login, 400)
            monkeypatch.setattr(server, "USE_MOCK_OTP", False)
            gateway = Mock()
            service = gateway.verify.v2.services.return_value
            service.verification_checks.create.return_value.status = "approved"
            monkeypatch.setattr(server, "twilio_client", gateway)
            await post("auth/phone/send-otp", phone)
            assert (await post("auth/phone/login", login))["user_id"] == verified["user_id"]
            service.verifications.create.assert_called_once_with(to=phone["phone_number"], channel="sms")
            await post("auth/phone/send-otp", phone)
            await post("auth/phone/send-otp", phone, 429)

            monkeypatch.setenv("GOOGLE_CLIENT_ID", "client")
            monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "secret")
            monkeypatch.setenv("GOOGLE_REDIRECT_URI", "https://test.example.org/api/auth/google/callback")
            flow = await post("auth/google/start", {})
            query = parse_qs(urlparse(flow["url"]).query)
            claims = {"email": "integration@gmail.com", "email_verified": True, "sub": "subject", "nonce": query["nonce"][0]}
            monkeypatch.setattr(google_oidc.id_token, "verify_oauth2_token", lambda *args: claims)
            with monkeypatch.context() as patch:
                patch.setattr(httpx, "AsyncClient", lambda **kw: SimpleClient({"id_token":"test"}))
                callback = await client.get("auth/google/callback", params={"state":query["state"][0], "code":"test"})
                assert callback.status_code == 200
            assert (await post("auth/google/finish", flow))["status"] == "ready"
            await post("auth/google/finish", flow, 400)

            monkeypatch.setattr(apple_oidc, "configured", lambda: True)
            monkeypatch.setattr(apple_oidc, "credentials", lambda: {"client_id": "test"})
            async def apple(action, token=None, mismatch=False):
                challenge = await post("auth/apple/start", {})
                claims = {"email": "test@apple.example.org", "email_verified": "true", "sub":"apple-subject",
                          "nonce": "wrong" if mismatch else challenge["nonce"]}
                with monkeypatch.context() as patch:
                    patch.setattr(apple_oidc, "verify_identity", lambda *args: claims)
                    patch.setattr(httpx, "AsyncClient", lambda **kw: SimpleClient({"id_token":"test","refresh_token":"refresh"}))
                    payload = {**challenge, "authorization_code":"test", "confirm":"DELETE"}
                    result = await post(action, payload, 401 if mismatch else 200, token)
                    await post("auth/apple/finish", payload, 400)
                    return result
            await apple("auth/apple/finish", mismatch=True)
            ios_user = await apple("auth/apple/finish")
            assert (await apple("auth/apple/finish"))["user_id"] == ios_user["user_id"]
            assert (await apple("account/delete", ios_user["token"]))["status"] == "deleted"
            assert not await server.db.users.find_one({"apple_sub":"apple-subject"})

            monkeypatch.setattr(server, "OPENAI_API_KEY", "mock")
            scan = AsyncMock(return_value=json.dumps({"store": "Cafe", "items":[{"name":"Cake","price":"175"}],
                                                     "total":175, "currency":"INR", "other":"ignored"}))
            monkeypatch.setattr(server, "openai_completion", scan)
            from PIL import Image
            import base64
            buf = BytesIO()
            Image.new("RGB", (2,2)).save(buf, format="PNG")
            photo = {"image_base64":base64.b64encode(buf.getvalue()).decode()}
            await post("ai/scan-receipt", {"image_base64":"bad"}, 400, token)
            scan.assert_not_called()
            draft = await post("ai/scan-receipt", photo, token=token)
            assert draft["items"][0]["price"] == 175 and "other" not in draft and draft["requires_review"]
            scan.return_value = '{"currency":"INR","total":12,"items":[{"name":{}}]}'
            await post("ai/scan-receipt", photo, 422, token)
            assert await server.db.expenses.count_documents({}) == 0

            monkeypatch.setattr(server, "exchange_rates_cache", {"last_updated": None, "rates":{}, "base":"USD"})
            rows = [{"base": "USD", "quote": "INR", "rate": 90, "date": datetime.now(timezone.utc).date().isoformat()}]
            with monkeypatch.context() as patch:
                patch.setattr(httpx, "AsyncClient", lambda **kw: SimpleClient(rows))
                pair = {"from":"USD", "to":"INR", "amount":2, "date":"2025-01-01"}
                current = await post("currency/convert", pair, token=token)
                assert current["converted_amount"] == 180 and current["quote_id"]
                await post("currency/historical-quote", pair, 503, token)
                rows[0]["date"] = pair["date"]
                assert (await post("currency/historical-quote", pair, token=token))["quote_id"]
    finally:
        await connection.drop_database(name)
        connection.close()


class SimpleClient:
    def __init__(self, data):
        self.data = data

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        pass

    async def get(self, *args, **kwargs):
        return SimpleNamespace(raise_for_status=lambda: None, json=lambda: self.data)

    post = get
