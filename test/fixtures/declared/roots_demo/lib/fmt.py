"""Formatting helpers every job reaches through sys.path."""


def money(x):
    return f"{x:,.2f}"


def pct(x):
    return f"{x * 100:.1f}%"
