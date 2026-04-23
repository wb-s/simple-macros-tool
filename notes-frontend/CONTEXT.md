# Macros Tool — Project Context

## Project Location
`/Users/williamshields/3-2026/macros-tool`

## What This Is
A fitness and nutrition tracking app. Users log workouts and meals as free-form text entries. A parser extracts structured data (exercises, sets, weights, food items, calories, health metrics) from the raw text. An AI assistant answers questions about the user's data using that structured data.

## Stack

| Layer | Technology |
|---|---|
| Frontend | React + Vite |
| Backend API | FastAPI (Python), `noteentries-api` |
| Auth + Billing | FastAPI (Python), `auth-billing-service` |
| Auth provider | Supabase Auth (JWT) |
| Database | PostgreSQL (Supabase), two DBs: `noteentries` + `auth_billing` |
| Parse queue | Redis + ARQ (async job worker) |
| AI assistant | Anthropic Claude API or OpenAI API — app-provided keys (server-side) or user-supplied own keys; provider and key source selectable per session |
| Deployment | Railway |

## How to Run
```bash
# API
cd noteentries-api && uvicorn app.main:app --reload

# Worker
cd noteentries-api && arq app.jobs.worker.WorkerSettings

# Frontend
cd notes-frontend && npm run dev
# Opens at http://localhost:5173
```

---

## Database Schema (`noteentries` DB)

### `workspaces`
| Column | Type | Notes |
|---|---|---|
| id | UUID | PK, server-generated |
| user_id | UUID | FK → auth.users |
| name | TEXT | e.g. "Meals", "Workouts" |

### `notes`
| Column | Type | Notes |
|---|---|---|
| id | UUID | PK, server-generated |
| workspace_id | UUID | FK → workspaces |
| user_id | UUID | |
| name | TEXT | Frontend calls these "files" |
| client_rev | INTEGER | Revision counter for conflict detection |
| share_token | UUID | For public sharing |
| is_public | BOOLEAN | |

### `entry_raw`
| Column | Type | Notes |
|---|---|---|
| id | UUID | PK, **client-supplied** |
| note_id | UUID | FK → notes |
| workspace_id | UUID | |
| user_id | UUID | |
| raw_text | TEXT | Full multi-line block as typed |
| position | INTEGER | Ordering within note (0-based) |
| collapsed | BOOLEAN | UI collapse state |
| client_date | DATE | User's local date at time of save — used by parse worker to resolve relative date tokens ("today", "yesterday"); NULL for entries created before migration 014 |

### `entry_parsed`
| Column | Type | Notes |
|---|---|---|
| entry_id | UUID | PK + FK → entry_raw (one-to-one) |
| date | DATE | Parsed from first line of raw_text |
| tags | TEXT[] | e.g. `["workout"]` or `["meal"]` |
| entry_type | TEXT | `"workout"` or `"meal"` |
| exercises | JSONB | List of ExerciseEntry objects (workout) |
| meal_times | JSONB | List of MealTimeEntry objects (meal) |
| health_metrics | JSONB | `{"body_weight": 177.5, "heart_rate_max": 162, ...}` |
| general_notes | TEXT[] | Session-level narrative lines (>80 chars) |
| parse_status | TEXT | `pending` / `ok` / `failed` |
| parse_version | INTEGER | |
| parsed_at | TIMESTAMPTZ | |

### `user_settings`
| Column | Type | Notes |
|---|---|---|
| user_id | UUID | PK |
| panel_title | TEXT | Editable UI label |
| chat_cleared_at | TIMESTAMPTZ | Soft-clears chat history |

### `user_ai_keys`
| Column | Type | Notes |
|---|---|---|
| user_id | UUID | |
| provider | TEXT | `"anthropic"` or `"openai"` — one row per provider per user |
| encrypted_key | BYTEA | Fernet-encrypted at app layer |
| key_hint | TEXT | Last 4 chars of plaintext key |

### `chat_messages`
| Column | Type | Notes |
|---|---|---|
| id | UUID | |
| user_id | UUID | |
| role | TEXT | `user` / `assistant` / `tool_call` |
| content | TEXT | |
| created_at | TIMESTAMPTZ | |

