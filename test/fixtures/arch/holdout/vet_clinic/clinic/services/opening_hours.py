from datetime import time

WEEKDAY = (time(8, 30), time(18, 30))
SATURDAY = (time(9, 0), time(13, 0))


def is_open(moment):
    """True when a visit may start at this moment."""
    if moment.weekday() == 6:
        return False
    opens, closes = SATURDAY if moment.weekday() == 5 else WEEKDAY
    return opens <= moment.time() < closes
