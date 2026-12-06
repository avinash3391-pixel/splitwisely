"""Regression tests for the V2 ledger and permission boundaries.
Run from backend: python -m pytest -q tests/test_v2_core.py
No external credentials or database required for this unit suite.
"""
from unittest.mock import AsyncMock
import pytest
from fastapi import HTTPException
import httpx
import server

def test_equal_rounding_and_participant_preservation():
    ids = ["a", "b", "c", "d"]
    parts = server.validated_splits(0.01, "USD", "equal", [], ids)
    assert sum(server.amount_units(p["amount"], "USD", False) for p in parts) == 1
    assert all(p["amount"] >= 0 for p in parts)
    old = [{"user_id": "a"}, {"user_id": "b"}]
    parts = server.validated_splits(10, "INR", "equal", old, ids)
    assert {p["user_id"] for p in parts} == {"a", "b"}

@pytest.mark.parametrize("split_type,splits", [
    ("percentage", [{"user_id": "a", "percentage": 70}]),
    ("shares", [{"user_id": "a", "shares": 0}]),
    ("exact", [{"user_id": "a", "amount": 1}]),
    ("equal", [{"user_id": "outsider"}]),
    ("equal", [{"user_id": "a"}, {"user_id": "a"}]),
])
def test_invalid_splits(split_type, splits):
    with pytest.raises(HTTPException):
        server.validated_splits(10, "USD", split_type, splits, ["a", "b"])

@pytest.mark.parametrize("amount,currency", [(0,"USD"),(-1,"USD"),(1.001,"USD"),(1.5,"JPY"),(float("inf"),"USD"),(1,"BAD")])
def test_invalid_amount(amount, currency):
    with pytest.raises(HTTPException):
        server.amount_units(amount, currency)

def test_percentage_and_shares_conserve_minor_units():
    for split_type, key, weights in [("percentage","percentage",[33,33,34]),("shares","shares",[1,1,1])]:
        parts = server.validated_splits(10.01, "INR", split_type, [{"user_id": uid,key: w} for uid,w in zip(["a","b","c"],weights)], ["a","b","c"])
        assert sum(server.amount_units(p["amount"], "INR", False) for p in parts) == 1001
    parts = server.validated_splits(10, "JPY", "equal", [], ["a","b","c"])
    assert sum(p["amount"] for p in parts) == 10
    assert all(p["amount"].is_integer() for p in parts)

def test_one_cent_debt_not_lost():
    assert server.simplify_debts({"a": -0.01, "b": 0.01}) == [{"from_user":"a","to_user":"b","amount":0.01}]

class Cursor:
    def __init__(self, rows):
        self.rows = rows
    def __aiter__(self):
        async def rows():
            for row in self.rows:
                yield row
        return rows()

class Collection:
    def __init__(self, rows):
        self.rows = rows
    def find(self, *args, **kwargs):
        return Cursor(self.rows)

@pytest.mark.asyncio
async def test_currencies_never_net_against_each_other(monkeypatch):
    from types import SimpleNamespace
    exp = [
        {"group_id":"g","currency":"INR","paid_by":"a","splits":[{"user_id":"b","amount":1000}]},
        {"group_id":"g","currency":"USD","paid_by":"b","splits":[{"user_id":"a","amount":100}]},
    ]
    stl = [{"group_id":"g","currency":"INR","from_user":"b","to_user":"a","amount":200}]
    monkeypatch.setattr(server,"db",SimpleNamespace(expenses=Collection(exp),settlements=Collection(stl)))
    results = await server.compute_currency_balances(["g"])
    assert results == {"g":{"INR":{"a":800,"b":-800},"USD":{"a":-100,"b":100}}}

@pytest.mark.asyncio
async def test_outsider_cannot_read_group(monkeypatch):
    from types import SimpleNamespace
    find = AsyncMock(return_value=None)
    monkeypatch.setattr(server,"db",SimpleNamespace(groups=SimpleNamespace(find_one=find)))
    with pytest.raises(HTTPException) as exc:
        await server.require_group("g", {"user_id":"outside"})
    assert exc.value.status_code == 404
    assert find.call_args.args[0]["members.user_id"] == "outside"

@pytest.mark.asyncio
async def test_only_owner_can_delete_group(monkeypatch):
    from types import SimpleNamespace
    find = AsyncMock(return_value={"created_by":"owner"})
    monkeypatch.setattr(server,"db",SimpleNamespace(groups=SimpleNamespace(find_one=find)))
    with pytest.raises(HTTPException) as exc:
        await server.require_group("g", {"user_id":"member"}, owner=True)
    assert exc.value.status_code == 403

def test_routes_registered():
    routes = {(path, method.upper()) for path, operations in server.app.openapi()["paths"].items() for method in operations}
    for path,method in [("/api/groups/invite/{invite_code}","GET"),("/api/groups/join/{invite_code}","POST"),("/api/currency/convert","POST"),("/api/groups/{group_id}/export","GET")]:
        assert (path,method) in routes

def test_month_end_and_leap_year_recurrence():
    from datetime import datetime, timezone
    first = datetime(2024, 1, 31, tzinfo=timezone.utc)
    second = server.next_occurrence(first, "monthly", 31)
    assert second.day == 29 and second.month == 2
    third = server.next_occurrence(second, "monthly", 31)
    assert third.day == 31 and third.month == 3
    assert server.next_occurrence(second, "yearly", 29, 2).day == 28

def test_friendship_key_order_independent():
    assert server.friendship_key("a", "b") == server.friendship_key("b", "a")
    assert server.friendship_key("a", "c") != server.friendship_key("a", "b")

def test_itemized_signed_discount_reconciliation():
    members=["a","b"]
    lines=[{"name":"Food","amount":100,"participants":members},{"name":"Discount","amount":-10,"participants":members}]
    splits=[{"user_id":"a","amount":45},{"user_id":"b","amount":45}]
    assert server.validate_receipt_items(lines,90,"INR",splits,members)[1]["amount"]==-10
    with pytest.raises(HTTPException):
        server.validate_receipt_items(lines,90,"INR",[{"user_id":"a","amount":90}],members)
    with pytest.raises(HTTPException):
        server.validate_receipt_items([{"name":"Food","amount":90,"participants":[]}],90,"INR",splits,members)

def test_expanded_currency_precision():
    assert len(server.CURRENCIES)>100
    assert server.amount_units(10,"VND")==10
    assert server.amount_units(10.01,"ZAR")==1001
    with pytest.raises(HTTPException):
        server.amount_units(10.01,"VND")

def test_added_api_routes():
    paths=server.app.openapi()["paths"]
    for path in ["/api/auth/google/start","/api/auth/google/finish","/api/account/delete","/api/account/preferences","/api/groups/{group_id}/settings","/api/settlements/{settlement_id}/void","/api/expenses/{expense_id}/receipt","/api/currency/historical-quote"]:
        assert path in paths
