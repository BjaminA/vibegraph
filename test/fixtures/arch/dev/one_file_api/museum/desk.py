from datetime import date

from flask import Blueprint, jsonify

from museum.helpers import bad_request, today
from museum.rules.pricing import refund_pence
from museum.store import tickets

desk = Blueprint("desk", __name__)


@desk.post("/tickets/<int:ticket_id>/refund")
def refund_ticket(ticket_id):
    """Gives back what a party paid, less the late charge."""
    ticket = tickets.find(ticket_id)
    if ticket is None or ticket["refunded"]:
        return bad_request("nothing to refund")
    days_left = (date.fromisoformat(ticket["day"]) - today()).days
    pence = refund_pence(ticket["pence"], days_left)
    tickets.mark_refunded(ticket_id)
    return jsonify(pence=pence)
