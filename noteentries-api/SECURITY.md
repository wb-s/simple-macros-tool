# Security Review Log

## Phase 1 — Hardening (2026-03-20)

### 1. Input size limits on all Pydantic input schemas
**Files:** `app/workspaces/schemas.py`, `app/notes/schemas.py`, `app/entries/schemas.py`, `app/settings/schemas.py`

Added `Field(max_length=...)` to every user-supplied string field:
- Workspace name: 100 chars
- Note name: 200 chars
- Entry text: 10,000 chars
- Panel title: 100 chars

### 2. Resource count limits (DB-level guards)
**Files:** `app/workspaces/service.py`, `app/notes/service.py`, `app/entries/service.py`

Enforce hard caps before inserting to prevent unbounded growth:
- Workspaces per user: 20
- Notes per workspace: 100
- Entries per sync payload: 500

### 3. Rate limit key changed from spoofable header to JWT sub
**File:** `app/core/rate_limit.py`

Previously used `X-User-ID` request header as the rate limit key — any client could send an arbitrary value to bypass per-user limits. Now extracts the `sub` claim from the Bearer token (without re-verifying the signature, since this is only used for bucketing) and falls back to remote IP for unauthenticated requests.

### 4. JWT `StopIteration` bug fixed
**File:** `app/auth/supabase_jwks.py`

`next(k for k in jwks["keys"] if k["kid"] == kid)` would raise an unhandled `StopIteration` (or `RuntimeError` in Python 3.7+ per PEP 479) if the JWT's `kid` was not present in the fetched JWKS. Changed to `next(..., None)` with an explicit `HTTPException(401)` on key miss.

### 5. Share token rotated when note is made private
**File:** `app/notes/service.py`

When `is_public` is set to `False`, the `share_token` is now regenerated with `gen_random_uuid()`. Previously the old token remained valid indefinitely — anyone who had saved the link could still access the note after the owner made it private.

### 6. `user_id` removed from API response schemas
**Files:** `app/notes/schemas.py`, `app/workspaces/schemas.py`

`NoteOut` and `WorkspaceOut` no longer expose the internal `user_id` UUID. This field is meaningless to clients and leaks internal identifiers that could assist enumeration attacks.

### 7. UUID path parameters wrapped with explicit 400 errors
**Files:** `app/workspaces/service.py`, `app/notes/service.py`, `app/entries/service.py`

Bare `uuid.UUID(value)` calls on path parameters would raise an unhandled `ValueError` on malformed input, resulting in a 500. Each service now uses a `_parse_uuid()` helper that returns a clean `400 Bad Request`.

### 8. `POST /validation/validate` requires authentication + rate limit
**File:** `app/api/validation.py`

The validation endpoint was fully public — no auth, no rate limit. Added `Depends(get_current_user)` and `@limiter.limit("60/minute")`.

---

## Phase 3 — Security Review (2026-03-24)

### 9. Missing `datetime` import in `workspaces/service.py`
**File:** `app/workspaces/service.py`

`_provision_new_user` called `datetime.now()` without importing `datetime`, which would raise a `NameError` at runtime. Fixed by adding `from datetime import datetime`. Note: this code path is effectively dead since migration `006_users.sql` handles new user provisioning via a Postgres trigger — but the import was added for correctness.

### 10. Health endpoint no longer leaks infrastructure details
**File:** `app/api/health.py`

When the database or Redis connection failed, the raw exception message was returned in the HTTP response (e.g. `"db": "error: connection refused to db.xxx.supabase.co:5432"`). This exposed internal hostnames, ports, and service topology. Changed to return a generic `"error"` string. Full exception details remain visible in Railway logs via the existing structured logger.

### 11. CSP headers — deferred, not applicable to API
No `Content-Security-Policy` header is set in `SecurityHeadersMiddleware`. This is intentional — CSP is enforced by browsers only when rendering HTML documents. The API exclusively returns JSON, so CSP on API responses has no effect. If CSP is needed, it belongs on the frontend's static file host (configured at the Railway / Vite level), not in FastAPI.

