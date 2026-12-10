"""Lists the files the site is built from."""
from pathlib import Path


def main():
    for rel in dict.fromkeys(["ui/reader-worker.js", "ui/index.html"]):
        print(Path(rel).name)


if __name__ == "__main__":
    main()
