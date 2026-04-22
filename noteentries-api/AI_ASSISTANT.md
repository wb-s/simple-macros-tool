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

The value only appears in the system prompt as plain text and has no effect on queries or tool execution. A user spoofing their own date would only receive incorrect answers for themselves.

---

### Fix 3 — Recent chat history dropped on reload for users with long history (2026-04-22)

**File:** `app/ai/history.py`

**Symptom:** On page reload, recent messages disappeared for users with existing chat history. A new user with no history was unaffected. The data was confirmed present in the database.

**Root cause:** `get_history` fetched rows with `ORDER BY created_at ASC LIMIT 100`. For users with more than 100 stored rows (user + assistant + tool_call rows), the query returned the oldest 100 rows and silently discarded everything newer. tool_call rows (one saved per tool invoked) inflate the count significantly — a session with 10 exchanges using 3–5 tools each can consume 60–80 rows, exhausting the limit quickly.

**Fix:** Changed the query to `ORDER BY created_at DESC LIMIT 100`, then reversed the result before returning. The 100-row window now anchors to the most recent messages rather than the oldest. Chronological order is preserved for both the frontend display (`dbRowsToMessages`) and the model's conversation context in `providers.py`, which also calls `get_history`.
