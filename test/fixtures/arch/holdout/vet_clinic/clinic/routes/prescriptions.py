from flask import Blueprint, jsonify, request

from clinic.models import medicine
from clinic.services import dispensing
from clinic.support.staff import current_staff, require_vet

bp = Blueprint("prescriptions", __name__)


@bp.post("/prescriptions")
def issue_prescription():
    """A vet prescribes a medicine; the dose follows the pet's weight."""
    vet = require_vet(request)
    body = request.get_json()
    issued = dispensing.issue(body["pet"], body["medicine"], int(body["days"]), vet)
    return jsonify(issued), 201


@bp.post("/prescriptions/<int:prescription_id>/repeat")
def repeat_prescription(prescription_id):
    """Gives out the same medicine again while repeats remain."""
    current_staff(request)
    return jsonify(dispensing.repeat(prescription_id)), 201


@bp.post("/medicines/<code>/deliveries")
def receive_delivery(code):
    """Adds a supplier's delivery to the shelf."""
    current_staff(request)
    body = request.get_json()
    medicine.add_batch(code, int(body["units"]), body["expires"])
    return "", 204


@bp.get("/medicines/low")
def low_medicines():
    """Medicines with fewer units left than their reorder level."""
    current_staff(request)
    return jsonify(medicine.below_reorder_level())