---

### 12. Row Level Security enabled on all user-data tables
**Migration:** `app/db/migrations/008_rls.sql`

RLS enabled on `workspaces`, `notes`, `entry_raw`, `entry_parsed`, and `user_settings`. Each table has a policy scoping access to `auth.uid() = user_id`. `entry_parsed` has no `user_id` column — its policy scopes via a subquery through `entry_raw`.

The backend API uses the Supabase service role which bypasses RLS, so no existing API behavior is affected. RLS protects the Supabase-side surface: dashboard table viewer, SQL Editor queries run as `anon`/`authenticated`, and any future realtime or PostgREST usage. Supabase superuser and service role retain full unrestricted access.

---

---

## Phase 5 — OpenAI Provider Hardening (2026-04-12)

### 16. `DELETE /ai/keys/{provider}` path parameter constrained to known providers
**File:** `app/api/ai.py`

The `provider` path parameter was an unvalidated plain `str`. While the underlying `DELETE WHERE user_id = $1 AND provider = $2` query is parameterized (no injection risk), the endpoint accepted arbitrary values. Changed the type annotation to `Literal["anthropic", "openai"]` — FastAPI now returns a 422 for any value outside the literal, consistent with the `StoreKeyRequest` schema on the POST side.

---

## Phase 7 — Data Export (2026-04-13)

### 19. `GET /export` endpoint — security design
**File:** `app/api/export.py`

New endpoint for user data portability (policy compliance). Security decisions:

- **No IDOR** — `user_id` is derived exclusively from the verified JWT (`get_current_user`), never from query params or request body. All four DB queries are scoped to the JWT `user_id`.
- **Parameterized queries** — all queries use asyncpg `$1` placeholders; no SQL injection surface.
- **Rate limited to `2/minute`** — lower than account deletion (5/min) because the export queries four tables and builds the full response in memory. The lower limit bounds server-side memory pressure from repeated large exports.
- **Sensitive data excluded:**
  - AI keys are never included — only encrypted bytes are stored server-side; plaintext is never recoverable. Key hints are also excluded.
  - `tool_call` chat messages are excluded — they are internal AI plumbing, not user data, and not required for policy compliance (GDPR Art. 20 covers data "provided by the data subject").
  - `share_token`, `client_rev`, and internal `user_id` columns are not selected.
- **Raw entries only** — `entry_parsed` is intentionally excluded. Parsed data is derived from raw text and may contain stale or failed parse results; raw text is the authoritative user-provided data.
- **Audit logged** — `logger.info("Data export generated for user %s", user_id)` on every successful export, consistent with account deletion logging.

---

## Phase 6 — Legal Agreements Hardening (2026-04-13)

### 17. Rate limits added to agreement endpoints
**File:** `app/api/agreements.py`

`GET /agreements/status` and `POST /agreements/accept` were added without rate limiting. Added `@limiter.limit("30/minute")` to the status check and `@limiter.limit("10/minute")` to the accept endpoint, consistent with the rest of the API. Both are keyed on JWT `sub` via the shared `slowapi` limiter.

### 18. Agreement gate is client-side only — known limitation
**File:** `notes-frontend/src/auth/AgreementGate.jsx`

The `AgreementGate` component blocks access in the UI but does not prevent a user from calling the backend API directly without accepting. All user data endpoints are still protected by JWT auth and RLS — the gate enforces legal acceptance, not data access control. For this app's threat model (authenticated personal app, no public API surface), this is acceptable. If stricter enforcement is needed in future, a FastAPI middleware that checks `user_agreements` on every authenticated request would enforce it server-side.

The gate intentionally fails open on network error (`setAccepted(true)`) — a transient API outage should not permanently block users from their own data. This is a deliberate UX/security trade-off.

---

## Phase 4 — AI Assistant Hardening (2026-04-08)

### 13. `get_entries` final query scoped by `user_id`
**File:** `app/ai/tools.py`

