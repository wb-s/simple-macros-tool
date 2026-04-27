# Production Deployment Guide

Stack: Railway (API + Worker + Redis + Frontend) + Supabase (Postgres + Auth) + Brevo (email)

---

## Phase 1 — Supabase

### 1.1 Run API migrations

The API has its own tables (workspaces, notes, entries, etc.) that need to be created in your Supabase Postgres database.

1. Go to **Supabase dashboard → Settings → Database → Connection string**
2. Copy the **Direct connection** URI (use this for migrations only — it bypasses the pooler)
   ```
   postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres
   ```
3. Run migrations 001–005 in order:
   ```bash
   PGPASSWORD=<password> psql \
     "postgresql://postgres@db.<project-ref>.supabase.co:5432/postgres?sslmode=require" \
     -f noteentries-api/app/db/migrations/001_workspaces.sql
   # repeat for 002, 003, 004, 005
   ```
   Or paste each file into **Supabase dashboard → SQL Editor** and run.

4. Run migrations **006, 007, 008, 009, 010, 011, 013, 015, and 016 in Supabase SQL Editor only** — these reference `auth.users` or use Supabase-specific functions only accessible from within Supabase (not via external `psql`):
   - Open **Supabase dashboard → SQL Editor**
   - Paste and run `noteentries-api/app/db/migrations/006_users.sql`
   - Paste and run `noteentries-api/app/db/migrations/007_user_cascade_delete.sql`
   - Paste and run `noteentries-api/app/db/migrations/008_rls.sql`
   - Paste and run `noteentries-api/app/db/migrations/009_user_ai_keys.sql`
   - Paste and run `noteentries-api/app/db/migrations/010_chat_messages.sql`
   - Paste and run `noteentries-api/app/db/migrations/011_chat_cleared_at.sql`
   - Paste and run `noteentries-api/app/db/migrations/013_user_agreements.sql`
   - Paste and run `noteentries-api/app/db/migrations/015_tutorial.sql`
   - Paste and run `noteentries-api/app/db/migrations/016_user_settings_cascade.sql`

   **006** creates a trigger that provisions default workspaces ("Meals", "Workouts") and a note named for the current month/year for every new organic signup. Skipped for bulk-imported users with `raw_app_meta_data: {"skip_provisioning": true}`.

   **007** adds cascading foreign keys from `workspaces` and `notes` to `auth.users`, so deleting a user automatically wipes all their data. Also cleans up any orphaned rows from previously deleted accounts.

   **008** enables Row Level Security on all user-data tables (`workspaces`, `notes`, `entry_raw`, `entry_parsed`, `user_settings`). The backend API uses the service role which bypasses RLS — no API behavior changes. RLS protects the Supabase dashboard, SQL Editor, and any future realtime/PostgREST surface. Note: after running this, the Supabase dashboard table viewer will show 0 rows when browsing tables directly — use the SQL Editor with a `user_id` filter to inspect data.

   **009** creates the `user_ai_keys` table for encrypted AI provider key storage, with RLS and cascade delete tied to `auth.users`.

   **010** creates the `chat_messages` table for persistent chat history (role, content, created_at per message), with RLS and cascade delete tied to `auth.users`.

   **011** adds `chat_cleared_at` column to `user_settings`. Tracks when a user last cleared their conversation — messages older than this timestamp are hidden from the history response but retained in the database.

   **013** creates the `user_agreements` table for tracking ToS and Privacy Policy acceptance per user. One row per user (upserted on re-acceptance). Stores `tos_version` and `privacy_version` as date strings — bumping either in `config.py` triggers re-acceptance for all users on next login.

   **015** adds `tutorial_completed` column to `user_settings` (DEFAULT TRUE for existing users). New accounts get FALSE, which triggers the onboarding tutorial on first login. See `docs/tutorial.md` for the full design.

   **016** adds a cascading foreign key from `user_settings` to `auth.users`. Previously missing — deleting an account left the settings row orphaned while workspaces and notes were correctly cleaned up by migration 007.

5. Run migrations **012** and **014** via psql or SQL Editor (no `auth.users` dependency):
   ```bash
   PGPASSWORD=<password> psql \
     "postgresql://postgres@db.<project-ref>.supabase.co:5432/postgres?sslmode=require" \
     -f noteentries-api/app/db/migrations/012_health_metrics.sql

   PGPASSWORD=<password> psql \
     "postgresql://postgres@db.<project-ref>.supabase.co:5432/postgres?sslmode=require" \
     -f noteentries-api/app/db/migrations/014_entry_client_date.sql
   ```
   **012** replaces the scalar `body_weight` column on `entry_parsed` with a `health_metrics JSONB` column. Existing `body_weight` values are migrated into the new column as `{"body_weight": <value>}` before the old column is dropped. Adds a GIN index for efficient querying of metric types. This design is extensible — new health metrics (heart rate, HRV, etc.) can be stored without further migrations.

   **014** adds `client_date DATE` to `entry_raw`. Stores the user's local date at the time of entry creation so the parse worker can resolve relative date tokens ("today", "yesterday") correctly regardless of timezone. NULL for entries created before this migration — the parser falls back to server UTC.

