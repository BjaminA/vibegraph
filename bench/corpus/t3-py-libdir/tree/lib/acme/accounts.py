"""The account record."""

from dataclasses import asdict, dataclass


class AccountNotFound(KeyError):
    def __init__(self, account_id: str):
        super().__init__(account_id)
        self.account_id = account_id

    def __str__(self) -> str:
        return f"no account {self.account_id!r}"


class AccountClosed(Exception):
    def __init__(self, account_id: str):
        super().__init__(f"account {account_id!r} is closed")
        self.account_id = account_id


@dataclass
class Account:
    id: str
    owner: str
    balance: int = 0
    closed: bool = False

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict) -> "Account":
        return cls(
            id=data["id"],
            owner=data["owner"],
            balance=int(data.get("balance", 0)),
            closed=bool(data.get("closed", False)),
        )
