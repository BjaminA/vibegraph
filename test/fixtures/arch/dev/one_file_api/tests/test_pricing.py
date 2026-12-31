import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from museum.rules.pricing import refund_pence, total_pence


def family_pays_less_than_four_tickets():
    assert total_pence(2, 2) == 3000


def late_refund_keeps_a_quarter():
    assert refund_pence(1200, 3) == 900


family_pays_less_than_four_tickets()
late_refund_keeps_a_quarter()
