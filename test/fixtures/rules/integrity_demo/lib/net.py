"""The one place that talks to the network."""
import os
import urllib.request

API_URL = os.environ["API_URL"]
TIMEOUT = float(os.environ.get("TIMEOUT", "5"))


def get(path):
    with urllib.request.urlopen(API_URL + path, timeout=TIMEOUT) as r:
        return r.read()
