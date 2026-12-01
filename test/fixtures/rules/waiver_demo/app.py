"""Two callers: one goes through the store, one bypasses it on purpose."""
from store import get_user, raw_query


def profile(uid):
    return get_user(uid)


def health():
    # the library's documented health probe has no store helper; pinned by tests/test_health.py
    return raw_query("select 1")
