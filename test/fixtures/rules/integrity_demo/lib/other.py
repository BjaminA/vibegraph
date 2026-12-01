"""Imports the optional dependency at module level, and goes to the network itself."""
import urllib.request

import yaml


def parse(text):
    return yaml.safe_load(text)


def fetch_direct(url):
    return urllib.request.urlopen(url).read()
