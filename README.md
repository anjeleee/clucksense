# CluckSense

**CluckSense** is a multi-farm CCTV behavioral anomaly monitoring Progressive Web Application (PWA) for broiler poultry houses.

> **Important Domain Principle:** All alerts in CluckSense are **behavioral warning indicators ("Possible anomaly, please inspect") for closer physical pen inspection, never veterinary diagnoses**. CluckSense uses zero external AI APIs and never generates diagnostic or AI-written explanations.

---

## Architecture & Key Features

### Frontend (`frontend/`) — React 18 + Vite + Tailwind CSS PWA
- **Warm Organic Editorial Design System (`320px` phones to `1600px` desktop)**:
  - Single-source design tokens in [`frontend/src/theme/tokens.js`](./frontend/src/theme/tokens.js) (`forest #087B58`, `deepGreen #145A43`, `sage #DCEBE1`, `ivory #F8F5EF`, `cream #F1EDE4`, `card #FFFFFF`, `charcoal #20251F`, `muted #575A53`, `subtle #777970`).
  - Distinct per-behavior bounding-box & indicator colors paired with high-contrast labels:
    - **Normal flock**: Forest Green (`#087B58` / `#58B67A`)
    - **Isolation**: Orange (`#E87825`)
    - **Prolonged Inactivity**: Cobalt Blue (`#2563EB`)
    - **Erratic Movement**: Crimson Red (`#DC2626`)
    - **Unclassified**: Violet (`#7C3AED`)
  - Self-hosted fonts via `@fontsource`: **Plus Jakarta Sans** (display), **DM Sans** (body), and **IBM Plex Mono** (`tabular-nums` telemetry).
- **Route Code-Splitting (`React.lazy`)**:
  - **`/` (Public Landing Page)**: Floating frosted-glass navbar with `clucksense*` wordmark, native `<dialog>` **Sign-In modal** (`LoginModal`) and **Legal Policy modal** (`LegalModal` — Terms of Service, Privacy Policy, Notice at Collection), interactive hero pen preview (`01 Live`, `02 Alerts`, `03 SMS`), connected 4-step workflow (`01 Monitor`, `02 Detect`, `03 Flag`, `04 Review`), and mobile-inline / desktop-split interactive explorers for *What it flags* and *Built for farm teams*. Never loads `recharts` or `socket.io-client`.
  - **`/login` & `/change-password`**: Split sign-in layout with single eye-icon password toggle, `"Stay signed in on this phone"` role-aware defaults, plain-English `aria-live` error states (wrong credentials, 15-min lockout, disabled account, rate limit), and forced 10-character password change for temporary passwords.
  - **`/dashboard` (Live Monitoring)**:
    - Crisp white single-row mobile header, collapsible white desktop sidebar, and white floating pill bottom dock (`AppShell`).
    - Live `Asia/Manila` clock (`LiveClock`) and **Dashboard Preferences** modal (offline Web Audio alert chimes, sound style, volume, per-behavior sound toggles, background browser pop-up notifications with Service Worker fallback, and 12h/24h clock format).
    - Compact 2×2 mobile / 4-across desktop status strip, solo full-width backend-proxied MJPEG viewer using short-lived signed tickets (`POST /api/cameras/:id/stream-ticket` — raw `mjpeg_stream_url` is never sent to browsers), **Full screen** toggle (native Fullscreen API + mobile overlay fallback), interactive top-down Pen Floor Plot, and real-time farm-scoped Live Alert Feed.
    - **Temporary Mock Pen Preview** ([`MockPenFeed.jsx`](./frontend/src/components/MockPenFeed.jsx)): Interactive top-down simulated broiler pen shown only while a real CCTV stream is offline, with clickable anomaly test buttons (`Normal`, `Isolation`, `Inactivity`, `Erratic`, `Unclassified`) that save real alerts via `POST /api/alerts/simulate` and notify all devices logged into the same farm without using SMS credits. Automatically yields to real live MJPEG streams when online; disable permanently by setting `ENABLE_MOCK_PEN_PREVIEW = false` in [`MockPenFeed.jsx`](./frontend/src/components/MockPenFeed.jsx).
  - **`/alerts` (Behavioral Alerts)**: Team check status filter pills (`All alerts`, `New`, `Checking`, `Checked`), date/camera/behavior filters, clickable captured alert snapshots (`AlertSnapshotView`) with color-coded bounding box overlay, 60-second pen trail plot (`FlaggedPenMapSvg`), and shared **Team check status & shift handoff** updates (`PUT /api/alerts/:id/check`) synced live to all teammates on the farm via Socket.IO `alert:updated`.
  - **`/history` (Monitoring History)**: Asia/Manila date/camera filtering, responsive Recharts charts, fixed-template deterministic summary, SMS delivery counters (managers & super admins), and formula-safe CSV export including `Check Status`, `Checked By`, and `Shift Note`.
  - **`/duty` (My Duty & Optional SMS Alerts)**: Unified card with sliding pill toggles for `"I am on duty today"` (`GET/PUT /api/me/duty`) and voluntary self-service mobile number opt-in, opt-out, or deletion (`GET/PUT /api/me/sms` — AES-256-GCM encrypted at rest, masked after saving, never visible to farm managers).
  - **`/users`, `/manager`, `/super-admin`**: Farm provisioning (including `farms.managers_can_create_staff`), one-time temporary passwords, password reset, account disable/enable, participant withdrawal data deletion (`DELETE /api/users/:id/data`), cameras CRUD with encrypted RTSP + TCP connection probe, daily duty roster, super-admin test SMS, and sanitized Audit Log.

