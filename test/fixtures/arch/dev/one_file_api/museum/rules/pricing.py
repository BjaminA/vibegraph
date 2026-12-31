ADULT_PENCE = 1200
CHILD_PENCE = 500
FAMILY_PENCE = 3000
LATE_CHARGE = 0.25


def total_pence(adults: int, children: int) -> int:
    """The price for a party, using family tickets where they are cheaper."""
    families = min(adults // 2, children // 2)
    rest = (adults - families * 2) * ADULT_PENCE + (children - families * 2) * CHILD_PENCE
    return families * FAMILY_PENCE + rest


def refund_pence(paid: int, days_left: int) -> int:
    """Everything back a week ahead, a quarter kept after that, nothing on the day."""
    if days_left <= 0:
        return 0
    if days_left >= 7:
        return paid
    return round(paid * (1 - LATE_CHARGE))
