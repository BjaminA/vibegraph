import csv
import io
from datetime import date, datetime, timezone

from flask import Response, jsonify


def today() -> date:
    return datetime.now(timezone.utc).date()


def now_text() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def clean_text(value: str) -> str:
    """Trims a typed value and closes up runs of spaces."""
    return " ".join(value.split())


def bad_request(message: str):
    return jsonify(error=message), 400


def csv_response(columns: list[str], rows: list[dict]) -> Response:
    """Rows as a CSV download, in the order of the columns given."""
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return Response(out.getvalue(), mimetype="text/csv")
