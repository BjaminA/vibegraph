from museum.database import fetch, write
from museum.helpers import now_text

DAILY_LIMIT = 400


def places_left(day: str) -> int:
    rows = fetch("SELECT coalesce(sum(people), 0) AS sold FROM tickets WHERE day = ? AND refunded = 0", (day,))
    return DAILY_LIMIT - rows[0]["sold"]


def add(day: str, people: int, pence: int) -> int:
    return write(
        "INSERT INTO tickets (day, people, pence, refunded, sold_at) VALUES (?, ?, ?, 0, ?)",
        (day, people, pence, now_text()),
    )


def find(ticket_id: int) -> dict | None:
    rows = fetch("SELECT id, day, people, pence, refunded FROM tickets WHERE id = ?", (ticket_id,))
    return rows[0] if rows else None


def mark_refunded(ticket_id: int) -> None:
    write("UPDATE tickets SET refunded = 1 WHERE id = ?", (ticket_id,))
