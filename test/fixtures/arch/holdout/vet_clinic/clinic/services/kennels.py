from datetime import timedelta

RUNS = {"small": 8, "large": 4}


def nights(arrives, leaves):
    return [arrives + timedelta(days=n) for n in range((leaves - arrives).days)]


def free_runs(size, stays, arrives, leaves):
    """How many kennel runs of a size are free for every night of a stay."""
    busiest = 0
    for night in nights(arrives, leaves):
        full = sum(1 for s in stays if s["size"] == size and s["arrives"] <= night < s["leaves"])
        busiest = max(busiest, full)
    return RUNS[size] - busiest
