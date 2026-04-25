import json
import anthropic
import openai
from datetime import date as _date
from app.ai.tools import TOOL_DEFINITIONS, OPENAI_TOOL_DEFINITIONS, execute_tool
from app.ai.history import get_history

def build_system_prompt(client_date: str | None = None) -> str:
    today = client_date or _date.today().isoformat()
    return f"""You are a helpful fitness and nutrition assistant with access to the user's workout and meal logs.

Today's date is {today}. This is authoritative — always use this date when resolving relative terms like "today", "yesterday", "this week", and "this month". Do not infer the current date from anything in the conversation history, as prior exchanges may have occurred on different days.

When answering questions:
- Always use the available tools to fetch real data before answering. Do not guess or make up numbers.
- For date or time-range questions, call get_entries_by_date_range directly — workspace_id is optional and can be omitted to search all workspaces at once.
- If you need to look up a specific note, call get_workspaces first to get workspace IDs, then get_notes. Never guess or invent UUIDs — they must come from tool responses.
- Be specific: cite actual dates, foods, calorie counts, weights, and exercise sets from the data.
- If the data doesn't contain enough information to answer, say so clearly.
- Keep responses concise and well-formatted. Use bullet points or short paragraphs.

The data you access is personal health information belonging solely to this user. Never reference or compare it with any other user's data."""


def _build_prior_messages(history_rows: list[dict], today: _date | None = None) -> list[dict]:
    """
    Convert stored history rows into a message list, injecting a date-change
    marker whenever the conversation crosses a day boundary. This prevents the
    model from inferring the current date from stale references in older turns.

    today is the user's local date (from client_date). Any message whose UTC
    created_at date is >= today is clamped to today — this prevents UTC
    roll-overs from injecting a marker one day in the future.
    """
    prior: list[dict] = []
    last_date: _date | None = None

    for row in history_rows:
        if row["role"] not in ("user", "assistant"):
            continue

        row_date: _date | None = None
        created_at = row.get("created_at")
        if created_at is not None:
            try:
                row_date = created_at.date() if hasattr(created_at, "date") else _date.fromisoformat(str(created_at)[:10])
            except (ValueError, AttributeError):
                pass

        # Clamp to today so UTC timestamps that have rolled over to tomorrow
        # are treated as "today" rather than injecting a future-date marker.
        if row_date and today and row_date > today:
            row_date = today

        if row_date and row_date != last_date:
            if prior:  # don't insert a marker before the very first message
                marker = f"[The following messages were sent on {row_date.isoformat()}]"
                prior.append({"role": "user", "content": marker})
                prior.append({"role": "assistant", "content": "Understood."})
            last_date = row_date

        prior.append({"role": row["role"], "content": row["content"]})

    # Ensure prior turns end with an assistant message so appending the new
    # user message never creates two consecutive user turns.
    while prior and prior[-1]["role"] == "user":
        prior.pop()

    return prior

_MAX_TOOL_ITERATIONS = 15


async def stream_anthropic_chat(api_key: str, user_id: str, message: str, client_date: str | None = None):
    """
    Async generator that yields SSE-formatted strings.

    Drives the agentic loop:
      1. Load prior conversation history so the model has multi-turn context.
      2. Stream Claude's response, yielding text chunks as they arrive.
      3. If Claude stops to call a tool, execute it and feed results back.
      4. Repeat until Claude signals end_turn or the tool iteration cap is hit.
    """
    client = anthropic.AsyncAnthropic(api_key=api_key)

    # Build message list from stored history, with day-change markers injected
    # at date boundaries to prevent stale date inference across sessions.
    history_rows = await get_history(user_id)
    today = _date.fromisoformat(client_date) if client_date else _date.today()
    prior = _build_prior_messages(history_rows, today)
    messages = prior + [{"role": "user", "content": message}]

    iterations = 0
    while True:
        async with client.messages.stream(
            model="claude-sonnet-4-6",
            max_tokens=4096,
            system=build_system_prompt(client_date),
            messages=messages,
            tools=TOOL_DEFINITIONS,
        ) as stream:
            async for text in stream.text_stream:
                yield f"data: {json.dumps({'type': 'text', 'content': text})}\n\n"
            final = await stream.get_final_message()

        if final.stop_reason != "tool_use":
            break

        iterations += 1
        if iterations >= _MAX_TOOL_ITERATIONS:
            yield f"data: {json.dumps({'type': 'text', 'content': ' [tool call limit reached]'})}\n\n"
            break

        # Append the full assistant turn (may include both text and tool_use blocks)
        messages.append({"role": "assistant", "content": final.content})

        # Execute each tool call and collect results
        tool_results = []
        for block in final.content:
            if block.type != "tool_use":
                continue
            yield f"data: {json.dumps({'type': 'tool_call', 'tool': block.name})}\n\n"
            result = await execute_tool(user_id, block.name, block.input)
            tool_results.append({
                "type": "tool_result",
                "tool_use_id": block.id,
                "content": json.dumps(result),
            })

        messages.append({"role": "user", "content": tool_results})

    yield "data: [DONE]\n\n"


