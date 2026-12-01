"""Cleaning steps. Nothing in the code or its configuration puts etl/ on the path."""


def drop_blank(rows):
    return [r for r in rows if r]
