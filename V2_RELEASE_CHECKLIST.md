# Splitwisely V2 — release candidate development

Do not deploy this branch as a public production release until the acceptance gates below pass. The main branch remains untouched.

## Implemented in the second development batch

- Independent Google OIDC authorization-code flow: PKCE, state, nonce, official token verification, one-time polling handoff; configured HTTPS callback and credentials required. Live provider validation and account-linking security review required.
- Account data export, recent-session deletion confirmation, anonymized retained shared ledger, preferences and UPI address. Account deletion currently requires settled balances and ownership transfer; review store/privacy obligations, retention and concurrent-write behavior before release.
- Read-only database audit and opt-in metadata migration: no silent repair of financial discrepancies.
- Encrypted native offline expense outbox, account-scoped operation IDs, conflict visibility, foreground retries and cached groups/profile. Offline updates to existing expenses and background/closed-app synchronization are not implemented. Device storage recovery and cross-account race tests required.
- Full expense form reuse for edit, participant selection, payer contributions, categories, dates, default split mode and exact item allocation; signed discounts, tax and tips as item lines.
- Group name/type, owner transfer, archive, invite administration and conservative member removal. Members with financial history cannot be removed; archive instead. Group mutation concurrency needs review.
- Settlement void/correction and external UPI intent. No payment processing, automatic confirmation, refunds or bank reconciliation.
- Expanded catalogue (>100 currencies with zero or two decimal places; three-decimal currencies intentionally excluded), historical FX quotes with explicit ledger provenance. Live FX provider required.
- Authenticated receipt attachments with 2 MB limit, attachment upload/view/remove; production image validation, retention and object-storage capacity review required.
- Date/currency/amount search, pagination, CSV and JSON exports; notification delivery preferences.
- Shared motion system, improved contrast/palette, dashboard skeletons, tactile actions, safe-area navigation and reduced-motion support. A complete device-reviewed visual redesign, accessibility audit, animation performance assessment and dark mode are not certified.
- Dockerfile, local Docker Compose, health endpoint, environment examples, app link configuration, EAS preview/store build profiles, Maestro expense/invite flows and Expo Workflows definitions. Existing Android/iOS identifiers deliberately retained pending store ownership confirmation.

## Evidence and outstanding acceptance gates

- GitHub Actions executes unit and MongoDB integration tests and exports the Expo web, Android and iOS JavaScript bundles. Review the latest commit run before merging. These exports are not compiled APK/AAB/IPA artifacts and do not substitute for device E2E.
- Native E2E: provision an isolated HTTPS preview backend, seed disposable test accounts with backend/seed_native_e2e.py, supply its fixture variables to Maestro and configure the Expo project/preview environment. Run both Android and iOS flows. Additional native test flows for offline restart/reconnect, receipt picker, UPI handoff, account deletion, notifications and reduced motion are still required.
- Configure Google OAuth, SMTP, Twilio, Expo push, OpenAI and licensed FX providers; never commit credentials. Verify actual provider behavior and abuse limits. For Apple review, assess Sign in with Apple requirements.
- Host the public web application and API over HTTPS. Publish Android assetlinks.json with the verified release signing certificate and Apple apple-app-site-association with the real team/bundle ID on the invite domain. Verify links on installed and uninstalled devices; deferred installation onboarding is not guaranteed.
- Take a database backup and test restore; stop the API; run python audit_database.py and python migrate_v2.py (dry-run). Resolve any reported inconsistencies before explicitly invoking python migrate_v2.py --apply-safe. The actual existing database has not been audited or migrated.
- Production review: cross-collection transaction and deletion failure recovery, historical personal data retention, receipt scanning validation, dependency locking/security audit, operational monitoring, backup/restore, notification receipts and provider verification. No live deployment or store submission has occurred.
- Use the actual Play Console and Apple Developer accounts, signing credentials, legal policies, privacy disclosures, store metadata and support URL before publishing. Do not submit automatically or use test credentials in production.

## Local Windows quick start

From the repository root:

```powershell
git fetch origin
git switch feature/splitwisely-v2-production-ready
git pull --ff-only origin feature/splitwisely-v2-production-ready
docker compose up --build -d
cd frontend
Copy-Item .env.example .env
npm install
npx expo start --clear
```

Only copy .env.example if .env does not exist. Local Docker Compose exposes the API on localhost:8000 and creates an isolated development DB. For an existing backend environment, use the prior Python setup instead of Docker. Use a LAN-reachable API address for physical phones (and configure server binding/firewall accordingly); Android emulator local API host is 10.0.2.2. Native secure storage and push behavior should be verified in a development build.

## Previous milestone details

# Splitwisely V2 functional milestone

Branch: feature/splitwisely-v2-production-ready

This branch contains functional changes, not a certified production release. Do not merge before the acceptance gates below pass. The existing main branch is retained. Mobile visual/motion redesign is intentionally deferred until feature and security acceptance.

## Implemented in this branch

