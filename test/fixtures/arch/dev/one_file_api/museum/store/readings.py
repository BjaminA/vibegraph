from museum.database import fetch, write
from museum.helpers import now_text


def add(room: str, celsius: float, humidity: float, dew: float) -> None:
    write(
        "INSERT INTO readings (room, celsius, humidity, dew_point, taken_at) VALUES (?, ?, ?, ?, ?)",
        (room, celsius, humidity, dew, now_text()),
    )


def latest(room: str) -> dict | None:
    rows = fetch(
        "SELECT celsius, humidity, dew_point, taken_at FROM readings WHERE room = ? ORDER BY taken_at DESC LIMIT 1",
        (room,),
    )
    return rows[0] if rows else None


def history(room: str) -> list[dict]:
    return fetch("SELECT taken_at, celsius, humidity, dew_point FROM readings WHERE room = ? ORDER BY taken_at", (room,))
