"""A project helper that writes the file its parameter names."""
import json

from store.paths import DATA


def write_manifest(path, rows):
    with open(path, "w") as f:
        json.dump(rows, f)


def export_daily(rows):
    write_manifest(DATA / "exports" / "daily.json", rows)


def export_weekly(rows):
    write_manifest(DATA / "exports" / "weekly.json", rows)
