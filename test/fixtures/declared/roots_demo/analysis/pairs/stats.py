"""Statistics for pairs."""


def zscore(xs):
    m = sum(xs) / len(xs)
    return [x - m for x in xs]