The `_get_entries` tool verified workspace and note ownership via pre-checks (`WHERE id = $x AND user_id = $y`) but the final `entry_raw` query only filtered by `note_id`. Added `AND er.user_id = $uid` to the entry fetch as a final backstop. Prevents any data integrity anomaly (e.g. cross-contaminated note entries) from leaking data that passed the ownership checks above.

### 14. Tool call loop iteration cap
**File:** `app/ai/providers.py`

The agentic `while True` loop had no exit condition other than `stop_reason != "tool_use"`. A misbehaving or adversarial prompt could drive the model to call tools indefinitely, consuming the user's Anthropic API credits. Added `_MAX_TOOL_ITERATIONS = 15` — the loop breaks at the cap and emits a visible `[tool call limit reached]` text chunk so the user sees why the response stopped.

### 15. Conversation history excludes `tool_call` rows from Anthropic messages
**File:** `app/ai/providers.py`

Prior chat turns are now loaded from `chat_messages` and passed to the Anthropic API for multi-turn context. `tool_call` rows (stored for UI display) are filtered out — they are not valid Anthropic message format and would cause API errors if included. Only `user` and `assistant` role rows are forwarded. A guard also trims any dangling user turns caused by a previous crashed stream, preventing consecutive user messages which the Anthropic API rejects.

---

## Phase 10 — Feedback Form Hardening (2026-04-27)

### 24. Honeypot field on `POST /feedback`
**Files:** `app/api/feedback.py`, `notes-frontend/src/auth/FeedbackPage.jsx`

A `website` field is accepted by the backend but never rendered in the form. Bots that auto-fill all fields will populate it; the endpoint silently returns `{"ok": true}` without calling Brevo. The frontend always sends `website: ""` explicitly so legitimate submissions are never accidentally flagged.

### 25. Email field validated with `EmailStr`
**File:** `app/api/feedback.py`

The `email` field was previously typed as plain `str`, allowing arbitrary garbage to be stored and passed to Brevo as the `replyTo` address. Changed to `EmailStr | None` — Pydantic validates RFC-5322 format and rejects malformed addresses with a 422 before any email logic runs.

### 26. Brevo HTTP errors now caught and logged explicitly
**File:** `app/api/feedback.py`

`resp.raise_for_status()` previously let `httpx.HTTPStatusError` and `httpx.RequestError` propagate to the global exception handler, which logs them as unhandled exceptions with no Brevo-specific context. Added explicit `except` blocks that log the Brevo response status code and body before re-raising, making delivery failures visible and actionable in Railway logs.

### 27. Frontend character limits enforced client-side
**File:** `notes-frontend/src/auth/FeedbackPage.jsx`

Backend Pydantic `max_length` constraints (name: 200, email: 320, message: 5000) were not reflected in the form. Added matching `maxLength` attributes — browsers now block excess input before the request is sent. A live character counter (`N / 5000`) on the message textarea provides user feedback.

---

## Phase 9 — Tutorial System & Auth Registration Flow (2026-04-27)

### 21. Explicit rate limit on `POST /onboarding/setup`
**File:** `app/api/onboarding.py`

The endpoint previously relied on the global `100/minute` default. Because each call does two DB inserts (workspaces + notes) and enqueues two parse jobs, a tight explicit `@limiter.limit("5/minute")` was added. Normal users hit this endpoint once at account creation; the lower cap prevents job queue abuse with negligible UX impact.

### 22. Auth form fields cleared on mode switch
**File:** `notes-frontend/src/auth/AuthPage.jsx`

`toggleMode()` previously preserved the `email` and `password` React state when switching between login and register views. After registration, clicking "Back to log in" then "Register" would pre-fill the form with the previous credentials. Fixed by clearing both fields in `toggleMode()`. No security regression — this is a UX hardening that also reduces the lifetime of credentials held in component state.

### 23. Onboarding system — no new attack surface
**Files:** `app/api/onboarding.py`, `notes-frontend/src/components/Tutorial.jsx`, `notes-frontend/src/components/MobileShell.jsx`

