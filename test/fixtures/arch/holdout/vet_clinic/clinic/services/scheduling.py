from datetime import timedelta

from clinic.models import pet, slot
from clinic.services import charging
from clinic.services.opening_hours import is_open
from clinic.support import clock
from clinic.support.errors import Conflict, NotFound

SLOT = timedelta(minutes=15)
LATE_NOTICE = timedelta(hours=24)


def book(pet_id, vet, starts_at, reason, booked_by):
    if pet.get(pet_id) is None:
        raise NotFound(f"no pet {pet_id}")
    if not is_open(starts_at):
        raise Conflict("the clinic is closed then")
    if slot.taken(vet, starts_at, starts_at + SLOT):
        raise Conflict(f"{vet} is busy at {starts_at:%H:%M}")
    return slot.add(pet_id, vet, starts_at, reason, booked_by)


def cancel(slot_id):
    booked = slot.get(slot_id)
    if booked is None:
        raise NotFound(f"no appointment {slot_id}")
    slot.remove(slot_id)
    if booked["starts_at"] - clock.now() < LATE_NOTICE:
        owner = pet.get(booked["pet_id"])["owner"]
        charging.add_line(owner, "late cancellation", charging.LATE_FEE)