### Backend (`backend/`) — Node.js + Express + Socket.IO + PostgreSQL
- Connected server-side to **Supabase PostgreSQL** via `pg` using pooled `DATABASE_URL` (zero Supabase client SDKs; Row Level Security enabled on every table with zero public policies).
- **Migrations (`backend/migrations/`)**:
  - `001_initial_schema.sql`: Core multi-farm tables (`farms`, `users`, `duty_assignments`, `cameras`, `chickens`, `tracking_records`, `camera_counts`, `alert_types`, `alerts`, `sms_queue`, `sms_usage`) with RLS enabled.
  - `002_retention_cleanup.sql`: Initial 30-day `camera_counts` retention helper.
  - `003_accounts_sessions_audit.sql`: Rotating `refresh_tokens`, `audit_logs`, `farms.managers_can_create_staff`, account disable/lockout, and `must_change_password`.
  - `004_schema_hardening_and_retention.sql`: Drops legacy `acknowledged_*` / `inspection_notes` columns from `alerts`, drops `(camera_id, track_id)` uniqueness on `chickens` in favor of 10-minute lookback track reuse, enforces `ON CONFLICT (camera_id, "timestamp") DO UPDATE` on `camera_counts` and `ON CONFLICT (alert_id, recipient_user_id) DO NOTHING` on `sms_queue`, extends retention (`cleanup_retention_data`) across `camera_counts`, `sms_queue`, `refresh_tokens`, and `audit_logs`, and enforces zero mobile numbers in `audit_logs.metadata`.
  - `005_alert_checks_and_snapshots.sql`: Adds farm-scoped `alert_checks` table (`new`, `checking`, `checked`, `updated_by`, `updated_by_username`, `note`, `updated_at`) with RLS enabled and optional `alerts.snapshot_data` for compact validated alert snapshots.
- **Performance & Security**:
  - Batched multi-row `INSERT INTO tracking_records` on both `POST /api/ml/alerts` and `POST /api/alerts/simulate` for low-latency remote PostgreSQL notifications.
  - Short-lived access JWT + `httpOnly` rotating refresh cookie (`clucksense_refresh`, up to 7 days for `staff`/`manager`, capped at 12 hours for `super_admin`).
  - AES-256-GCM encryption at rest for mobile numbers and RTSP URLs, recursive log & audit metadata redaction, and strict farm-room Socket.IO isolation.

---

## Brand Assets & PWA Icon Generation

- Official CluckSense logo source: [`frontend/public/brand/logo.jpg`](./frontend/public/brand/logo.jpg) (`1024x1024` px).
- Run manually or automatically during `npm run build` (`prebuild`):
  ```bash
  cd frontend
  npm run generate:icons
  ```
  Generates `favicon-32x32.png`, `apple-touch-icon.png`, `pwa-192x192.png`, `pwa-512x512.png`, and `pwa-maskable-512x512.png`.

---

## Environment Variables

