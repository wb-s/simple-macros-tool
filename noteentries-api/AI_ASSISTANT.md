# AI Assistant — Architecture & Fix Log

## Overview

The AI assistant is a server-side agentic loop in `app/ai/` that gives users a natural-language interface over their fitness and nutrition data. It supports both Anthropic (Claude) and OpenAI (GPT-4o) providers and maintains persistent chat history per user.

**Key files:**
- `app/ai/providers.py` — agentic streaming loop, system prompt, provider adapters
- `app/ai/tools.py` — tool definitions and execution (DB queries)
- `app/ai/history.py` — chat history persistence
- `app/ai/service.py` — API key management (encrypted at rest)
- `app/api/ai.py` — FastAPI routes (`/ai/chat`, `/ai/chat/app`, `/ai/keys`, `/ai/messages`)

---

## Available Tools

| Tool | Purpose |
|---|---|
| `get_workspaces` | List all user workspaces |
| `get_notes` | List notes in a workspace |
| `get_entries` | Get all entries in a specific note |
| `get_entries_by_date_range` | Get entries across all workspaces within a date range (preferred for time-based queries) |

---

## Fix Log

### Fix 1 — Current date not injected into system prompt (2026-04-21)

**File:** `app/ai/providers.py`

**Symptom:** Prompts using relative date terms ("today", "this week", "yesterday") resolved to the wrong date. Example: "calculate my macros from what I ate today" returned data for April 11 instead of April 21. Prompts that didn't require date inference (e.g. "what was my most recent meal?") worked correctly because the model derived the date from tool result data rather than its own knowledge.

**Root cause:** `SYSTEM_PROMPT` was a static module-level string with no date context. When the model had to pass a date to `get_entries_by_date_range` before seeing any tool results, it fell back to a hallucinated date from its training knowledge.

**Fix:** Converted `SYSTEM_PROMPT` from a static constant to a `build_system_prompt()` function called once per request. It injects `_date.today().isoformat()` at call time, so every user message receives the correct current date. Added an explicit instruction to the prompt:

> "When interpreting relative time references ("today", "yesterday", "this week", "this month"), always resolve them using this date."

Both `stream_anthropic_chat` and `stream_openai_chat` now call `build_system_prompt()` instead of referencing the old constant.

---

### Fix 2 — Server timezone mismatch causes wrong "today" date (2026-04-21)

**Files:** `app/ai/providers.py`, `app/ai/schemas.py`, `app/api/ai.py`, `notes-frontend/src/api.js`

**Symptom:** After Fix 1, the model correctly received a date — but it was the server's UTC date, not the user's local date. A user still on April 21 locally received "no entries found for today (April 22)" because the UTC clock had already rolled over.

**Root cause:** `_date.today()` on the server reflects UTC, which diverges from the user's local date during late-night hours depending on timezone.

**Fix:** The frontend sends the user's local date with every chat request via `new Date().toLocaleDateString('en-CA')` (produces `YYYY-MM-DD` regardless of locale). This is included as `client_date` in the POST body.

- `ChatRequest` schema (`schemas.py`) — added `client_date: str | None` with a `pattern=r'^\d{4}-\d{2}-\d{2}$'` validator to reject malformed values
- `_stream_response` and both stream functions (`providers.py`, `api.py`) — thread `client_date` through to `build_system_prompt(client_date)`
- `build_system_prompt()` — uses `client_date` if present, falls back to `_date.today().isoformat()` otherwise

The value only appears in the system prompt as plain text and has no effect on queries or tool execution. A user spoofing their own date would only receive incorrect answers for themselves. `client_date` is validated against `^\d{4}-\d{2}-\d{2}$` in `ChatRequest` — malformed values are rejected with a 422.

---

### Fix 3 — Recent chat history dropped on reload for users with long history (2026-04-22)

**File:** `app/ai/history.py`

**Symptom:** On page reload, recent messages disappeared for users with existing chat history. A new user with no history was unaffected. The data was confirmed present in the database.

**Root cause:** `get_history` fetched rows with `ORDER BY created_at ASC LIMIT 100`. For users with more than 100 stored rows (user + assistant + tool_call rows), the query returned the oldest 100 rows and silently discarded everything newer. tool_call rows (one saved per tool invoked) inflate the count significantly — a session with 10 exchanges using 3–5 tools each can consume 60–80 rows, exhausting the limit quickly.

**Fix:** Changed the query to `ORDER BY created_at DESC LIMIT 100`, then reversed the result before returning. The 100-row window now anchors to the most recent messages rather than the oldest. Chronological order is preserved for both the frontend display (`dbRowsToMessages`) and the model's conversation context in `providers.py`, which also calls `get_history`.

---

### Fix 4 — AI tool blind to unparsed entries and wrong dates from server UTC (2026-04-22)

**Files:** `app/ai/tools.py`, `app/entries/parser.py`, `app/jobs/worker.py`, `app/entries/schemas.py`, `app/entries/service.py`, `app/db/migrations/014_entry_client_date.sql`, `notes-frontend/src/api.js`

**Symptom:** The AI tool returned no results for entries that existed in the database. Two independent root causes were identified.

**Root cause 1 — INNER JOIN hides unparsed entries:**
`get_entries_by_date_range` used `JOIN entry_parsed ep ON ep.entry_id = er.id` with `ep.date >= $2 AND ep.date <= $3`. When an entry is saved, `entry_parsed` is created immediately with `parse_status = 'pending'` and `date = NULL`. The actual date is only written after the ARQ worker completes the async parse job. Until then — or if parsing fails — the entry is entirely invisible to the tool. Entries with many tool calls per response also inflated the row count, exhausting the 100-row history window faster than expected.