### 1.2 Configure Auth — Site URL and Redirect URLs

1. Go to **Supabase dashboard → Authentication → URL Configuration**
2. Set **Site URL** to your production frontend URL (you'll get this after deploying the frontend in Phase 3, come back to fill it in):
   ```
   https://<your-frontend>.railway.app
   ```
3. Add the same URL to **Redirect URLs**:
   ```
   https://<your-frontend>.railway.app/**
   ```

### 1.3 Verify Brevo email integration

1. Go to **Supabase dashboard → Authentication → SMTP Settings**
2. If Brevo is already configured from your other project, the SMTP credentials are global — they should work here automatically
3. Send a test email via **Authentication → Users → Invite user** to confirm signup emails are delivered
4. Customise email templates under **Authentication → Email Templates** if needed

---

## Phase 2 — Railway project setup

### 2.1 Create the project

1. Go to [railway.app](https://railway.app) → **New Project**
2. Name it (e.g. `macros-tool`)

### 2.2 Add Redis

1. Inside the project → **+ New → Database → Add Redis**
2. Railway provisions Redis and auto-injects `REDIS_URL` into any service that references it — no manual copy needed (see Phase 3)

### 2.3 Deploy the API backend

1. **+ New → GitHub Repo** → select this repo
2. Set **Root Directory** to `noteentries-api`
3. Set **Start Command**:
   ```
   uvicorn app.main:app --host 0.0.0.0 --port $PORT
   ```
   > `$PORT` is injected automatically by Railway at runtime — do not define it yourself. Single worker is correct; scale via Railway replicas, not `--workers`.
4. Railway will auto-detect Python via nixpacks and install from `requirements.txt`
5. Note the assigned service URL — you will need it for the frontend's `VITE_API_URL`

### 2.4 Deploy the arq worker

The worker runs from the same codebase as the API but with a different entry point.

1. **+ New → GitHub Repo** → select the same repo
2. Set **Root Directory** to `noteentries-api`
3. Set **Start Command**:
   ```
   python -m arq app.jobs.worker.WorkerSettings
   ```
4. The worker shares the same `requirements.txt` — nixpacks will install the same dependencies

### 2.5 Deploy the frontend

1. **+ New → GitHub Repo** → select this repo
2. Set **Root Directory** to `notes-frontend`
3. Railway will detect it as a Vite/Node project and run `npm run build` automatically
4. Set **Start Command**:
   ```
   npm start
   ```
   > `serve` is already in `package.json` dependencies and `package-lock.json` — Railway installs it automatically via `npm install` during the build step. The `start` script in `package.json` runs `serve -s dist -l $PORT`.
5. After deployment, note the generated URL (e.g. `https://notes-frontend-production-xxxx.railway.app`) — you will need it for env vars and Supabase redirect URLs

---

## Phase 3 — Environment variables

Set these in the Railway dashboard for each service: **service → Variables tab → + Add**.

### API service (`noteentries-api`)

| Variable | Value |
|----------|-------|
| `ENV` | `prod` |
| `LOG_LEVEL` | `INFO` |
| `DATABASE_URL` | Supabase **Session Mode** pooler URI (see note below) |
| `REDIS_URL` | Reference Railway Redis: `${{Redis.REDIS_URL}}` |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (see reference below) |
| `ALLOWED_ORIGINS` | `["https://<your-frontend>.railway.app"]` |
| `AI_KEY_ENCRYPTION_SECRET` | Long random string — generate with `openssl rand -hex 32`. Encrypts stored user API keys. **Do not change after users have saved keys** — doing so makes all stored keys unreadable. Back this up alongside your other Railway secrets. |
| `APP_ANTHROPIC_API_KEY` | *(Optional)* Your Anthropic API key for app-provided Claude access. Omit to disable the "App provided" option for Claude. |
| `APP_OPENAI_API_KEY` | *(Optional)* Your OpenAI API key for app-provided ChatGPT access. Omit to disable the "App provided" option for ChatGPT. |

> **DATABASE_URL note:** Use the **Session Mode pooler** from Supabase (Settings → Database → Connection Pooling → Session mode, port 5432). This is safe with asyncpg's connection pool. Do **not** use Transaction Mode (port 6543) — it conflicts with asyncpg's prepared statements.

### Worker service (arq)

Same variables as the API — the worker uses the same config:

| Variable | Value |
|----------|-------|
| `ENV` | `prod` |
| `LOG_LEVEL` | `INFO` |
| `DATABASE_URL` | Same Supabase Session Mode URI |
| `REDIS_URL` | `${{Redis.REDIS_URL}}` |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `ALLOWED_ORIGINS` | `["https://<your-frontend>.railway.app"]` |
| `AI_KEY_ENCRYPTION_SECRET` | Same value as the API service. |

> The worker does not use `ALLOWED_ORIGINS` (it has no HTTP server), but it loads the same `config.py` which enforces the prod validator — so the var must be set or the worker will refuse to start.

### Frontend service (`notes-frontend`)

These are build-time variables — Vite bakes them into the bundle at build time.

| Variable | Value |
|----------|-------|
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Your Supabase anon/public key |
| `VITE_API_URL` | `https://<api-service>.railway.app` |
| `VITE_FRONTEND_URL` | `https://<frontend-service>.railway.app` |

> After setting these, trigger a redeploy of the frontend so Vite rebuilds with the production values baked in.

### After all URLs are known — cross-service wiring

Once all three services have generated Railway URLs, complete the following before testing:

1. **API service** — confirm `ALLOWED_ORIGINS` is set to `["https://<your-frontend>.railway.app"]`, then redeploy
2. **arq worker** — confirm `ALLOWED_ORIGINS` is set to the same frontend URL, then redeploy
3. **Frontend** — `VITE_API_URL` and `VITE_FRONTEND_URL` are baked in at build time; redeploy the frontend after setting them so Vite rebuilds with the correct values
4. **Supabase** → **Authentication → URL Configuration**:
   - Set **Site URL** to `https://<your-frontend>.railway.app`
   - Add `https://<your-frontend>.railway.app/**` to **Redirect URLs**

---

## Phase 4 — HSTS (infrastructure-level security header)

Railway terminates TLS automatically for all services. To add HSTS:

1. Go to your API service → **Settings → Custom Domains** (if using a custom domain, HSTS is enforced by Railway's proxy automatically on `*.railway.app` subdomains)
2. If you add a **custom domain** later, enable **Force HTTPS** in the domain settings — Railway will inject the HSTS header at the proxy layer

No code change required — this was intentionally left at the infrastructure layer (see `SECURITY.md`).

---

## Phase 5 — Post-deploy checklist

- [ ] Open the frontend URL — confirm login/signup page loads
- [ ] Sign up for a new account — confirm Brevo delivers the confirmation email
- [ ] Log in — confirm workspaces and default notes appear (Workouts, Meals)
- [ ] Create a workspace and note — confirm they persist after refresh
- [ ] Check Railway logs for the API service — should see JSON request logs, no errors
- [ ] Check Railway logs for the worker service — confirm parse jobs complete (`parse_status=ok`)
- [ ] Confirm `GET /health` returns 200 on the API URL
- [ ] Go back to Supabase and set **Site URL** + **Redirect URLs** if not done in Phase 1
- [ ] Click the gear icon → confirm Provider toggle (Claude / ChatGPT) and Key source toggle (App provided / Own key) are visible
- [ ] With "App provided" selected → send a message → confirm response streams (requires `APP_ANTHROPIC_API_KEY` or `APP_OPENAI_API_KEY` set)
- [ ] Switch to "Own key" → save an API key → confirm `sk-...xxxx` appears → send a message → confirm response streams
- [ ] Ask a question about your data (e.g. "What did I eat this week?") → confirm the assistant fetches and cites real entries
- [ ] Confirm the header badge updates when switching providers
- [ ] Open `/terms` and `/privacy` — confirm pages load without auth and are scrollable
- [ ] Register a new account — confirm the ToS/Privacy checkbox is present and blocks submission if unchecked
- [ ] Log in with an existing account — confirm the agreement gate modal appears (since no acceptance is recorded yet) and disappears after clicking "I agree — continue"
- [ ] Open account menu (click email) → confirm "Terms of Service" and "Privacy Policy" links appear at the bottom
- [ ] Sign up with a brand-new account → complete email verification → accept ToS/Privacy → confirm the 9-step onboarding tutorial starts automatically
- [ ] Confirm sample entries appear in the Meals and Workouts notes (date header + breakfast/lunch in Meals; bench press block in Workouts)
- [ ] Step through the tutorial — confirm spotlight highlights the correct element at each step and the card is fully visible
- [ ] Click "Done" on the last step — confirm the tutorial dismisses and does not reappear on next login
- [ ] Delete the test account → confirm its row is removed from `user_settings` in Supabase (no orphaned row)

---

## Reference — Supabase keys location

| Value | Where to find it |
|-------|-----------------|
| `SUPABASE_URL` | Supabase dashboard → Settings → API → Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase dashboard → Settings → API → Project API keys → `service_role` (keep secret — bypasses RLS) |
| `VITE_SUPABASE_ANON_KEY` | Supabase dashboard → Settings → API → Project API keys → `anon` `public` |
| `DATABASE_URL` | Supabase dashboard → Settings → Database → Connection Pooling → Session mode |
