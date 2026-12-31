from datetime import date

from museum.database import fetch, write


def count_in_year(year: int) -> int:
    rows = fetch("SELECT count(*) AS n FROM objects WHERE number LIKE ?", (f"{year}.%",))
    return rows[0]["n"]


def add(number: str, title: str, maker: str) -> None:
    write("INSERT INTO objects (number, title, maker, room) VALUES (?, ?, ?, 'store')", (number, title, maker))


def find(number: str) -> dict | None:
    rows = fetch("SELECT number, title, maker, room, moved_on FROM objects WHERE number = ?", (number,))
    return rows[0] if rows else None


def move(number: str, room: str, on: date) -> None:
    write("UPDATE objects SET room = ?, moved_on = ? WHERE number = ?", (room, on.isoformat(), number))


def everything() -> list[dict]:
    return fetch("SELECT number, title, maker, room FROM objects ORDER BY number")
