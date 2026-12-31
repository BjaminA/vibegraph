def next_number(year: int, already: int) -> str:
    """The number painted on an object: its year of arrival, then its turn."""
    return f"{year}.{already + 1}"
