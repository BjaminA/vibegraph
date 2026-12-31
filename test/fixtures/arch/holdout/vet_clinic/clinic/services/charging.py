from clinic.models import charge
from clinic.support.errors import Conflict

LATE_FEE = 1500


def add_line(owner, what, pence):
    charge.add(owner, what, pence)


def balance(owner):
    return sum(line["pence"] for line in charge.for_owner(owner))


def pay(owner, pence, method, taken_by):
    """Records a payment as a negative line and returns what is left."""
    owed = balance(owner)
    if pence > owed:
        raise Conflict(f"only {owed} pence is owed")
    charge.add(owner, f"{method} payment, taken by {taken_by}", -pence)
    return owed - pence
