from flask import Blueprint, jsonify, request

from clinic.models import charge
from clinic.services import charging
from clinic.support.staff import current_staff

bp = Blueprint("payments", __name__)


@bp.get("/owners/<owner>/balance")
def show_balance(owner):
    """What an owner still owes, with the lines that make it up."""
    current_staff(request)
    return jsonify({"owed": charging.balance(owner), "lines": charge.for_owner(owner)})


@bp.post("/owners/<owner>/payments")
def take_payment(owner):
    """Records a card or cash payment against what is owed."""
    staff = current_staff(request)
    body = request.get_json()
    left = charging.pay(owner, int(body["pence"]), body["method"], staff)
    return jsonify({"owed": left}), 201
