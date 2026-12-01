"""Backtest pairs: imports its own package by the name a root gives it."""
from pairs import stats as PS


def run(xs):
    return PS.zscore(xs)
