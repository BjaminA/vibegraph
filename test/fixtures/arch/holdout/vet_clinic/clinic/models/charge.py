from clinic.support.database import execute, fetch_all


def add(owner, what, pence):
    execute("INSERT INTO charges (owner, what, pence, added_on) VALUES (%s, %s, %s, current_date)", (owner, what, pence))


def for_owner(owner):
    return fetch_all("SELECT what, pence, added_on FROM charges WHERE owner = %s ORDER BY added_on", (owner,))
