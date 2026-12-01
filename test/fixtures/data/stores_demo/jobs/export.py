import json
import os

DATA_DIR = os.environ.get("DATA_DIR", "/srv/data")


def export(rows):
    path = os.path.join(DATA_DIR, "exports", "rows.json")
    with open(path, "w") as f:
        json.dump(rows, f)


if __name__ == "__main__":
    export([])
