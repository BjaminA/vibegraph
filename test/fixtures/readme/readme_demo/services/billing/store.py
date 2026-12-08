"""The one writer of charges."""
import sqlite3


def record_charge(account, amount):
    """Insert one charge row."""
    conn = sqlite3.connect("billing.db")
    conn.execute("INSERT INTO charges (account, amount) VALUES (?, ?)", (account, amount))
    conn.commit()
