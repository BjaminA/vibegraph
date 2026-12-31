from clinic.support.database import execute, fetch_all, fetch_one


def add(pet_id, vet, starts_at, reason, booked_by):
    row = fetch_one(
        "INSERT INTO slots (pet_id, vet, starts_at, reason, booked_by) VALUES (%s, %s, %s, %s, %s) RETURNING id",
        (pet_id, vet, starts_at, reason, booked_by),
    )
    return row["id"]


def get(slot_id):
    return fetch_one("SELECT id, pet_id, vet, starts_at FROM slots WHERE id = %s", (slot_id,))


def remove(slot_id):
    execute("DELETE FROM slots WHERE id = %s", (slot_id,))


def taken(vet, start, end):
    row = fetch_one(
        "SELECT count(*) AS n FROM slots WHERE vet = %s AND starts_at >= %s AND starts_at < %s",
        (vet, start, end),
    )
    return row["n"] > 0


def on_day(day):
    return fetch_all(
        "SELECT s.id, s.vet, s.starts_at, s.reason, p.name AS pet_name, p.phone"
        " FROM slots s JOIN pets p ON p.id = s.pet_id WHERE s.starts_at::date = %s ORDER BY s.starts_at",
        (day,),
    )


def for_pet(pet_id):
    return fetch_all("SELECT vet, starts_at, reason FROM slots WHERE pet_id = %s ORDER BY starts_at", (pet_id,))