### Backend (`backend/.env`)
Copy [`backend/.env.example`](./backend/.env.example) to `backend/.env`:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `PORT` | No | Express + Socket.IO port (default `4000`). |
| `NODE_ENV` | No | Runtime mode (`development` or `production`). |
| `CORS_ORIGIN` | Yes | Allowed frontend origin(s), comma-separated (e.g. `http://localhost:5173` or `https://your-app.vercel.app`). |
| `COOKIE_SAME_SITE` | No | Refresh cookie `SameSite` policy (`none` by default in `production` for Vercel + Render cross-site auth; `lax` in development/test). |
| `TRUST_PROXY` | No | Express `trust proxy` hop count (`1` by default in `production` for Render reverse proxy; `false` in development). |
| `DATABASE_URL` | **Yes** | Pooled Supabase PostgreSQL connection string. |
| `DATABASE_SSL` | No | Set `true` for Supabase TLS connections. |
| `JWT_SECRET` | **Yes** | Random secret string (minimum 32 chars). |
| `JWT_EXPIRES_IN` | No | Short-lived access JWT lifetime (default `15m`). |
| `REFRESH_TTL_DAYS` | No | Persistent refresh cookie lifetime for staff/managers (default `7`). |
| `SUPER_ADMIN_REFRESH_TTL_HOURS` | No | Max refresh lifetime for `super_admin` (default `12`). |
| `ENCRYPTION_KEY` | **Yes** | 32-byte AES-256-GCM key (64 hex chars) for mobile numbers & RTSP URLs at rest. |
| `ML_SERVICE_API_KEY` | **Yes** | Shared API key (`X-ML-API-Key`, min 16 chars) for the Python ML service and mock simulator. |
| `MOCK_ML_STREAM_BASE_URL` | No | Optional base URL where the ML service or `mock-ml-service.js` serves MJPEG streams (default `http://localhost:8001`). |
| `TEXTBEE_ENABLED` | No | Set `true` when Android SIM TextBee gateway is configured. |
| `TEXTBEE_BASE_URL` | No | TextBee API base URL (default `https://api.textbee.dev/api/v1`). |
| `TEXTBEE_API_KEY` | No | TextBee API key (server-side only; never exposed to frontend/logs). |
| `TEXTBEE_DEVICE_ID` | No | TextBee Android device ID. |
| `CAMERA_COUNTS_RETENTION_DAYS` | No | Retention window for `camera_counts` rows (default `30`). |
| `SMS_QUEUE_RETENTION_DAYS` | No | Retention window for `sms_queue` rows (default `30`). |
| `REFRESH_TOKEN_RETENTION_DAYS` | No | Retention window for revoked `refresh_tokens`; expired tokens are purged immediately (default `7`). |
| `AUDIT_LOG_RETENTION_DAYS` | No | Retention window for `audit_logs` rows (default `90`). |

### Frontend (`frontend/.env`)
Copy [`frontend/.env.example`](./frontend/.env.example) to `frontend/.env`:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | No | Express API & Socket.IO origin in production (leave empty in local dev to use the Vite proxy). |

---

## Setup, Migrations, Seeding & Verification

```bash
# 1. Install dependencies
cd backend && npm install
cd ../frontend && npm install

# 2. Apply all SQL migrations (001 through 005)
cd ../backend
npm run migrate

# 3. Create the first super_admin researcher interactively in the terminal (no public sign-up)
npm run create-superadmin

# 4. (Optional for local dev/demo — resets demo tables) Seed 2 farms, 6 cameras, users, snapshots & shift notes
npm run seed

# 5. Start backend, frontend PWA, and optional mock ML service
npm run dev                   # Express API + Socket.IO (:4000, auto-reloads on save)
cd ../frontend && npm run dev # React + Vite PWA (:5173)
cd ../backend && npm run mock:ml

# 6. Manually run data retention purge (camera_counts, sms_queue, expired refresh_tokens, audit_logs)
cd ../backend && npm run sms:purge

# 7. Run automated tests & production PWA build
cd ../backend && npm test
cd ../frontend && npm run generate:icons && npm test && npm run build
```

---

## Deploying Online (Vercel Frontend + Render Backend)

### 1. Backend on Render (Web Service)
- **Root Directory:** `backend`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- **Environment Variables:** Set `NODE_ENV=production`, `DATABASE_URL`, `DATABASE_SSL=true`, `JWT_SECRET`, `JWT_EXPIRES_IN=12h`, `ENCRYPTION_KEY`, `ML_SERVICE_API_KEY`, and `CORS_ORIGIN=https://<your-vercel-domain>.vercel.app` (plus optional TextBee variables if enabled). Render provides `PORT` automatically, and `production` automatically enables `trust proxy` and `SameSite=None; Secure` refresh cookies.

### 2. Frontend on Vercel
- **Root Directory:** `frontend`
- **Framework Preset:** `Vite` (Build Command: `npm run build`, Output Directory: `dist`)
- **Environment Variable:** `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`
- SPA route rewrites and PWA cache headers are configured in [`frontend/vercel.json`](./frontend/vercel.json).
