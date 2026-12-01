"""Runs where the deployment puts an evaluation kit on the path; no package of that name is installed here."""
import evalkit


def score(xs):
    return evalkit.score(xs)
