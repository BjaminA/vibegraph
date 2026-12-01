"""Orders, in Python: every way a statement reaches a driver."""
from sqlalchemy import text

LIST_ORDERS = """
    SELECT o.id, o.total, c.name
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
    WHERE o.customer_id = ? AND o.status <> 'cancelled'
    ORDER BY o.created_at DESC
"""


def list_orders(conn, customer_id):
    return conn.execute(LIST_ORDERS, (customer_id,)).fetchall()


def add_order(conn, customer_id, total):
    conn.execute("INSERT INTO orders (customer_id, total) VALUES (?, ?)", (customer_id, total))


def drop_sessions(cur, user_id):
    cur.execute(f"DELETE FROM sessions WHERE user_id = {user_id}")


def rename(cur, name, user_id):
    cur.execute("UPDATE users SET name = '%s' WHERE id = %d" % (name, user_id))


def row_of(cur, table, row_id):
    cur.execute("SELECT * FROM " + table + " WHERE id = %s", (row_id,))


def find_user(session, user_id):
    return session.execute(text("SELECT id, email FROM users WHERE id = :uid"), {"uid": user_id}).first()


def fail():
    raise ValueError("Update failed: retry")
