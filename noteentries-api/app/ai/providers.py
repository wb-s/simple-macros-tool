import json
import anthropic
from app.ai.tools import TOOL_DEFINITIONS, execute_tool
from app.ai.history import get_history

SYSTEM_PROMPT = """You are a helpful fitness and nutrition assistant with access to the user's workout and meal logs.

When answering questions:
- Always use the available tools to fetch real data before answering. Do not guess or make up numbers.
- Start by calling get_workspaces to orient yourself, then get_notes, then get_entries for the relevant note.
- Be specific: cite actual dates, foods, calorie counts, weights, and exercise sets from the data.
- If the data doesn't contain enough information to answer, say so clearly.
- Keep responses concise and well-formatted. Use bullet points or short paragraphs.

The data you access is personal health information belonging solely to this user. Never reference or compare it with any other user's data."""

_MAX_TOOL_ITERATIONS = 15


async def stream_anthropic_chat(api_key: str, user_id: str, message: str):
    """
    Async generator that yields SSE-formatted strings.

    Drives the agentic loop:
      1. Load prior conversation history so the model has multi-turn context.
      2. Stream Claude's response, yielding text chunks as they arrive.
      3. If Claude stops to call a tool, execute it and feed results back.
      4. Repeat until Claude signals end_turn or the tool iteration cap is hit.
    """
    client = anthropic.AsyncAnthropic(api_key=api_key)

    # Build message list from stored history (user + assistant turns only —
    # tool_call rows are UI-display records and are not valid Anthropic message format).
    history_rows = await get_history(user_id)
    prior = [
        {"role": r["role"], "content": r["content"]}
        for r in history_rows
        if r["role"] in ("user", "assistant")
    ]
    # Ensure prior turns end with an assistant message so appending the new
    # user message never creates two consecutive user turns (can happen if a
    # previous stream crashed before the assistant response was saved).
    while prior and prior[-1]["role"] == "user":
        prior.pop()

    messages = prior + [{"role": "user", "content": message}]

    iterations = 0
    while True:
        async with client.messages.stream(
            model="claude-sonnet-4-6",
            max_tokens=4096,
            system=SYSTEM_PROMPT,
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
