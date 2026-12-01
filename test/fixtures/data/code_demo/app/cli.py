#!/usr/bin/env python3
"""Builds the reports."""
import sys
from pathlib import Path

from app.records import build_reports


def main():
    build_reports(Path(sys.argv[1]))


if __name__ == "__main__":
    main()
