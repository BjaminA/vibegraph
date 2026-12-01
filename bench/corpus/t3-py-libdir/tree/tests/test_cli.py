import io

import pytest

from acme.cli import main
from acme.store import Store


def run(data, *argv):
    out = io.StringIO()
    code = main(["--data", str(data), *argv], out=out)
    return code, out.getvalue()


@pytest.fixture
def data(tmp_path):
    path = tmp_path / "data.json"
    assert run(path, "open", "a1", "--owner", "Ana", "--balance", "100")[0] == 0
    return path


def test_open_saves(data):
    assert Store.load(data).get("a1").balance == 10_000


def test_balance(data):
    assert run(data, "balance", "a1") == (0, "a1 100.00\n")


def test_list(data):
    run(data, "open", "b2", "--owner", "Bo")
    assert run(data, "list") == (0, "a1 Ana 100.00\nb2 Bo 0.00\n")


def test_unknown_account(data, capsys):
    assert run(data, "balance", "nope")[0] == 1
    assert "no account" in capsys.readouterr().err


def test_history_is_empty(data):
    assert run(data, "history", "a1") == (0, "")


def test_bad_opening_balance(tmp_path):
    assert run(tmp_path / "data.json", "open", "a1", "--owner", "Ana", "--balance", "x")[0] == 1