**Root cause 2 — Parser resolves relative date tokens using server UTC:**
`_parse_date` in `parser.py` resolved "today" and "yesterday" using `datetime.now().date()` — the server's UTC clock. Users in timezones behind UTC who wrote "today" as an entry date header had that entry parsed and stored with the following day's date, making it unreachable via date range queries.

**Fix — Root cause 1 (tools.py):**
Changed to a `LEFT JOIN` with an expanded `WHERE` clause:
```sql
(ep.date IS NOT NULL AND ep.date >= $2 AND ep.date <= $3)
OR (ep.date IS NULL AND er.created_at::date >= $2 AND er.created_at::date <= $3)
```
Unparsed entries now appear in results using `created_at` as a date proxy, with `raw_text` available for the model to read. `ORDER BY` uses `COALESCE(ep.date, er.created_at::date)`.

**Fix — Root cause 2 (parser + sync pipeline):**
Added a `client_date DATE` column to `entry_raw` (migration `014_entry_client_date.sql`). The frontend sends the user's local date (`new Date().toLocaleDateString('en-CA')`) with every sync request. `SyncRequest` accepts `client_date: str | None` (validated `^\d{4}-\d{2}-\d{2}$`). The service stores it on each entry; the ARQ worker fetches it and passes it to `parse_raw_text(raw_text, reference_date=client_date)`. The parser uses it when resolving relative date tokens instead of `datetime.now().date()`.

Older entries have `client_date = NULL` — the parser falls back to server UTC, preserving existing behavior. `COALESCE(EXCLUDED.client_date, entry_raw.client_date)` in the upsert prevents a `NULL` from overwriting a previously stored date on re-sync.

---

### Fix 5 — `entry_type` filter excluded unparsed entries from date range tool (2026-04-24)

**File:** `app/ai/tools.py`

**Symptom:** After Fix 4's LEFT JOIN change, querying for meals or workouts by date still returned no results for entries that hadn't been parsed yet.

**Root cause:** The `entry_type` filter (`ep.entry_type = $X`) was applied outside the date OR clause, as a flat `AND` condition. For unparsed entries, `ep.entry_type IS NULL`, so `NULL = 'meal'` evaluates to `FALSE` — the entry was excluded regardless of the date match. The LEFT JOIN fix from Fix 4 only addressed the date filtering, not the entry_type filtering.

**Fix:** Changed the entry_type condition to also pass unparsed entries through:
```sql
AND (ep.entry_type = $X OR ep.date IS NULL)
```
Unparsed entries always appear in results; the model can read `raw_text` directly to determine type.

---

### Fix 6 — asyncpg type error caused sync to silently fail, losing saved changes (2026-04-24)

**File:** `app/entries/service.py`

**Symptom:** After adding `client_date` to the sync pipeline, edits to entries were lost on page reload. No visible error was shown to the user.

**Root cause:** `body.client_date` is a `str` (Pydantic validates JSON strings). asyncpg is strict about column types — passing a `str` for a `DATE` column raises a `DataError`, causing the entire sync transaction to fail. The `saveFile` caller in `App.jsx` catches the error with `console.error` only, so the failure was invisible to the user.

**Fix:** Added `from datetime import date as _date` to `service.py` and converted the string once before the DB transaction:
```python
client_date = _date.fromisoformat(body.client_date) if body.client_date else None
```
The converted `date` object (or `None`) is then passed as `$8` to asyncpg, which accepts it correctly for the `DATE` column.

---

### Fix 7 — Stale date inference from multi-day conversation history (2026-04-24)

**File:** `app/ai/providers.py`

**Symptom:** Asking "what were my meals yesterday?" returned data for the wrong day. The model correctly knew today's date from the system prompt but was anchoring "yesterday" to a date inferred from a prior conversation exchange that happened on a different day. After the user explicitly confirmed today's date mid-conversation, the model corrected itself.

**Root cause:** Conversation history loaded from `chat_messages` can span multiple days. A prior assistant message that said "your meals from yesterday, April 22" implicitly signals to the model that "today was April 23" at the time of that exchange — overriding or confusing the authoritative date in the system prompt.

**Fix — two parts:**

**Part 1 — Stronger system prompt wording:**
Changed the date line to explicitly declare itself authoritative and warn the model not to infer dates from history:
> "Today's date is {today}. This is authoritative — always use this date when resolving relative terms like 'today', 'yesterday', 'this week', and 'this month'. Do not infer the current date from anything in the conversation history, as prior exchanges may have occurred on different days."

**Part 2 — Day-change markers in conversation history:**
Extracted `_build_prior_messages(history_rows)` — a shared helper used by both `stream_anthropic_chat` and `stream_openai_chat`. When iterating history rows, it detects day boundaries (via `created_at`) and injects a marker pair at each crossing:
```
User:      [The following messages were sent on 2026-04-23]
Assistant: Understood.
```
This gives the model explicit temporal context for each block of prior conversation, making it clear that older exchanges happened on a different day and their date references are not current.

**Follow-up fix (2026-04-24) — UTC roll-over caused markers to show a future date:**
`created_at` timestamps are stored in UTC. A message sent late in the user's local day may have a UTC `created_at` one day ahead of the user's actual date — causing the injected marker to say "April 25" when the user's local date was April 24, making the model think the current date was April 25.

Fixed by passing `today` (derived from `client_date`) into `_build_prior_messages` and clamping any `row_date > today` to `today` before computing the marker. UTC roll-overs are now treated as belonging to the user's current day rather than the next.
