"""Amounts are whole cents everywhere inside the package."""

from decimal import Decimal, InvalidOperation


class AmountError(ValueError):
    """Text that is not an amount this package accepts."""


def parse_amount(text: str, allow_zero: bool = False) -> int:
    """`"12.50"` -> 1250. At most two decimal places, and above zero unless
    `allow_zero` is set."""
    try:
        value = Decimal(str(text).strip())
    except InvalidOperation:
        raise AmountError(f"not an amount: {text!r}") from None
    if not value.is_finite():
        raise AmountError(f"not an amount: {text!r}")
    cents = value * 100
    if cents != cents.to_integral_value():
        raise AmountError(f"more than two decimal places: {text!r}")
    if cents < 0 or (cents == 0 and not allow_zero):
        raise AmountError(f"not above zero: {text!r}")
    return int(cents)


def format_amount(cents: int) -> str:
    """1250 -> `"12.50"`."""
    sign = "-" if cents < 0 else ""
    cents = abs(cents)
    return f"{sign}{cents // 100}.{cents % 100:02d}"
