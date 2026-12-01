"""Shop administration: undo the first migration, show the report query,
purge a user's sessions."""
import sqlite3
import sys
from pathlib import Path

# Shown to an operator as text; never run from here.
REPORT = Path("db/report.sql")


def report_text():
    return REPORT.read_text()


def reset(conn):
    """Drop what the first migration made."""
    conn.executescript(open("db/migrations/001_init.down.sql").read())


def purge(conn, user_id):
    """Remove a user's sessions."""
    conn.execute(f"DELETE FROM sessions WHERE user_id = {user_id}")


def discounts(conn):
    """Each order's discount (a column no migration adds)."""
    return conn.execute("SELECT id, discount FROM orders").fetchall()


def main():
    print(report_text())
    conn = sqlite3.connect("shop.db")
    purge(conn, sys.argv[1])
    print(discounts(conn))


if __name__ == "__main__":
    main()
