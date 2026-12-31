import math

from clinic.models import medicine, pet, prescription
from clinic.services import charging
from clinic.support.errors import Conflict, NotFound


def issue(pet_id, code, days, vet):
    patient = pet.get(pet_id)
    if patient is None:
        raise NotFound(f"no pet {pet_id}")
    if patient["weight_kg"] is None:
        raise Conflict("weigh the pet first")
    drug = medicine.get(code)
    units = units_needed(drug["mg_per_kg"], drug["mg_per_unit"], patient["weight_kg"], days)
    return _hand_out(patient, drug, units, vet, repeats=drug["repeats"])


def repeat(prescription_id):
    earlier = prescription.get(prescription_id)
    if earlier is None:
        raise NotFound(f"no prescription {prescription_id}")
    if earlier["repeats"] < 1:
        raise Conflict("no repeats left")
    prescription.use_repeat(prescription_id)
    patient = pet.get(earlier["pet_id"])
    return _hand_out(patient, medicine.get(earlier["code"]), earlier["units"], earlier["vet"], repeats=0)


def units_needed(mg_per_kg, mg_per_unit, weight_kg, days):
    return math.ceil(mg_per_kg * weight_kg / mg_per_unit) * days


def _hand_out(patient, drug, units, vet, repeats):
    medicine.take(drug["code"], units)
    prescription_id = prescription.add(patient["id"], drug["code"], units, vet, repeats)
    charging.add_line(patient["owner"], drug["name"], units * drug["pence_per_unit"])
    return {"id": prescription_id, "medicine": drug["name"], "units": units}
