# Splitwisely V2

Splitwisely uses Expo SDK 58, React Native, FastAPI and MongoDB. This branch is a release candidate for testing. The [release checklist](V2_RELEASE_CHECKLIST.md) covers rollout, account setup and outstanding device checks.

## Download expenses

- For a group, open the group and tap the download icon. **Group settings & exports** also offers Excel, CSV and a shareable text summary.
- For all groups, go to **Account → Privacy, preferences & data export → Download Excel (.xlsx)**. JSON remains available for account data.
- In a browser the file downloads directly. On a phone use the system share sheet to save it or send it to a spreadsheet app. A workbook contains personal information, so share it only with the intended recipients.

The workbook includes Summary, Expenses, Splits, Balances and Payments. Each member column in a group ledger shows contributions minus shares. Balances also include payments sent and received. Positive balances mean money owed to that member. Deleted expenses and reversed payments are excluded. Totals stay separate by currency.

## Run locally

Use Node 24 and Docker Compose, or Python 3.12 with MongoDB 7. Run the following from the project root for a disposable local API and database.

```sh
docker compose up --build -d
cd frontend
npm ci
npx expo start --web
```

For a physical phone, configure a reachable API origin in `frontend/.env` and use an Expo development build. The default Compose API listens on the host loopback interface. Production builds require real HTTPS origins and confirmed store IDs.

Local signup works without SMTP on a new development account. Email recovery, phone verification, Google, Apple and scanning controls depend on the configured providers. Use the example environment files for the variable names. Never put private keys in frontend variables.

## Verify

From `backend`, install `requirements.txt`. With a disposable MongoDB server available, set `MONGO_URL`, `APP_ENV=development` and `RUN_MONGO_TESTS=true`. Run `python -m pytest -q tests/test_v2*.py`. On Windows, use `python -m pytest -q tests/test_v2_core.py tests/test_v2_mongo.py tests/test_v2_integrations.py`. To rehearse restore locally, install MongoDB Database Tools, start a disposable local MongoDB on port 27017, set `RUN_RESTORE_TEST=true` and run `python -m pytest -q tests/test_restore_local.py`. It creates and removes two randomly named databases with synthetic data.

From `frontend`, run the following checks.

```sh
npm run lint
npx tsc --noEmit
node --test scripts/*.test.cjs
npm audit --omit=dev
npx expo-doctor
```

The two-user Chromium test in `frontend/scripts/guest_flow.py` expects a local development API on port 8000 and a static web export served by `python scripts/serve_export.py dist-web` on port 8081. Use Python Playwright with Chromium and openpyxl. Set `AXE_PATH` to a local axe.min.js to include accessibility checks.
