import pytest

from acme.api import ApiError, charge_account, get_balance, list_charges, open_account
from acme.store import Store


@pytest.fixture
def store(tmp_path):
    s = Store.load(tmp_path / "data.json")
    open_account(s, "a1", "Ana", 10_000)
    return s


def test_open_and_balance(store):
    assert get_balance(store, "a1") == {"account": "a1", "balance": 10_000}


def test_open_twice(store):
    with pytest.raises(ApiError) as e:
        open_account(store, "a1", "Bo")
    assert e.value.code == "exists"


def test_charge_is_logged(store):
    entry = charge_account(store, "a1", 1250, actor="test")
    assert entry["amount"] == 1250 and entry["balance_after"] == 8750 and entry["actor"] == "test"
    assert get_balance(store, "a1")["balance"] == 8750
    assert list_charges(store, "a1") == [entry]


def test_charge_refused(store):
    with pytest.raises(ApiError) as e:
        charge_account(store, "a1", 20_000, actor="test")
    assert e.value.code == "insufficient-funds"
    assert list_charges(store, "a1") == []


def test_unknown_account(store):
    with pytest.raises(ApiError) as e:
        charge_account(store, "nope", 100, actor="test")
    assert e.value.code == "not-found"
