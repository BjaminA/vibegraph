"""Request handlers. Each takes the store, changes it in memory and returns
plain data."""

from acme import billing
from acme.accounts import Account, AccountClosed, AccountNotFound
from acme.api.audit import charges_for, record_charge
from acme.api.errors import ApiError


def open_account(store, account_id: str, owner: str, balance: int = 0) -> dict:
    if not account_id or not owner:
        raise ApiError("invalid", "an account needs an id and an owner")
    if account_id in store.accounts:
        raise ApiError("exists", f"account {account_id!r} already exists")
    account = Account(account_id, owner, balance)
    store.add(account)
    return account.to_dict()


def get_balance(store, account_id: str) -> dict:
    account = _account(store, account_id)
    return {"account": account.id, "balance": account.balance}


def charge_account(store, account_id: str, amount: int, actor: str) -> dict:
    """Charge `amount` cents to the account and return the log entry."""
    account = _account(store, account_id)
    try:
        done = billing.charge(account, amount)
    except billing.InsufficientFunds as e:
        raise ApiError("insufficient-funds", str(e)) from e
    except AccountClosed as e:
        raise ApiError("closed", str(e)) from e
    except ValueError as e:
        raise ApiError("invalid", str(e)) from e
    return record_charge(store, done, actor)


def list_charges(store, account_id: str) -> list[dict]:
    _account(store, account_id)
    return charges_for(store, account_id)


def _account(store, account_id: str) -> Account:
    try:
        return store.get(account_id)
    except AccountNotFound as e:
        raise ApiError("not-found", str(e)) from None
