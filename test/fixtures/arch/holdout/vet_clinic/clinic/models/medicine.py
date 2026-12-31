from clinic.support.database import execute, fetch_all, fetch_one
from clinic.support.errors import Conflict, NotFound


def get(code):
    row = fetch_one(
        "SELECT code, name, mg_per_kg, mg_per_unit, pence_per_unit, repeats FROM medicines WHERE code = %s", (code,)
    )
    if row is None:
        raise NotFound(f"no medicine {code}")
    return row


def take(code, units):
    """Removes units from the shelf, or refuses when too few are left."""
    row = fetch_one(
        "UPDATE medicines SET in_stock = in_stock - %s WHERE code = %s AND in_stock >= %s RETURNING in_stock",
        (units, code, units),
    )
    if row is None:
        raise Conflict(f"not enough {code} on the shelf")


def add_batch(code, units, expires):
    execute("INSERT INTO batches (code, units, expires) VALUES (%s, %s, %s)", (code, units, expires))
    execute("UPDATE medicines SET in_stock = in_stock + %s WHERE code = %s", (units, code))


def below_reorder_level():
    return fetch_all("SELECT code, name, in_stock, reorder_level FROM medicines WHERE in_stock < reorder_level")
