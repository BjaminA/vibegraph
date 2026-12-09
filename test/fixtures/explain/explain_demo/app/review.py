"""Review a verdict: the reply is forced through one tool."""
import json

TOOL_NAME = "record_verdict"


def tool():
    return {"type": "function", "function": {"name": TOOL_NAME, "parameters": {"type": "object"}}}


def review(verdict, post, model="gpt-5-mini"):
    body = {"model": model, "messages": [{"role": "user", "content": json.dumps(verdict)}],
            "tools": [tool()],
            "tool_choice": {"type": "function", "function": {"name": TOOL_NAME}}}
    data = post(body)
    call = data["choices"][0]["message"]["tool_calls"][0]["function"]
    return json.loads(call["arguments"])
