"""The data file: every account and the charge log, as one JSON document."""

import json
import os
from pathlib import Path

from acme.accounts import Account, AccountNotFound

DEFAULT_PATH = "acme.json"


class Store:
    def __init__(self, path, accounts=None, charges=None):
        self.path = Path(path)
        self.accounts: dict[str, Account] = accounts or {}
        self.charges: list[dict] = charges or []

    @classmethod
    def load(cls, path) -> "Store":
        path = Path(path)
        if not path.exists():
            return cls(path)
        data = json.loads(path.read_text(encoding="utf-8"))
        accounts = {a["id"]: Account.from_dict(a) for a in data.get("accounts", [])}
        return cls(path, accounts, list(data.get("charges", [])))

    def save(self) -> None:
        data = {
            "accounts": [a.to_dict() for a in sorted(self.accounts.values(), key=lambda a: a.id)],
            "charges": self.charges,
        }
        tmp = self.path.with_name(self.path.name + ".tmp")
        tmp.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
        os.replace(tmp, self.path)

    def get(self, account_id: str) -> Account:
        try:
            return self.accounts[account_id]
        except KeyError:
            raise AccountNotFound(account_id) from None

    def add(self, account: Account) -> None:
        if account.id in self.accounts:
            raise ValueError(f"account {account.id!r} already exists")
        self.accounts[account.id] = account
