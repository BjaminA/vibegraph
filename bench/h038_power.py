#!/usr/bin/env python3
"""h038: how many runs an arm needs. Exact two-sided Fisher power, no sampling: python3 bench/h038_power.py"""
from functools import lru_cache
from math import comb


@lru_cache(None)
def fisher(a, n, b, m):
    """Two-sided p for a of n against b of m."""
    ways = lambda x: comb(n, x) * comb(m, a + b - x)
    return sum(ways(x) for x in range(max(0, a + b - m), min(n, a + b) + 1) if ways(x) <= ways(a)) / comb(n + m, a + b)


def binom(n, p):
    return [comb(n, k) * p**k * (1 - p) ** (n - k) for k in range(n + 1)]


def power(p, q, n, alpha):
    """Chance that n runs an arm show the arm breaking at p as worse than the arm breaking at q."""
    P, Q = binom(n, p), binom(n, q)
    return sum(P[a] * Q[b] for a in range(n + 1) for b in range(a) if P[a] * Q[b] > 1e-12 and fisher(a, n, b, n) <= alpha)


if __name__ == "__main__":
    for alpha in (0.05, 0.0125):
        need = [next(n for n in range(4, 99) if power(0.4, 0, n, alpha) >= t) for t in (0.8, 0.9)]
        print(f"40% against 0%, p <= {alpha}: {need[0]} runs an arm for 80% power, {need[1]} for 90%")
    print("fewest broken of 24 against 0 of 24 at 0.0125:", next(a for a in range(25) if fisher(a, 24, 0, 24) <= 0.0125))
    print(f"chance of 7 or more broken in 24 at 40%: {sum(binom(24, 0.4)[7:]):.3f}")
    for n in (24, 32, 48):
        print(f"{n} an arm, worse than 40%:", ", ".join(f"{q:.0%} {power(q, 0.4, n, 0.05):.2f}/{power(q, 0.4, n, 0.0125):.2f}" for q in (0.6, 0.7, 0.75, 0.8)), "(p 0.05/0.0125)")
    print("60% against 40%, 80% power at 0.05:", next(n for n in range(60, 200) if power(0.6, 0.4, n, 0.05) >= 0.8), "runs an arm")
