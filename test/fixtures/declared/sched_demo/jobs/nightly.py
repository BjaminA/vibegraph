#!/usr/bin/env python3
"""The nightly job."""
import argparse


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    print("nightly", a.dry_run)


if __name__ == "__main__":
    main()
