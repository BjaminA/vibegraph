import pytest

from acme.accounts import Account, AccountClosed
from acme.billing import InsufficientFunds, charge, check_chargeable, describe


def test_charge_debits_the_account():
    account = Account("a1", "Ana", 10_000)
    done = charge(account, 1250)
    assert account.balance == 8750
    assert (done.account_id, done.amount, done.balance_after) == ("a1", 1250, 8750)


def test_charge_refuses_more_than_the_balance():
    account = Account("a1", "Ana", 500)
    with pytest.raises(InsufficientFunds):
        charge(account, 501)
    assert account.balance == 500


def test_a_closed_account_cannot_be_charged():
    with pytest.raises(AccountClosed):
        check_chargeable(Account("a1", "Ana", 500, closed=True), 100)


def test_a_charge_is_above_zero():
    with pytest.raises(ValueError):
        check_chargeable(Account("a1", "Ana", 500), 0)


def test_describe():
    done = charge(Account("a1", "Ana", 1000), 250)
    assert describe(done) == "charged a1 2.50; balance 7.50"
