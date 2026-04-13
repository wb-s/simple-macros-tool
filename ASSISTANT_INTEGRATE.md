# AI Assistant Integration

Phase 1: BYO API key + read-only tool set + streaming chat panel.
Phase 2: OpenAI (ChatGPT) support added alongside Anthropic. Users can save keys for both providers and select which one is active.
Phase 3: App-provided keys. The app supplies its own API keys server-side so users can chat without bringing their own. Users choose between app-provided and own-key per provider. App-key requests are rate-limited more aggressively (5/hour vs 20/hour for own-key).

Users can use the app's built-in API keys or bring their own. All AI calls are proxied through the backend — keys are never returned to the browser. The assistant reads the user's workspace, note, and entry data through a narrow tool layer; it has no direct database access.

---

## Architecture overview

```
Browser (ChatPanel)
    │
    │  POST /ai/chat      { message, provider }  ← own-key path  (20/hour)
    │  POST /ai/chat/app  { message, provider }  ← app-key path  (5/hour)
    │  (Supabase JWT)
    ▼
noteentries-api (FastAPI)
    │  own-key: decrypt from user_ai_keys
    │  app-key: read APP_ANTHROPIC_API_KEY / APP_OPENAI_API_KEY from env
    │  build tool definitions (Anthropic or OpenAI format)
    ▼
Anthropic API  ─┐
                ├─  tool calls  ←→  Postgres (user-scoped queries)
OpenAI API     ─┘
    │
    │  SSE stream (text chunks)
    ▼
Browser (tokens appear in real time)
```

The browser sends the user's message, provider, and Supabase JWT — nothing else. Keys are never returned to the browser in any response.

---

## What was built

### Database

**`chat_messages`** — stores every message exchanged with the assistant, retained permanently for usage analysis.

| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid | PK |
| `user_id` | uuid | FK → `auth.users` ON DELETE CASCADE |
| `role` | text | `user`, `assistant`, or `tool_call` |
| `content` | text | Message text or tool name (for tool_call rows) |
| `created_at` | timestamptz | |

- Index on `(user_id, created_at)` for efficient per-user history queries.
- RLS enabled — same policy pattern as all other tables.
- Cascade delete — wiped automatically when the user account is deleted.
- "Clear conversation" updates `user_settings.chat_cleared_at` to `NOW()` rather than deleting rows. History queries filter to messages created after this timestamp, so the data is preserved for analysis while the user sees a fresh conversation.

**`user_settings`** — `chat_cleared_at timestamptz` column added (migration 011). `NULL` means never cleared.

**`user_ai_keys`** — stores one encrypted API key per provider per user.

| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid | PK |
| `user_id` | uuid | FK → `auth.users` ON DELETE CASCADE |
| `provider` | text | e.g. `"anthropic"` |
| `encrypted_key` | bytea | Fernet-encrypted at application layer |
| `key_hint` | text | Last 4 chars of plaintext key (for display only) |
| `created_at` | timestamptz | |

- `UNIQUE(user_id, provider)` — one key per provider per user; saving a new key for the same provider overwrites the old one.
- RLS enabled — same policy pattern as all other tables: `user_id = auth.uid()`. The backend service role bypasses RLS as usual.
- Cascade delete — when a user account is deleted, their keys are wiped automatically.

### Backend (`noteentries-api`)

| File | Purpose |
|------|---------|
| `app/ai/encryption.py` | Fernet encrypt/decrypt. Derives a 32-byte key from `AI_KEY_ENCRYPTION_SECRET` via SHA-256. |
| `app/ai/schemas.py` | Pydantic models: `StoreKeyRequest` (provider: `"anthropic"` or `"openai"`), `KeyOut`, `ChatRequest` (includes `provider` field, default `"anthropic"`). |
| `app/ai/tools.py` | Tool definitions in Anthropic format (`TOOL_DEFINITIONS`) and OpenAI format (`OPENAI_TOOL_DEFINITIONS`, derived). All queries are scoped by `user_id` from the JWT — never from model output. |
| `app/ai/providers.py` | Streaming providers for both Anthropic (`stream_anthropic_chat`) and OpenAI (`stream_openai_chat`). Both drive the same agentic loop: stream text → execute tool calls → continue until stop. Shared `SYSTEM_PROMPT`. |
| `app/ai/service.py` | Key CRUD (store, list, delete, decrypt). Validates keys with a cheap test call before saving — dispatches to `_validate_anthropic_key` or `_validate_openai_key` by provider. |
| `app/ai/history.py` | Chat message persistence. `save_message`, `get_history` (filters by `chat_cleared_at`), `clear_history` (upserts timestamp). History is provider-agnostic — shared across both providers. |
| `app/api/ai.py` | HTTP router. Key management endpoints + two SSE chat endpoints (`/chat` own-key 20/hour, `/chat/app` app-key 5/hour) + message history endpoints. Shared `_stream_response()` helper used by both. |
| `app/core/config.py` | `APP_ANTHROPIC_API_KEY` and `APP_OPENAI_API_KEY` — optional env vars for app-provided keys. Empty string default; no prod requirement (app functions without them, own-key still works). |

