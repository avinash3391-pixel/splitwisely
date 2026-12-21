# Splitwisely V2 validation

21 December 2026 · Base commit `6790a89` · Expo SDK 54

## What changed

Groups is the starting screen. The previous Home dashboard is under Groups → Overview. The other tabs are Friends, Activity and Account. Friends defaults to open balances and offers search, direction filters, a settled list and a shortcut to add an expense. It keeps currencies separate. The settled list includes all settled friends regardless of age.

An active group’s owner can select **Add by name**, record expenses for a guest, and send **Private invite** to that person. Anyone holding the link who signs in with an eligible account can claim the guest, so send it privately. There is no independent identity check. Revoke a link in Group settings if it goes to the wrong person. An ordinary group invite adds a member and cannot claim another person’s history. Someone who already joined as a new member cannot merge accounts through this flow.

A claim replaces one guest membership atomically and keeps its old ID as an alias on the member. Balances and expenses use the linked account while original records retain their audit trail. Claimed members cannot be removed through the unused-member action. Guest reminders become available after joining. The expense screen separates the payer’s contribution, personal share and net amount for that expense.

## Evidence and scope

| Check | Result |
| --- | --- |
| FastAPI and real MongoDB 7 | 24 V2 tests and 60 earlier API tests passed. Disposable databases were used in batches to keep the signup limit active. |
| Browser journey | Chromium at 360 × 780 and 320 × 680 with reduced motion, light and dark themes. Two new accounts shared a ₹175 bill. The invitee inherited ₹87.50 and a comment, recorded a settlement and verified a zero balance. |
| Additional browser actions | Group creation, add guest, copy invite, add and edit expense, delete and restore, friend search and filters, activity, logout, invite continuation through signup, settled friend lookup and password login. |
| Additional API coverage | Unauthorized access, invitation expiry and reuse, ordinary link isolation, duplicate guest name, multi-currency balances, friend requests, item allocation, receipt storage, recurring expenses, settlement reversal, notifications, export and database audit. |
| Static checks | TypeScript and ESLint on app and src. No errors or warnings. |
| Build checks | Web static export and Android and iOS JavaScript bundle exports. These do not install or execute native apps. |

The legacy reminder tests now target the debtor and check in-app creation. A missing expense returns 404 and a duplicate signup returns 409. The browser tests use a local API with signup verification disabled. No real money moved.

## Repeat the checks

Run the V2 suite from backend with a local MongoDB instance and RUN_MONGO_TESTS=true. Use development settings and disable notification and recurring workers. The other three API suites accept SPLITWISELY_TEST_URL pointing to the disposable API. Use separate disposable databases for batches of fewer than 20 signups per IP per 15 minutes.

Run `npx tsc --noEmit`, `npx eslint app src --max-warnings 0` and `npx expo export --platform all` in frontend. Set EXPO_PUBLIC_BACKEND_URL to the local server before exporting. Serve the web export at http://127.0.0.1:8081 with clean URLs, including /join mapped to /join.html. Run `python frontend/scripts/guest_flow.py` from the repository root with Python Playwright and Chromium installed. CHROMIUM_PATH can point to a local browser and AXE_PATH to axe.min.js. The script creates disposable accounts and records. Do not point it at production.

## Release checks still open

- Test on installed Android and iOS builds, including hardware back, the share sheet, app links, keyboard, font scaling, screen readers, camera, contacts, offline restart and reconciliation.
- Verify Google OAuth, SMTP, SMS, push, receipt recognition, live currency quotes and UPI handoff with configured providers. Recording a settlement does not verify a bank transaction.
- Run the production migration and backup/restore rehearsal separately. No production database, signing credentials or provider accounts were used.

## Accessibility review

Automated axe-core checks reported no remaining violations under the WCAG 2.0 and 2.1 A and AA rule tags on the 27 sampled screen states after fixes. The journey covered 12 states. The 15 extra direct page checks at 375 × 812 covered signup, password reset, phone login, overview, search, account and group settings, transaction history, pending expenses, currency conversion, recurring expenses, receipt scanning, analytics, notifications and standalone Friends. Those additional checks loaded pages and scanned their rendered controls. They did not exercise every interaction or provider. Manual checks included dark-theme contrast and wrapping. Automated scans do not establish WCAG conformance.

Corrections included page titles, switch and input labels, checkbox state, avatar contrast, currency field text and the light background left behind when opening a dark page directly. Browser confirmations now execute their action callbacks. A separate route for Overview removes the navigation conflict with the login page.