- [x] Group membership authorization for group, expense, settlement, comment, recurring and export access; owner-only group deletion.
- [x] Equal, percentage, shares and exact splits with deterministic minor-unit rounding and participant validation; multiple payer contributions; selected equal participants.
- [x] Separate per-currency balances, debt simplification, analytics, settlements and export; no fabricated FX rates.
- [x] Expiring, use-limited group invitations; preview and confirmation; manual code entry; preserved invite through login/signup/phone login; shareable app/web URL.
- [x] Independent friend request, accept, decline, cancel and private two-person ledger; Friends tab.
- [x] Automatic recurring-expense scheduler and due-date advancement, deterministic occurrence ID, retry-safe duplicate prevention, fortnightly support.
- [x] Expense history, reversible deletion and restoration, optimistic revision checks, payment history.
- [x] Persistent notification inbox, mark-read controls, reminders with hourly deduplication, queued Expo push gateway submission.
- [x] Portable backend dependencies, rule-based categorization and optional OpenAI categorization/receipt extraction, receipt-to-expense prefill.
- [x] Email signup verification and password recovery via configured SMTP, rate limits, protected placeholder account claiming, explicit development OTP switch.
- [x] Encrypted native session storage and tab-scoped browser session storage.
- [x] Focused unit tests and a multi-user Mongo-backed integration suite; GitHub Actions backend and Expo web export jobs.

## Remaining parity and release gates

- [ ] Direct production Google OAuth integration; legacy Emergent login is disabled by default and prohibited in production.
- [ ] Independent invitations for friends without an account, complete friend management/removal/blocking.
- [ ] Group rename/type/avatar settings, owner transfer, safe leave/remove/archive, invite administration and revocation.
- [ ] Complete currency catalogue, licensed FX provider configuration and transaction-level FX conversion with historical rates and explicit consent.
- [ ] Complete editable receipt itemization with assignment of individual items, taxes, tips and discounts; secure receipt attachments and storage.
- [ ] Full expense editor including date, currency, category, participants, payer changes and split mode; default splits and adjustment-based split.
- [ ] Settlement correction/undo, direct payment links/integrations where supported and reconciliation; do not treat a recorded payment as a real money transfer.
- [ ] Offline expense queue, encrypted local data, idempotent client operation identifiers, conflict handling and reconnect synchronization.
- [ ] Complete search/date/filter/pagination experience, statement file export and account-level data export.
- [ ] Account deletion and privacy/retention controls, consent, notification preferences, session/device management and abuse controls.
- [ ] Full production Google/SMTP/Twilio/OpenAI/Expo/FX provider configuration and live integration tests. Expo gateway acceptance is not device delivery; add receipt monitoring.
- [ ] Database migration audit (duplicate identities, legacy incorrect splits, prior currency ambiguity, missing dates, old invite expiry). Back up before starting new unique indexes. Test concurrent writes and failure recovery. Standalone Mongo writes across collections are not transactional.
- [ ] Dependency lockfile, security audit, production secrets, restricted network/database access, backups/restore, observability and crash monitoring.
- [ ] Verify hosted invite web routing, install fallback, Android App Links and iOS Universal Links using actual domain, signing and association files.
- [ ] Android/iOS production builds, device E2E, accessibility and performance checks, store metadata/privacy policy/terms/support and signed release submission.
- [ ] Final coherent mobile design system and motion pass: native transitions, meaningful microinteractions, haptics, skeletons, reduced motion, accessible contrast and touch targets. No visual polish before functional gates.

## Local Windows setup

From the repo root:
```powershell
git fetch origin
git switch feature/splitwisely-v2-production-ready
git pull --ff-only origin feature/splitwisely-v2-production-ready
```
If the local branch does not exist, use `git switch --track origin/feature/splitwisely-v2-production-ready` after fetch.

Backend: start a local MongoDB service, copy backend/.env.example to backend/.env if no local configuration exists, then:
```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn server:app --host 0.0.0.0 --port 8000
```
Python 3.11 or 3.12 is recommended. The OpenAPI docs are at http://localhost:8000/docs. Use an isolated test DB for first startup. Do not copy production secrets into source control.

Frontend in a second terminal: copy frontend/.env.example to frontend/.env if not present, then:
```powershell
cd frontend
npm install
npx expo start --clear
```
Press w for web or a for an Android emulator. Android emulator uses http://10.0.2.2:8000 for the backend; a physical phone must use the computer's reachable LAN IP instead of localhost, on the same network. Remote push/native secure-store need an appropriate development or release build. The production web application must have a valid HTTPS URL for public invitation links.

Without SMTP, new accounts can register locally in development; claiming a placeholder and password reset require email delivery. Never enable development OTP on a public deployment. Production email registration fails closed when SMTP is not configured. AI receipt scanning requires an OpenAI API key and user review. The legacy Google path is disabled in production.

Tests:
```powershell
cd backend
$env:RUN_MONGO_TESTS='true'
python -m pytest -q tests/test_v2_core.py tests/test_v2_mongo.py
```
The integration suite uses a randomly named temporary database. CI web export is not native device end-to-end coverage. Before any production release, inspect the latest branch Actions result and complete the remaining gates.
