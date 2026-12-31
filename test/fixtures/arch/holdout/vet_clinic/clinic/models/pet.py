from clinic.support.database import execute, fetch_one


def add(name, species, owner, phone):
    row = fetch_one(
        "INSERT INTO pets (name, species, owner, phone) VALUES (%s, %s, %s, %s) RETURNING id",
        (name, species, owner, phone),
    )
    return row["id"]


def get(pet_id):
    return fetch_one("SELECT id, name, species, owner, phone, weight_kg FROM pets WHERE id = %s", (pet_id,))


def set_weight(pet_id, kg):
    execute("UPDATE pets SET weight_kg = %s, weighed_on = current_date WHERE id = %s", (kg, pet_id))
