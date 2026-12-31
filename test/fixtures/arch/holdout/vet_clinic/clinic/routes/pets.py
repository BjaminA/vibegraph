from flask import Blueprint, jsonify, request

from clinic.models import pet, prescription, slot
from clinic.support.errors import NotFound
from clinic.support.staff import current_staff

bp = Blueprint("pets", __name__)


@bp.post("/pets")
def register_pet():
    """Adds a pet and its owner's contact details."""
    current_staff(request)
    body = request.get_json()
    pet_id = pet.add(body["name"], body["species"], body["owner"], body["phone"])
    return jsonify({"id": pet_id}), 201


@bp.put("/pets/<int:pet_id>/weight")
def record_weight(pet_id):
    """Stores today's weight in kilograms."""
    current_staff(request)
    pet.set_weight(pet_id, float(request.get_json()["kg"]))
    return "", 204


@bp.get("/pets/<int:pet_id>/history")
def pet_history(pet_id):
    """The pet with its past visits and every medicine it was given."""
    current_staff(request)
    found = pet.get(pet_id)
    if found is None:
        raise NotFound(f"no pet {pet_id}")
    return jsonify({
        "pet": found,
        "visits": slot.for_pet(pet_id),
        "medicines": prescription.for_pet(pet_id),
    })
