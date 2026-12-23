"""Run against a disposable local web export and API with email challenges disabled.
Requires Playwright and Chromium. Use clean URL serving for the Expo static export.
"""

import os
import uuid
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright, expect

url = "http://127.0.0.1:8081"
suffix = uuid.uuid4().hex[:12]
pw = uuid.uuid4().hex + "A!"
errors = []
with sync_playwright() as pl:
    b = pl.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
    ctx = b.new_context(
        viewport={"width": 360, "height": 780},
        permissions=["clipboard-read", "clipboard-write"],
        reduced_motion="reduce",
    )
    p = ctx.new_page()
    p.set_default_timeout(15000)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("dialog", lambda d: (print("Dialog", d.message), d.accept()))
    t = p.get_by_test_id

    def click(i):
        t(i).click()

    def txt(v):
        return p.get_by_text(v, exact=True).last

    def shot(n):
        p.wait_for_timeout(420)
        if os.getenv("AXE_PATH") and n != "last":
            if not p.evaluate("Boolean(window.axe)"):
                p.add_script_tag(path=os.environ["AXE_PATH"])
            violations = p.evaluate("""async () => {
              const result = await axe.run(document, {runOnly: {
                type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']
              }});
              return result.violations.map(v=>[v.id,v.nodes.map(n=>n.html.slice(0,140))]);
            }""")
            print("Accessibility", n, violations)
        if os.getenv("SCREENSHOT_DIR"):
            p.screenshot(path=os.path.join(os.environ["SCREENSHOT_DIR"], n + ".png"))
        print(n, p.url.split("?")[0])

    def signup(n):
        click("go-to-signup-btn")
        t("signup-name-input").fill(n)
        t("signup-email-input").fill(n + suffix + "@example.test")
        t("signup-password-input").fill(pw)
        click("signup-submit-button")

    def login(n):
        t("login-email-input").fill(n + suffix + "@example.test")
        t("login-password-input").fill(pw)
        click("login-submit-button")

    try:
        p.goto(url)
        shot("login")
        signup("alex")
        click("overview-btn")
        txt("Groups").click()
        shot("groups")
        click("create-group-btn")
        t("group-name-input").fill("Weekend trip")
        click("save-group-btn")
        txt("Weekend trip").click()
        click("guest-toggle")
        t("guest-name").fill("Sam Weekend Traveler")
        click("guest-add")
        txt("Private invite").click()
        txt("Private link copied. Send only to Sam Weekend Traveler.").wait_for()
        link = p.evaluate("navigator.clipboard.readText()")
        assert "inv_" in link
        shot("guest")
        click("add-expense-from-group")
        t("expense-amount-input").fill("175")
        t("expense-description-input").fill("Vanilla cake")
        click("currency-select-INR")
        shot("form")
        click("submit-expense-btn")
        txt("Vanilla cake").click()
        shot("expense")
        t("comment-input").fill("Shared equally")
        click("send-comment-btn")
        txt("Shared equally").wait_for()
        click("edit-expense-btn")
        expect(t("expense-description-input")).to_have_value("Vanilla cake")
        t("expense-description-input").fill("Birthday cake")
        click("submit-expense-btn")
        txt("Birthday cake").wait_for()
        click("delete-expense-btn")
        txt("Transaction history & restore").click()
        txt("Restore expense").click()
        txt("No deleted expenses.").wait_for()
        p.get_by_label("Back", exact=True).last.click()
        txt("Birthday cake").wait_for()
        click("back-btn")
        txt("Friends").click()
        txt("owes you").wait_for()
        shot("friends")
        txt("You owe").first.click()
        txt("No matching friends").wait_for()
        txt("All").click()
        p.get_by_label("Search friends or groups").fill("weekend")
        txt("owes you").wait_for()
        txt("Activity").click()
        shot("activity")
        txt("Account").click()
        shot("account")
        txt("Privacy, preferences & data export").click()
        with p.expect_download() as all_groups:
            click("account-excel")
        assert "all-groups" in all_groups.value.suggested_filename
        with open(all_groups.value.path(), "rb") as data:
            assert load_workbook(data)["Summary"]["D4"].value == 175
        txt("Privacy & account deletion").click()
        txt("Splitwisely privacy").wait_for()
        shot("privacy")
        txt("Back").click()
        txt("Privacy & preferences").wait_for()
        txt("Back").click()
        click("logout-btn")
        t("login-email-input").wait_for()
        p.emulate_media(color_scheme="dark")
        p.set_viewport_size({"width": 320, "height": 680})
        p.goto(link)
        txt("Sign in to join").click()
        signup("sam")
        txt("Join as Sam Weekend Traveler").wait_for()
        shot("join")
        click("join-confirm")
        txt("Birthday cake").click()
        txt("Shared equally").wait_for()
        txt("You borrowed INR 87.50").wait_for()
        shot("claimed")
        click("back-from-expense")
        click("settle-up-from-group")
        t("settle-amount-input").fill("87.50")
        p.locator('[data-testid^="to-user-"]').last.click()
        click("settle-currency-INR")
        shot("payment")
        click("submit-settlement-btn")
        click("balances-tab")
        txt("All settled up!").wait_for()
        shot("settled")
        with p.expect_download() as file:
            click("export-btn")
        report = file.value
        assert report.suggested_filename.endswith(".xlsx")
        with open(report.path(), "rb") as data:
            book = load_workbook(data)
        assert book["Expenses"]["C4"].value == "Birthday cake"
        assert book["Payments"]["F4"].value == 87.50
        assert book["Balances"]["H4"].value == book["Balances"]["H5"].value == 0
        print("Excel download verified")
        click("back-btn")
        txt("Friends").click()
        txt("View settled friends (1)").click()
        txt("Settled").wait_for()
        txt("Account").click()
        click("logout-btn")
        login("alex")
        click("overview-btn")
        click("quick-analytics-btn")
        txt("YOUR TOTAL SHARE · INR").wait_for()
        txt("₹87.50").wait_for()
        shot("analytics")
        click("period-7")
        txt("₹87.50").wait_for()
        p.goto(url+"/delete-account")
        txt("Delete your Splitwisely account").wait_for()
        shot("deletion")
        assert not errors, errors
        print("PASS")
    finally:
        shot("last")
