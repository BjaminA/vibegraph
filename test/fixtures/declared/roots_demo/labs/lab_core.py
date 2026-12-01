"""Shared by the checks; found through PYTHONPATH, which the launcher sets."""


def healthy(xs):
    return all(x >= 0 for x in xs)
