import pytest

from acme.accounts import Account, AccountNotFound
from acme.store import Store


def test_a_missing_file_is_an_empty_store(tmp_path):
    store = Store.load(tmp_path / "data.json")
    assert store.accounts == {} and store.charges == []


def test_round_trip(tmp_path):
    path = tmp_path / "data.json"
    store = Store.load(path)
    store.add(Account("a1", "Ana", 1000))
    store.charges.append({"account": "a1", "amount": 1, "balance_after": 999, "at": "t", "actor": "x"})
    store.save()
    again = Store.load(path)
    assert again.get("a1") == Account("a1", "Ana", 1000)
    assert again.charges == store.charges


def test_get_unknown(tmp_path):
    with pytest.raises(AccountNotFound):
        Store.load(tmp_path / "data.json").get("nope")


def test_add_twice(tmp_path):
    store = Store.load(tmp_path / "data.json")
    store.add(Account("a1", "Ana"))
    with pytest.raises(ValueError):
        store.add(Account("a1", "Bo"))
