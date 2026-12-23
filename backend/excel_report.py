"""Generate authenticated, macro-free Excel downloads from a single ledger snapshot."""
import asyncio
from collections import Counter, defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from io import BytesIO

import xlsxwriter
from babel.numbers import get_currency_precision
from fastapi import HTTPException, Response

MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def cents(value):
    return int((Decimal(str(value)) * 100).quantize(Decimal(1)))


def workbook(groups, expenses, payments):
    stream = BytesIO()
    book = xlsxwriter.Workbook(stream, {"strings_to_formulas": False, "strings_to_urls": False,
                                       "constant_memory": True})
    title = book.add_format({"bold": True, "font_size": 15, "font_color": "white", "bg_color": "#125745", "valign": "vcenter"})
    head = book.add_format({"bold": True, "font_color": "#125745", "bg_color": "#DDF3EC", "valign": "vcenter"})
    note = book.add_format({"font_color": "#52655F", "italic": True})
    day = book.add_format({"num_format": "dd mmm yyyy"})
    money = {n: book.add_format({"num_format": fmt}) for n, fmt in [
        (0, '#,##0;[Red](#,##0);0'), (2, '#,##0.00;[Red](#,##0.00);0.00')]}
    tabs = {}

    def sheet(name, description, columns):
        ws = book.add_worksheet(name)
        ws.hide_gridlines(2)
        ws.set_tab_color("#198368")
        ws.set_row(0, 30)
        ws.merge_range(0, 0, 0, len(columns)-1, "Splitwisely   /   " + name, title)
        ws.merge_range(1, 0, 1, len(columns)-1, description, note)
        ws.set_row(2, 24)
        for col, (label, width) in enumerate(columns):
            ws.set_column(col, col, width)
            ws.write_string(2, col, label, head)
        ws.freeze_panes(3, 1)
        tabs[ws] = [3, len(columns)]
        return ws

    def append(ws, values, code, amounts):
        row = tabs[ws][0]
        if row >= 1048576:
            raise HTTPException(413, "Too many rows. Export individual groups instead.")
        for col, value in enumerate(values):
            if col in amounts:
                ws.write_number(row, col, value / 100, money[get_currency_precision(code)])
            elif isinstance(value, datetime):
                ws.write_datetime(row, col, value, day)
            elif isinstance(value, int):
                ws.write_number(row, col, value)
            else:
                ws.write_string(row, col, str(value or ""))
        tabs[ws][0] += 1

    def date_of(row):
        return datetime.fromisoformat(str(row.get("expense_date") or row["created_at"])[:10])

    counts = Counter(g["name"] for g in groups)
    labels, people = {}, {}
    for g in groups:
        gid = g["group_id"]
        labels[gid] = g["name"] + (" · " + gid if counts[g["name"]] > 1 else "")
        duplicates = Counter(m["name"] for m in g["members"])
        for m in g["members"]:
            uid = m["user_id"]
            people[gid, uid] = m["name"] + (" · " + uid if duplicates[m["name"]] > 1 else "")
    single = len(groups) == 1
    members = [uid for _, uid in people] if single else []
    if len(members) > 16370:
        raise HTTPException(413, "Too many members for one Excel worksheet")
    group_col = ("Group", 28)
    currency = ("Currency", 13)
    date = ("Date", 17)
    desc = ("Description", 34)
    summary = sheet("Summary", "Active expenses by currency. Payments are listed separately. Generated " +
                    datetime.now(timezone.utc).strftime("%d %b %Y %H:%M UTC"),
                    [group_col, currency, ("Expenses", 14), ("Total cost", 18), ("Payments", 14), ("Total paid back", 19)])
    ledger = sheet("Expenses", "Member columns show paid minus share. Positive means lent. Negative means borrowed." if single
                   else "See Splits for each participant’s contribution and share.",
                   [date, group_col, desc, ("Category", 21), ("Cost", 18), currency, ("Paid by", 30)] +
                   [(name, 20) for name in people.values() if single] + [("Notes", 36), ("Expense ID", 27)])
    splits = sheet("Splits", "Each payer and participant appears once per expense.",
                   [date, group_col, desc, currency, ("Member", 25), ("Paid", 16), ("Share", 16), ("Net", 16), ("Expense ID", 27)])
    balances = sheet("Balances", "Positive balances are owed to the member. Negative balances are payable by the member.",
                     [group_col, currency, ("Member", 25), ("Paid", 16), ("Share", 16), ("Sent", 16), ("Received", 16), ("Balance", 17)])
    settled = sheet("Payments", "Only active settlements are shown. Reversed payments are excluded.",
                    [date, group_col, ("From", 25), ("To", 25), currency, ("Amount", 18), ("Payment ID", 26)])
    totals = defaultdict(lambda: [0, 0, 0, 0])
    net = defaultdict(lambda: [0, 0, 0, 0])
    try:
        for e in sorted(expenses, key=date_of):
            gid, code = e["group_id"], e.get("currency", "USD")
            paid, shares = Counter(), Counter()
            for part in e.get("payments") or [{"user_id": e["paid_by"], "amount": e["amount"]}]:
                paid[part["user_id"]] += cents(part["amount"])
            for part in e["splits"]:
                shares[part["user_id"]] += cents(part["amount"])
            cost = cents(e["amount"])
            if sum(paid.values()) != cost or sum(shares.values()) != cost:
                raise HTTPException(409, "An expense needs reconciliation before exporting")
            totals[gid, code][0] += 1
            totals[gid, code][1] += cost
            prefix = [date_of(e), labels[gid], e["description"]]
            names = ", ".join(people[gid, uid] for uid in paid)
            append(ledger, prefix + [e.get("category", "Others"), cost, code, names] +
                   [paid[uid]-shares[uid] for uid in members] + [e.get("notes"), e["expense_id"]],
                   code, {4, *range(7, 7+len(members))})
            for uid in dict.fromkeys([*paid, *shares]):
                net[gid, code, uid][0] += paid[uid]
                net[gid, code, uid][1] += shares[uid]
                append(splits, prefix + [code, people[gid, uid], paid[uid], shares[uid],
                                         paid[uid]-shares[uid], e["expense_id"]], code, {5, 6, 7})
        for p in sorted(payments, key=date_of):
            if "voided_at" in p:
                continue
            gid, code = p["group_id"], p.get("currency", "USD")
            amount = cents(p["amount"])
            totals[gid, code][2] += 1
            totals[gid, code][3] += amount
            net[gid, code, p["from_user"]][2] += amount
            net[gid, code, p["to_user"]][3] += amount
            append(settled, [date_of(p), labels[gid], people[gid, p["from_user"]], people[gid, p["to_user"]],
                             code, amount, p["settlement_id"]], code, {5})
        for (gid, code), values in sorted(totals.items()):
            append(summary, [labels[gid], code, *values], code, {3, 5})
        for (gid, code, uid), (paid, share, sent, received) in sorted(net.items()):
            append(balances, [labels[gid], code, people[gid, uid], paid, share, sent, received,
                              paid-share+sent-received], code, {3, 4, 5, 6, 7})
        for ws, (n, width) in tabs.items():
            ws.autofilter(2, 0, max(3, n-1), width-1)
    finally:
        book.close()
    return stream.getvalue()


async def download(groups, expenses, payments):
    data = await asyncio.to_thread(workbook, groups, expenses, payments)
    return Response(data, media_type=MIME, headers={
        "Content-Disposition": 'attachment; filename="splitwisely.xlsx"',
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})
