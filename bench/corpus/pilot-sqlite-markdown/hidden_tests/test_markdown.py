"""Hidden tests for pilot-sqlite-markdown: run by the oracle, never shown to the agent.

Any Markdown table layout passes: cells are read by splitting on unescaped
pipes, and the separator row may use dashes and colons of any width.
"""

import re

import sqlite_utils

SEPARATOR = re.compile(r"^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$")


def cells(line):
    parts = re.split(r"(?<!\\)\|", line.strip())
    if parts and parts[0].strip() == "":
        parts = parts[1:]
    if parts and parts[-1].strip() == "":
        parts = parts[:-1]
    return [p.strip().replace("\\|", "|") for p in parts]


def table(md):
    lines = [line for line in md.splitlines() if line.strip()]
    assert len(lines) >= 2, md
    assert SEPARATOR.match(lines[1].strip()), lines[1]
    return cells(lines[0]), [cells(line) for line in lines[2:]]


def db_with_rows():
    db = sqlite_utils.Database(memory=True)
    db["dogs"].insert_all([
        {"id": 1, "name": "Cleo", "age": 5},
        {"id": 2, "name": "Pancakes", "age": None},
        {"id": 3, "name": "Bar | Baz", "age": 2},
    ], pk="id")
    return db


def test_header_separator_and_rows_in_column_order():
    header, rows = table(db_with_rows()["dogs"].to_markdown())
    assert header == ["id", "name", "age"]
    assert rows[0] == ["1", "Cleo", "5"]
    assert len(rows) == 3


def test_none_is_an_empty_cell_and_a_pipe_does_not_break_the_row():
    _, rows = table(db_with_rows()["dogs"].to_markdown())
    assert rows[1] == ["2", "Pancakes", ""]
    assert rows[2] == ["3", "Bar | Baz", "2"]


def test_limit():
    _, rows = table(db_with_rows()["dogs"].to_markdown(limit=2))
    assert [r[0] for r in rows] == ["1", "2"]