Review findings:
- All new endpoints use `Depends(get_current_user)` — no unauthenticated surface added.
- All DB queries are parameterized — no SQL injection risk.
- Advisory lock (`pg_advisory_xact_lock`) serializes concurrent requests per user — race condition eliminated.
- `client_date` is format-validated (`^\d{4}-\d{2}-\d{2}$`) and user-scoped; spoofing only affects the user's own sample entry date.
- Frontend `data-tutorial` attributes are DOM markers only — no sensitive data exposed.
- `localStorage` tutorial completion key is user-scoped (`macros_tutorial_done_{user_id}`).
- Tutorial navigation (`navigateTo`) uses hardcoded selectors and is not driven by user input — no injection risk.

---

## Phase 8 — AI Tool Reliability & Timezone Fixes (2026-04-22)

### 20. `client_date` validated on sync and chat endpoints
**Files:** `app/entries/schemas.py`, `app/ai/schemas.py`

Two new optional `client_date` fields were added to `SyncRequest` and `ChatRequest` to carry the user's local date from the browser. Both are validated with `Field(pattern=r'^\d{4}-\d{2}-\d{2}$')` — any value not matching `YYYY-MM-DD` is rejected with a 422 before reaching service logic.

The field is user-supplied but its impact is intentionally limited: in the sync pipeline it is stored on `entry_raw` and used only to resolve relative date tokens ("today", "yesterday") in the entry parser. In the chat pipeline it appears in the system prompt as plain text. In neither case does it affect SQL queries, auth decisions, or any security boundary. A user spoofing their own date would only cause incorrect date resolution for their own entries.

---

## Phase 2 — Production Hardening (pending)

See open items in production readiness review:

- [x] Redis-backed rate limiting — `storage_uri=settings.REDIS_URL` passed to `Limiter` in `app/core/rate_limit.py`
- [x] Security response headers — `SecurityHeadersMiddleware` added in `app/core/security_headers.py`, registered in `app/main.py`. Sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.
  - ⚠️  **HSTS (`Strict-Transport-Security`) must be configured at the infrastructure layer** (Railway's proxy / nginx), NOT in the app. Setting it in the app would activate it over plain HTTP in dev, causing browsers to permanently refuse HTTP connections to the host.
- [x] CORS: explicit `allow_headers` in prod — replaced `["*"]` with `["Authorization", "Content-Type"]` in the prod branch of `app/core/cors.py`
- [x] Rate limit on `GET /public/{share_token}` — `@limiter.limit("30/minute")` added, keyed by IP in `app/api/public.py`
- [x] JWKS cache invalidation on key miss — `_get_jwks(force=True)` retry added to `verify_jwt` in `app/auth/supabase_jwks.py`; unknown `kid` now triggers one fresh JWKS fetch before returning 401
- [x] Fix arq worker JSONB encoding bug — `json.dumps()` applied to all JSONB parameters (`tags`, `exercises`, `meal_times`, `general_notes`, `parse_errors`) in `app/jobs/worker.py`; asyncpg requires explicit JSON serialization for list/dict columns
- [x] Prod config validation — `model_validator` added to `app/core/config.py`; app refuses to start if `ENV=prod` and `SUPABASE_URL` or `ALLOWED_ORIGINS` are missing
- [x] App deployed behind HTTPS terminator (nginx / ALB / Cloudflare)
- [ ] Dependency vulnerability audit (`pip audit`)
- [ ] Secrets sourced from secrets manager, not `.env` files
- [x] Request ID / correlation ID logging — `RequestLoggingMiddleware` in `app/core/request_logging.py` generates `X-Request-ID` per request, logs method/path/status/duration; slow requests (>2s) emit WARNING. JSON formatter in `app/core/logging_config.py` used in prod, plain text in dev.
- [ ] **Log viewer** — logs are emitted as structured JSON to stdout (viewable in Railway dashboard today). When ready, connect a dedicated log viewer. Betterstack Logtail has a free tier and a native Railway integration — zero code changes required, toggle in Railway dashboard.
