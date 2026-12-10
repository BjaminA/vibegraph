#!/usr/bin/env python3
"""Pulls the company register and the open sanctions list."""
import json
import urllib.request

from net import urlopen

REGISTER_URL = "https://api.company-information.service.gov.uk/search/companies"
SANCTIONS_URL = "https://data.opensanctions.org/datasets/latest/default/index.json"


def companies(query):
    req = urllib.request.Request(f"{REGISTER_URL}?q={query}", headers={"Accept": "application/json"})
    with urlopen(req) as resp:
        return json.load(resp)


def sanctions():
    with urlopen(urllib.request.Request(SANCTIONS_URL)) as resp:
        return json.load(resp)


def main():
    print(len(companies("acme")), len(sanctions()))


if __name__ == "__main__":
    main()
