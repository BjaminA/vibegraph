"""Reads the areas tree."""
import json
from pathlib import Path


class Areas:
    def __init__(self, root):
        self.doc = json.loads((Path(root) / "data" / "_areas.json").read_text())

    def project(self, field, value):
        return self.doc["projections"].get(field, {}).get(value)

    def resolve(self, text):
        return [n["id"] for n in self.doc["tree"] if text in n["aliases"]]

    def _index(self):
        return {}


def crafts(root):
    doc = json.loads((Path(root) / "data" / "_crafts.json").read_text())
    return [f["id"] for f in doc["families"]]


def main():
    print(crafts("."))


if __name__ == "__main__":
    main()
