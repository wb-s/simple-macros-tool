import json
import anthropic
from app.ai.tools import TOOL_DEFINITIONS, execute_tool

SYSTEM_PROMPT = """You are a helpful fitness and nutrition assistant with access to the user's workout and meal logs.

When answering questions:
- Always use the available tools to fetch real data before answering. Do not guess or make up numbers.
- Start by calling get_workspaces to orient yourself, then get_notes, then get_entries for the relevant note.
- Be specific: cite actual dates, foods, calorie counts, weights, and exercise sets from the data.
- If the data doesn't contain enough information to answer, say so clearly.
- Keep responses concise and well-formatted. Use bullet points or short paragraphs.

The data you access is personal health information belonging solely to this user. Never reference or compare it with any other user's data."""


async def stream_anthropic_chat(api_key: str, user_id: str, message: str):
    """
    Async generator that yields SSE-formatted strings.

    Drives the agentic loop:
      1. Stream Claude's response, yielding text chunks as they arrive.
      2. If Claude stops to call a tool, execute it and feed results back.
      3. Repeat until Claude signals end_turn.
    """
    client = anthropic.AsyncAnthropic(api_key=api_key)
    messages = [{"role": "user", "content": message}]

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
