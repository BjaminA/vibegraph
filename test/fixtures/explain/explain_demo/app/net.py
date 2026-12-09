"""The one way out to the model: every request goes through here."""
import json
import os
import urllib.request

OPENAI_URL = "https://api.openai.com/v1/chat/completions"
HEALTH_URL = "http://127.0.0.1:8080/health"


def post(body):
    """Send a chat request; the key never leaves this function."""
    req = urllib.request.Request(OPENAI_URL, data=json.dumps(body).encode("utf-8"), method="POST",
                                 headers={"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}",
                                          "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def health():
    with urllib.request.urlopen(HEALTH_URL, timeout=5) as resp:
        return resp.status == 200
