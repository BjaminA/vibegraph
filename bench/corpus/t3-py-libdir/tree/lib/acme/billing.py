"""Charging an account: the checks and the debit."""

from dataclasses import dataclass
from datetime import datetime, timezone

from acme.accounts import Account, AccountClosed
from acme.money import format_amount


class InsufficientFunds(Exception):
    def __init__(self, account_id: str, balance: int, amount: int):
        super().__init__(
            f"account {account_id!r} holds {format_amount(balance)}, "
            f"less than {format_amount(amount)}"
        )
        self.account_id = account_id
        self.balance = balance
        self.amount = amount


@dataclass(frozen=True)
class Charge:
    account_id: str
    amount: int
    balance_after: int
    at: str


def check_chargeable(account: Account, amount: int) -> None:
    """Raise when `account` cannot be charged `amount` cents."""
    if amount <= 0:
        raise ValueError(f"a charge must be above zero, not {amount}")
    if account.closed:
        raise AccountClosed(account.id)
    if account.balance < amount:
        raise InsufficientFunds(account.id, account.balance, amount)


def charge(account: Account, amount: int) -> Charge:
    """Debit `amount` cents from `account` and return the charge."""
    check_chargeable(account, amount)
    account.balance -= amount
    return Charge(account.id, amount, account.balance, _now())


def describe(done: Charge) -> str:
    return f"charged {done.account_id} {format_amount(done.amount)}; balance {format_amount(done.balance_after)}"


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")
