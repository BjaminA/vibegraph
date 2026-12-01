"""Exploration, run by hand with etl/ on the path: the code does not say so."""
import cleaning


def look(rows):
    return cleaning.drop_blank(rows)
