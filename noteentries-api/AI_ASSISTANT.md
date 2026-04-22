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
