"""How long the machine really slept during a run.

The gap between the wall clock and the monotonic one is not enough (found
2026-12-25, in h032's Haiku screen). Under WSL the host corrects the wall clock
in steps of under a second, every half minute or so: about 2% of a run on a bad
day. Summed, that passed 30 s for every run longer than about 25 minutes, so
slow runs were discarded as `suspend` on a machine that never slept. A sleep is
ONE large jump; a correction is a small one. This samples both clocks and adds
up only the large jumps."""
from __future__ import annotations

import threading
import time

SAMPLE_S = 2.0
JUMP_S = 5.0


def slept(gaps: list, jump: float = JUMP_S) -> float:
    """Seconds asleep, from successive (wall - monotonic) readings."""
    return sum(b - a for a, b in zip(gaps, gaps[1:]) if b - a >= jump)


class SleepWatch:
    def __init__(self, sample_s: float = SAMPLE_S):
        self.sample_s, self.gaps, self._stop = sample_s, [], threading.Event()
        self._thread = threading.Thread(target=self._run, daemon=True)

    def _read(self) -> None:
        self.gaps.append(time.time() - time.monotonic())

    def _run(self) -> None:
        while not self._stop.wait(self.sample_s):
            self._read()

    def __enter__(self) -> "SleepWatch":
        self._read()
        self._thread.start()
        return self

    def __exit__(self, *exc) -> None:
        self._stop.set()
        self._thread.join()
        self._read()

    @property
    def slept_s(self) -> float:
        return slept(self.gaps)
