# Splitwisely - Product Requirements Document

## Overview
Splitwisely is a next-generation expense splitting mobile app built with Expo React Native, FastAPI, and MongoDB. It enables users to split expenses with friends, track balances, and settle debts with AI-powered features.

## Tech Stack
- **Frontend**: Expo SDK 54, React Native, Expo Router (file-based routing)
- **Backend**: FastAPI (Python), MongoDB (Motor async driver)
- **AI**: OpenAI GPT-4o via Emergent LLM Key (expense categorization + receipt scanning)
- **Auth**: JWT email/password + Emergent Google OAuth

## Features Implemented

### Phase 1 - Core MVP
- [x] User authentication (email/password signup/login)
- [x] Google OAuth (Emergent-managed)
- [x] Dashboard with overall balance display
- [x] Groups CRUD (create, list, detail, delete)
- [x] Add members to groups (by email, auto-create stub accounts)
- [x] Add expenses with split types: Equal, Percentage, Shares, Exact amounts
- [x] Expense categories (15 categories)
- [x] Multi-currency support (15 currencies)
- [x] Activity feed (chronological log of all actions)
- [x] Settle up / record payments
- [x] Debt simplification (min-cash-flow algorithm)
- [x] AI smart expense categorization (GPT-4o)
- [x] AI receipt scanning (GPT-4o vision)
- [x] User profile with currency preferences

### Phase 2 - Enhanced Features
- [x] Spending analytics (category breakdown, monthly trends, group breakdown)
- [x] Friends management (derived from group members, per-person balances)
- [x] Expense detail view with edit capability
- [x] Payment reminders
- [x] Period-based analytics (7D, 30D, 3M, 1Y)

### Phase 3 - Next-Gen Features
- [x] Recurring expenses (weekly, monthly, yearly auto-split)
- [x] Expense search & filter (text search + category filter)
- [x] Group invite links (shareable codes to join groups)
- [x] Expense comments (social interaction on expenses)

## Screen Map
- `/` - Login (email/password + Google OAuth)
- `/signup` - Create account
- `/(tabs)` - Main app tabs
  - `/(tabs)/index` - Dashboard (balances, quick actions, recent activity)
  - `/(tabs)/groups` - Groups list with balance per group
  - `/(tabs)/activity` - Full activity feed
  - `/(tabs)/profile` - User settings, currency, logout
- `/group/[id]` - Group detail (expenses, balances, debts, invite, recurring)
- `/expense/[id]` - Expense detail (edit, comments, delete)
- `/add-expense` - Add expense (splits, categories, currency)
- `/settle-up` - Record payment
- `/analytics` - Spending analytics with charts
- `/friends` - Friends list with balances
- `/search` - Search & filter expenses
- `/recurring` - Recurring expenses manager
- `/receipt-scanner` - AI receipt scanning

## API Endpoints (29 endpoints)
### Auth (5)
- POST `/api/auth/signup`, `/api/auth/login`, `/api/auth/google-session`, `/api/auth/logout`
- GET `/api/auth/me`

### Users (2)
- GET `/api/users/search`, PUT `/api/users/profile`

### Groups (5)
- POST/GET `/api/groups`, GET/DELETE `/api/groups/{id}`, POST `/api/groups/{id}/members`

### Expenses (5)
- POST/GET `/api/expenses`, GET/PUT/DELETE `/api/expenses/{id}`

### Settlements (2)
- POST/GET `/api/settlements`

### Activities (1)
- GET `/api/activities`

### Analytics (1)
- GET `/api/analytics/spending`

### Friends (1)
- GET `/api/friends`

### AI (2)
- POST `/api/ai/categorize`, `/api/ai/scan-receipt`

### Recurring (3)
- POST/GET `/api/recurring-expenses`, DELETE/POST trigger

### Invite Links (2)
- POST `/api/groups/{id}/invite-link`, POST `/api/groups/join/{code}`

### Comments (2)
- POST/GET `/api/expenses/{id}/comments`

### Reminders (2)
- POST/GET `/api/reminders`

## Design
- Minimal & elegant with neutral tones
- Background: #F4F4F4, Surface: #FFFFFF
- Success: #2E5C4E, Danger: #B34135, Primary: #1A1A1A
- Pill-shaped buttons, 16px card radius, 8pt grid spacing
- Tab-based navigation with 4 main tabs

## Testing Results
- Phase 1: 25/25 backend tests ✅
- Phase 2: 14/14 backend + frontend tests ✅
- Phase 3: 19/19 backend + frontend tests ✅

## Revenue Enhancement Opportunity
- **Premium tier**: Unlimited groups, priority AI scanning, expense export (PDF/CSV), budget alerts, custom categories