### Tools (Phase 1 — read-only)

| Tool | What it does |
|------|-------------|
| `get_workspaces` | Lists the user's workspaces (e.g. Meals, Workouts) |
| `get_notes(workspace_id)` | Lists notes in a workspace |
| `get_entries(workspace_id, note_id)` | Fetches parsed entry data: meal times, foods, calories, exercises, sets, body weight |
| `get_entries_by_date_range(start_date, end_date, workspace_id?, entry_type?)` | Gets entries across a date range. `workspace_id` is optional — omit to search all workspaces. Primary tool for time-range questions. |

The assistant always fetches real data before answering. It cannot access any other user's data, cannot write or delete anything, and cannot call tools outside this set.

### API endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/ai/keys` | Store a new provider key — body: `{ provider: "anthropic" \| "openai", api_key }`. Validates before saving. |
| `GET` | `/ai/keys` | List configured providers — returns hint only, no raw key |
| `DELETE` | `/ai/keys/{provider}` | Remove a key |
| `POST` | `/ai/chat` | SSE streaming chat using the user's own stored key. Body: `{ message, provider }`. Rate-limited 20/hour. |
| `POST` | `/ai/chat/app` | SSE streaming chat using the app's server-side key. Body: `{ message, provider }`. Rate-limited 5/hour. Returns 400 if the app key for the requested provider is not configured. |
| `GET` | `/ai/messages` | Fetch message history (last 100, filtered by `chat_cleared_at`) |
| `POST` | `/ai/messages/clear` | Set `chat_cleared_at = NOW()` — hides history without deleting rows |

### Streaming (SSE)

The chat endpoint returns a `text/event-stream` response. Each line the browser receives is a JSON event:

```
data: {"type": "text", "content": "Sure"}
data: {"type": "text", "content": ", here are"}
data: {"type": "tool_call", "tool": "get_entries"}
data: {"type": "text", "content": " your macros for Monday"}
data: {"type": "error", "content": "Something went wrong"}   ← only on failure
data: [DONE]
```

The frontend reads each chunk as it arrives and appends text to the message bubble in real time. Tool call events surface as small "Using get entries…" labels above the assistant bubble while data is being fetched.

### Frontend

**`ChatPanel.jsx`** — four states:

1. **Empty / no key** — placeholder with a "Set up API key →" button (only shown when key source is "Own key" and no key is saved; "App provided" is always considered ready)
2. **Settings drawer** — gear icon in header opens the settings panel containing:
   - **Provider toggle** (Claude / ChatGPT) — selects the active provider, persisted in `localStorage`
   - **Key source toggle** (App provided / Own key) — per provider, persisted in `localStorage`
   - **Own key section** — only shown when "Own key" is selected; shows `sk-...xxxx` hint + Remove if saved, or an input to add one. Only the active provider's key is shown.
   - **Clear conversation** button (shown when history exists)
3. **Conversation** — user messages right-aligned (dark), assistant messages left-aligned (grey), tool call indicators, auto-scroll. History is loaded from the backend on mount and persists across reloads.
4. **Streaming** — input disabled, blinking cursor at end of in-progress assistant message.

The header shows a faint provider badge ("Claude" or "ChatGPT") next to the "Agent" title so the active provider is always visible without opening settings.

`hasKey`: `"app"` key source is always true; `"own"` checks whether the user has a saved key for the active provider. Both `activeProvider` and `keySource` are persisted in `localStorage`.

**Message persistence:** Every user message, assistant response, and tool call event is saved to `chat_messages` server-side during the stream. The frontend loads history via `GET /ai/messages` on mount. `dbRowsToMessages()` reconstructs the frontend message format, grouping consecutive `tool_call` rows into the `toolCalls` array of the following assistant message.

**Chat history is shared across providers.** The `chat_messages` table has no provider column — both Claude and ChatGPT see the same conversation history for a user.

**Clear conversation:** Updates `chat_cleared_at` on the user's `user_settings` row. Rows are never deleted — the data is retained for usage analysis. The history query filters to messages after the cleared timestamp.

**`api.js`** additions:
- `api.listAiKeys()` / `api.storeAiKey(provider, key)` / `api.deleteAiKey(provider)` — key management
- `api.getMessages()` / `api.clearMessages()` — history and clear
- `streamChat(message, provider, keySource, onChunk, onDone, onError)` — routes to `/ai/chat/app` or `/ai/chat` based on `keySource`. Uses the same Supabase JWT as all other API calls.

---

## Deployment

### Step 1 — Run migrations

Migration `009_user_ai_keys.sql` references `auth.users` — run in **Supabase SQL Editor**.

