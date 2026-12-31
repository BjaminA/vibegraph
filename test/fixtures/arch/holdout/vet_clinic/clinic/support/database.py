import os

import psycopg
from psycopg.rows import dict_row

DSN = os.environ.get("CLINIC_DSN", "postgresql://localhost/clinic")


def _run(sql, values):
    with psycopg.connect(DSN, row_factory=dict_row) as conn:
        cursor = conn.execute(sql, values)
        return cursor.fetchall() if cursor.description else []


def fetch_all(sql, values=()):
    return _run(sql, values)


def fetch_one(sql, values=()):
    rows = _run(sql, values)
    return rows[0] if rows else None


def execute(sql, values=()):
    _run(sql, values)
