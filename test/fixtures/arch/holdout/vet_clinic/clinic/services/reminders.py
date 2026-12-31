import os

import requests

from clinic.models import slot

SMS_URL = os.environ.get("SMS_URL", "http://localhost:9900/messages")


def remind(day):
    """Texts every owner with a visit on this day. Returns how many were sent."""
    sent = 0
    for visit in slot.on_day(day):
        text = f"{visit['pet_name']} is due to see {visit['vet']} at {visit['starts_at']:%H:%M} tomorrow."
        reply = requests.post(SMS_URL, json={"to": visit["phone"], "text": text}, timeout=10)
        sent += reply.ok
    return sent
