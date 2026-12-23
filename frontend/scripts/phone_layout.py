"""Check the phone form on a static web export. No SMS or API account required."""
import os
from playwright.sync_api import sync_playwright, expect


def fits(locator, width):
    expect(locator).to_be_visible()
    box = locator.bounding_box()
    assert box and box['width'] >= 32 and box['x'] >= 0 and box['x'] + box['width'] <= width - 16, box


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
    page = browser.new_page(viewport={"width": 320, "height": 640}, reduced_motion="reduce")
    page.route("**/api/auth/phone/send-otp", lambda route: route.fulfill(json={"status":"pending"}))
    page.goto("http://127.0.0.1:8081/phone-login")
    phone = page.get_by_placeholder("Phone number")
    fits(phone, 320)
    phone.fill("9000000000")
    page.get_by_text("Send OTP", exact=True).click()
    for width in (320, 360, 412):
        page.set_viewport_size({"width":width, "height":700})
        page.wait_for_timeout(250)
        for digit in range(1,7):
            fits(page.get_by_label("Verification digit "+str(digit)), width)
        if os.getenv("SCREENSHOT_DIR"):
            page.screenshot(path=os.path.join(os.environ["SCREENSHOT_DIR"], f"otp-{width}.png"))
    print("Phone form and all six verification boxes fit at 320, 360 and 412 pixels.")
    browser.close()