### `user_agreements`
| Column | Type | Notes |
|---|---|---|
| user_id | UUID | PK + FK → auth.users, CASCADE |
| tos_version | TEXT | Version string of accepted ToS (e.g. `"2026-04-12"`) |
| privacy_version | TEXT | Version string of accepted Privacy Policy |
| accepted_at | TIMESTAMPTZ | When acceptance was recorded |

---

## Entry Data Structures

### `exercises` JSONB shape
```json
[
  {
    "name": "Bench",
    "inline_note": "paused reps",
    "sets": [
      { "raw": "175 5", "weight": 175.0, "reps": 5, "duration_text": null, "notes": null },
      { "raw": "175 5 slow", "weight": 175.0, "reps": 5, "duration_text": null, "notes": "slow" }
    ]
  }
]
```

### `meal_times` JSONB shape
```json
[
  {
    "label": "Lunch",
    "foods": [
      { "description": "Chicken breast 300 cal", "calories": 300 },
      { "description": "Brown rice", "calories": null }
    ]
  }
]
```

### `health_metrics` JSONB shape
```json
{ "body_weight": 177.5, "heart_rate_resting": 58, "heart_rate_max": 162 }
```
Extensible — new metric types can be added without a migration. Indexed with GIN for efficient querying.

---

## Entry Parse Pipeline

