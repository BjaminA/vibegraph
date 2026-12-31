from clinic.support.database import execute, fetch_all, fetch_one


def add(pet_id, code, units, vet, repeats):
    row = fetch_one(
        "INSERT INTO prescriptions (pet_id, code, units, vet, repeats, issued_on)"
        " VALUES (%s, %s, %s, %s, %s, current_date) RETURNING id",
        (pet_id, code, units, vet, repeats),
    )
    return row["id"]


def get(prescription_id):
    return fetch_one(
        "SELECT id, pet_id, code, units, vet, repeats FROM prescriptions WHERE id = %s", (prescription_id,)
    )


def use_repeat(prescription_id):
    execute("UPDATE prescriptions SET repeats = repeats - 1 WHERE id = %s", (prescription_id,))


def for_pet(pet_id):
    return fetch_all(
        "SELECT code, units, vet, issued_on FROM prescriptions WHERE pet_id = %s ORDER BY issued_on", (pet_id,)
    )
