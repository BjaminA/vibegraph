"""The charge log kept in the store."""

from acme.billing import Charge


def record_charge(store, done: Charge, actor: str) -> dict:
    entry = {
        "account": done.account_id,
        "amount": done.amount,
        "balance_after": done.balance_after,
        "at": done.at,
        "actor": actor,
    }
    store.charges.append(entry)
    return entry


def charges_for(store, account_id: str) -> list[dict]:
    return [e for e in store.charges if e["account"] == account_id]