1. Frontend sends raw text entries via `POST /workspaces/{wid}/notes/{nid}/entries/sync`, including `client_date` (user's local `YYYY-MM-DD`)
2. `entry_raw` row is upserted with `client_date` stored; `entry_parsed` row is created with `parse_status = "pending"`
3. Parse job is enqueued to Redis via ARQ
4. Worker (`app/jobs/worker.py`) fetches `client_date` from `entry_raw` and calls `parse_raw_text(raw_text, reference_date=client_date)`
5. Parser uses `reference_date` to resolve relative date tokens ("today", "yesterday") against the user's local date rather than server UTC; falls back to `datetime.now().date()` if `client_date` is NULL
6. `parse_status` → `ok` or `failed`

Entry type is detected automatically: presence of any meal-time label (Morning, Lunch, Dinner, etc.) → `meal`; otherwise → `workout`.

---

## AI Assistant

### Architecture
- Two key sources per provider: **app-provided** (server-side env vars, no user key required) and **own key** (user-supplied, Fernet-encrypted in `user_ai_keys`). Supported providers: `"anthropic"` (Claude) and `"openai"` (ChatGPT).
- Active provider and key source are selected in the frontend and persisted in `localStorage`. Key source determines which endpoint is called.
- Two chat endpoints: `POST /ai/chat` (own key, 20/hour) and `POST /ai/chat/app` (app key, 5/hour).
- Chat endpoint streams SSE via an agentic loop (`app/ai/providers.py`) — separate implementations for Anthropic and OpenAI, same shared system prompt and tool set.
- Models: `claude-sonnet-4-6` (Anthropic), `gpt-4o` (OpenAI)
- Chat history persisted in `chat_messages`; provider-agnostic (shared across both providers and key sources); soft-cleared via `chat_cleared_at`
- Prior conversation history (user + assistant turns) is loaded from the DB and passed into every API call, giving the model full multi-turn context; history is fetched as most-recent 100 rows (`ORDER BY created_at DESC LIMIT 100`) then reversed so the window always anchors to recent messages
- Tool call loop is capped at 15 iterations per request to prevent runaway API usage
- System prompt is built per-request via `build_system_prompt(client_date)` — injects today's date using the user's local date sent as `client_date` in the request body, falling back to server UTC if absent; ensures relative time terms ("today", "this week") resolve correctly regardless of server timezone

### Tools available to the AI

| Tool | Description | Inputs |
|---|---|---|
| `get_workspaces` | Lists all user workspaces | — |
| `get_notes` | Lists all notes in a workspace | `workspace_id` |
| `get_entries` | Gets all entries in a specific note | `workspace_id`, `note_id` |
| `get_entries_by_date_range` | Gets entries within a date range | `start_date`, `end_date`, `workspace_id?`, `entry_type?` |

`get_entries_by_date_range` is the primary tool for time-range questions (trends, monthly analysis, exercise history, food frequency). `workspace_id` is optional — omit to search across all workspaces. Capped at 500 entries. Returns `raw_text` alongside structured data so the AI can fall back to reading the original log. Uses a `LEFT JOIN` on `entry_parsed` so entries whose parse job hasn't completed yet (`ep.date IS NULL`) are still returned, using `created_at::date` as a fallback date for filtering and ordering.

`get_entries` returns `raw_text` and `parse_status` on every entry so the model knows when data is still pending or failed to parse, and can read the raw log as a fallback rather than silently receiving nulls.

All tool queries are scoped to the authenticated user — `user_id` is injected server-side and never taken from tool input. Each tool verifies workspace ownership before returning data. The final entry query in `get_entries` also filters on `user_id` directly as a defense-in-depth backstop.

### Security model
- User data access is enforced at the tool layer: every DB query filters on `user_id`
- Workspace ownership is verified before querying notes or entries
- `get_entries` final query includes `AND er.user_id = $uid` as a backstop against data integrity anomalies
- `user_id` comes from the JWT, not from the AI or client
- API keys are encrypted at rest; only a 4-char hint is ever returned to the frontend
- Row Level Security is enabled on all user-data tables as a second layer
- `tool_call` history rows are excluded from the Anthropic message format (they are UI-display records only)

---

## Migration History (`noteentries-api/app/db/migrations/`)

| File | Description |
|---|---|
| 001_workspaces.sql | `workspaces` table |
| 002_notes.sql | `notes` table |
| 003_entries.sql | `entry_raw` + `entry_parsed` tables |
| 004_user_settings.sql | `user_settings` table |
| 005_note_sharing.sql | `share_token`, `is_public` on notes |
| 006_users.sql | Supabase trigger — auto-provision on signup |
| 007_user_cascade_delete.sql | Cascade deletes on user removal |
| 008_rls.sql | Row Level Security on all user tables |
| 009_user_ai_keys.sql | `user_ai_keys` table |
| 010_chat_messages.sql | `chat_messages` table |
| 011_chat_cleared_at.sql | `chat_cleared_at` on `user_settings` |
| 012_health_metrics.sql | Replaces scalar `body_weight` with `health_metrics` JSONB |
| 013_user_agreements.sql | `user_agreements` table — tracks ToS/Privacy Policy acceptance per user |
| 014_entry_client_date.sql | `client_date DATE` column on `entry_raw` — stores user's local date at save time for correct relative date parsing in the ARQ worker |

---

## Data Export (`GET /export`)

Returns all user data as a single JSON file for policy compliance (GDPR data portability, CCPA). Rate limited to 2/minute.

### Included
- All workspaces → notes → raw entries (nested)
- Chat history (user and assistant messages only, respects `chat_cleared_at`)
- User settings (`panel_title`)

### Excluded
- `entry_parsed` — derived/computed data, not the user's authoritative input
- `tool_call` chat messages — internal AI plumbing, not user-provided data
- AI keys — plaintext is never stored; key hints are also omitted
- `share_token`, `client_rev`, internal `user_id` columns

### Response shape
```json
{
  "exported_at": "2026-04-13T12:00:00Z",
  "settings": { "panel_title": "Workspaces" },
  "workspaces": [
    {
      "id": "...",
      "name": "Workouts",
      "created_at": "...",
      "updated_at": "...",
      "notes": [
        {
          "id": "...",
          "name": "April 2026",
          "is_public": false,
          "created_at": "...",
          "updated_at": "...",
          "entries": [
            {
              "id": "...",
              "raw_text": "Bench 185 5x5",
              "position": 0,
              "collapsed": false,
              "created_at": "...",
              "updated_at": "..."
            }
          ]
        }
      ]
    }
  ],
  "chat_history": [
    { "role": "user", "content": "What did I lift this week?", "created_at": "..." },
    { "role": "assistant", "content": "...", "created_at": "..." }
  ]
}
```
