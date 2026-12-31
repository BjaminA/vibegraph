from datetime import date, datetime

from flask import Blueprint, jsonify, request

from clinic.models import slot
from clinic.services import scheduling
from clinic.support.staff import current_staff

bp = Blueprint("appointments", __name__)


@bp.post("/appointments")
def book_appointment():
    """Books a pet in with a vet at a given time."""
    staff = current_staff(request)
    body = request.get_json()
    slot_id = scheduling.book(
        pet_id=body["pet"],
        vet=body["vet"],
        starts_at=datetime.fromisoformat(body["starts_at"]),
        reason=body.get("reason", "check-up"),
        booked_by=staff,
    )
    return jsonify({"id": slot_id}), 201


@bp.delete("/appointments/<int:slot_id>")
def cancel_appointment(slot_id):
    """Frees a slot. A late cancellation is charged for."""
    current_staff(request)
    scheduling.cancel(slot_id)
    return "", 204


@bp.get("/diary/<day>")
def day_diary(day):
    """Everything booked on one day, in time order."""
    current_staff(request)
    rows = slot.on_day(date.fromisoformat(day))
    return jsonify([{**row, "starts_at": row["starts_at"].isoformat()} for row in rows])
