"""A test imports the tool it tests: allowed by allowTests."""
from tools.edit import update


def test_update():
    update("t", "x")
