"""Classify a record: the reply is bound to a JSON schema."""
import json

VERDICT_SCHEMA = {"name": "verdict", "strict": True,
                  "schema": {"type": "object", "properties": {"label": {"type": "string"}}}}


def classify(record, post, model="gpt-5-mini"):
    body = {"model": model,
            "messages": [{"role": "system", "content": "Label the record."},
                         {"role": "user", "content": record["text"]}],
            "response_format": {"type": "json_schema", "json_schema": {"name": "verdict", "schema": VERDICT_SCHEMA["schema"]}}}
    resp = post(body)
    answer = json.loads(resp["choices"][0]["message"]["content"])
    return guard(answer)


def guard(answer):
    """Only a label the taxonomy allows is kept."""
    return answer if answer.get("label") in ("a", "b") else {"label": "unknown"}
