"""Text helpers the tests import by the name pytest's pythonpath gives them."""


def slug(s):
    return s.strip().lower().replace(" ", "-")