Migration `010_chat_messages.sql` references `auth.users` — run in **Supabase SQL Editor**.

Migration `011_chat_cleared_at.sql` is a plain `ALTER TABLE` — run in SQL Editor or via `psql`.

1. Open **Supabase dashboard → SQL Editor**
2. Paste and run `noteentries-api/app/db/migrations/009_user_ai_keys.sql`
3. Paste and run `noteentries-api/app/db/migrations/010_chat_messages.sql`
4. Paste and run `noteentries-api/app/db/migrations/011_chat_cleared_at.sql`

### Step 2 — Add environment variables

Add the following to the **API service** in Railway (the worker only needs `AI_KEY_ENCRYPTION_SECRET`):

| Variable | Service | Value |
|----------|---------|-------|
| `AI_KEY_ENCRYPTION_SECRET` | API + Worker | A long random string (32+ chars). Generate with `openssl rand -hex 32`. |
| `APP_ANTHROPIC_API_KEY` | API only | Your Anthropic API key for app-provided access. Optional — omit to disable app-provided Claude. |
| `APP_OPENAI_API_KEY` | API only | Your OpenAI API key for app-provided access. Optional — omit to disable app-provided ChatGPT. |

> **Keep `AI_KEY_ENCRYPTION_SECRET` secret.** If it changes, all existing stored user keys become unreadable. Back it up alongside your other Railway secrets.

> `APP_ANTHROPIC_API_KEY` and `APP_OPENAI_API_KEY` are optional — the app works without them and own-key users are unaffected. If a user selects "App provided" and the key isn't set, they receive a clear error.

> The worker does not use the app key vars directly, but it loads the same `config.py` which enforces the prod validator — `AI_KEY_ENCRYPTION_SECRET` must be set or the worker will refuse to start.

### Step 3 — Redeploy

Redeploy the API service and worker after adding the env var. The `anthropic` and `openai` packages are in `requirements.txt` and will be installed automatically by Railway's nixpacks build.

---

## Post-deploy checklist

- [ ] Migration 009 ran successfully in Supabase SQL Editor (no errors)
- [ ] Migration 010 ran successfully in Supabase SQL Editor (no errors)
- [ ] Migration 011 ran successfully (no errors)
- [ ] `AI_KEY_ENCRYPTION_SECRET` is set on API service and worker in Railway
- [ ] API service and worker redeployed
- [ ] Open the app — Agent panel visible in right column
- [ ] Click gear icon → enter an Anthropic API key → confirm it saves (shows `sk-...xxxx`)
- [ ] Send a message — confirm response streams in real time
- [ ] Send a question about your data (e.g. "What did I eat on Monday?") — confirm the assistant fetches and cites real entries
- [ ] Try saving an invalid key — confirm you get an "Invalid API key" error immediately
- [ ] Remove the key — confirm the input is disabled and "Add an API key to start…" placeholder appears

---

## Security notes

- **Key never leaves the server.** The Anthropic API key is decrypted in memory on the backend and passed directly to the Anthropic SDK. It is not present in any HTTP response, log line, or browser context.
- **User_id from JWT only.** Every tool executor derives the user's identity from the verified Supabase JWT (`get_current_user` dependency), never from model output. Claude cannot request another user's data even if it tries.
- **Prompt injection defense.** The system prompt clearly separates the assistant's role from user data. Tool descriptions are narrow and explicit. Backend authorization is independent of the prompt — a malicious entry cannot grant the model new capabilities.
- **Rate limiting.** Own-key chat (`/ai/chat`) is limited to 20 requests/hour per user. App-key chat (`/ai/chat/app`) is limited to 5/hour — tighter because the app is paying for those tokens. Both are enforced via `slowapi` keyed on the JWT `sub`.
- **Key validation on save.** A cheap test call is made to the appropriate provider before a key is stored. Broken keys are rejected immediately with a 400. Anthropic uses `claude-haiku-4-5-20251001`; OpenAI uses `gpt-4o-mini`.
- **Cascade delete.** `user_ai_keys.user_id` has `ON DELETE CASCADE` — keys are wiped automatically when an account is deleted, consistent with migration 007.

---

## Phase 2 (complete)

- ~~Second provider (OpenAI) + provider abstraction layer~~ ✓
- ~~BYO key for OpenAI in addition to Anthropic~~ ✓

## Phase 3 (complete)

- ~~App-provided keys (server-side) with stricter rate limit~~ ✓
- ~~Provider + key source selection in frontend~~ ✓

## Phase 4 (future)

- Entitlement gate on app-provided key access (billing integration)
- Write tools with confirmation flow (`add_meal_entry`, `add_workout_entry`, `edit_entry`, `delete_entry`)
- Analytics tools (`compare_weeks`, `summarize_progress`, `suggest_targets`)
- Per-provider chat history (currently shared)
