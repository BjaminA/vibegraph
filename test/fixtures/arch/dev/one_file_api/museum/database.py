import os
import sqlite3

PATH = os.environ.get("MUSEUM_DB", "museum.db")


def fetch(sql: str, values: tuple = ()) -> list[dict]:
    """Runs a query and returns its rows as dictionaries."""
    with sqlite3.connect(PATH) as conn:
        conn.row_factory = sqlite3.Row
        return [dict(row) for row in conn.execute(sql, values).fetchall()]


def write(sql: str, values: tuple = ()) -> int:
    """Runs one statement and returns the id of the row it added."""
    with sqlite3.connect(PATH) as conn:
        return conn.execute(sql, values).lastrowid
