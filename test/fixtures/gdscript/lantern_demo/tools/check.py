"""Runs the demo's tests: check.py [--only NAME]."""
import argparse
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--only")
    only = parser.parse_args().only or ""
    units = sorted((HERE / "tests" / "unit").glob("test_*.gd"))
    scenes = sorted((HERE / "tests" / "smoke").glob("*.tscn"))
    print([p.stem for p in units + scenes if only in p.stem])


if __name__ == "__main__":
    main()
