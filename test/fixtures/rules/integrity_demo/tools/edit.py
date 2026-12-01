"""Edits records. Every write under data/ should come after archive()."""
from __future__ import annotations

from pathlib import Path

from lib.store import archive
from tools.helpers import stamp

DATA = Path(__file__).resolve().parent.parent / "data"


def update(slug, text):
    p = DATA / f"{slug}.json"
    archive(p)
    p.write_text(stamp(text))


def update_sometimes(slug, text, keep):
    p = DATA / f"{slug}.json"
    if keep:
        archive(p)
    p.write_text(text)


def update_through_helper(slug, text):
    p = DATA / f"{slug}.json"
    archive(p)
    save(p, text)


def save(p: Path, text):
    p.write_text(text)


def main():
    update("a", "x")
    update_sometimes("b", "y", True)
    update_through_helper("c", "z")
    (DATA / "raw.json").write_text("{}")


if __name__ == "__main__":
    main()
