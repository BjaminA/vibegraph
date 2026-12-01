"""A helper called in a loop, and elsewhere just before an `if` that fetches."""
import sys

import requests


def label(x):
    return str(x).strip()


def show(items):
    label("head")
    if items:
        requests.get("https://example.com/api/items")


def fetch_one(url):
    if url:
        return requests.get(url)
    return None


def main(ids, urls):
    for i in ids:
        label(i)
    for u in urls:
        fetch_one(u)
    show(ids)


if __name__ == "__main__":
    main(sys.argv[1:], sys.argv[1:])
