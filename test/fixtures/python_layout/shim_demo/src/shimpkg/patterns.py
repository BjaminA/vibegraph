"""Patterns the tools share. Synthetic fixture for test:python-shims."""
import re

SPAN_RE = re.compile(r"(\d{4})-(\d{4})")
CODES = {"north": "N", "south": "S"}