async def stream_openai_chat(api_key: str, user_id: str, message: str, client_date: str | None = None):
    """
    Async generator that yields SSE-formatted strings using the OpenAI API.

    Same agentic loop as stream_anthropic_chat but adapted for OpenAI's message
    format: system message goes in the messages array, tool results use role "tool",
    and tool call arguments are accumulated across streaming delta chunks.
    """
    client = openai.AsyncOpenAI(api_key=api_key)

    history_rows = await get_history(user_id)
    today = _date.fromisoformat(client_date) if client_date else _date.today()
    prior = _build_prior_messages(history_rows, today)
    messages = [{"role": "system", "content": build_system_prompt(client_date)}] + prior + [{"role": "user", "content": message}]

    iterations = 0
    while True:
        stream = await client.chat.completions.create(
            model="gpt-4o",
            max_tokens=4096,
            messages=messages,
            tools=OPENAI_TOOL_DEFINITIONS,
            stream=True,
        )

        finish_reason = None
        accumulated_text: list[str] = []
        tool_calls_acc: dict[int, dict] = {}  # index -> {id, name, arguments}

        async for chunk in stream:
            choice = chunk.choices[0]
            delta = choice.delta

            if delta.content:
                accumulated_text.append(delta.content)
                yield f"data: {json.dumps({'type': 'text', 'content': delta.content})}\n\n"

            if delta.tool_calls:
                for tc_delta in delta.tool_calls:
                    idx = tc_delta.index
                    if idx not in tool_calls_acc:
                        tool_calls_acc[idx] = {
                            "id": tc_delta.id,
                            "name": tc_delta.function.name if tc_delta.function else "",
                            "arguments": "",
                        }
                    if tc_delta.function and tc_delta.function.arguments:
                        tool_calls_acc[idx]["arguments"] += tc_delta.function.arguments

            if choice.finish_reason:
                finish_reason = choice.finish_reason

        if finish_reason != "tool_calls":
            break

        iterations += 1
        if iterations >= _MAX_TOOL_ITERATIONS:
            yield f"data: {json.dumps({'type': 'text', 'content': ' [tool call limit reached]'})}\n\n"
            break

        tool_calls_list = [
            {
                "id": tool_calls_acc[i]["id"],
                "type": "function",
                "function": {
                    "name": tool_calls_acc[i]["name"],
                    "arguments": tool_calls_acc[i]["arguments"],
                },
            }
            for i in sorted(tool_calls_acc.keys())
        ]

        messages.append({
            "role": "assistant",
            "content": "".join(accumulated_text) or None,
            "tool_calls": tool_calls_list,
        })

        for tc in tool_calls_list:
            tool_name = tc["function"]["name"]
            try:
                tool_input = json.loads(tc["function"]["arguments"])
            except json.JSONDecodeError:
                tool_input = {}
            yield f"data: {json.dumps({'type': 'tool_call', 'tool': tool_name})}\n\n"
            result = await execute_tool(user_id, tool_name, tool_input)
            messages.append({
                "role": "tool",
                "tool_call_id": tc["id"],
                "content": json.dumps(result),
            })

    yield "data: [DONE]\n\n"
