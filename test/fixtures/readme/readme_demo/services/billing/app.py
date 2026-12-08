"""Billing API."""
from flask import Flask, request

from store import record_charge

app = Flask(__name__)


@app.route("/charge", methods=["POST"])
def charge():
    """Take a payment and record it."""
    body = request.get_json()
    handler = getattr(record_charge, "run", None)
    record_charge(body["account"], body["amount"])
    if handler:
        handler()
    return {"ok": True}
