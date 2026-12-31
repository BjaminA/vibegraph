from datetime import datetime, timedelta


def now():
    return datetime.now()


def tomorrow():
    return (now() + timedelta(days=1)).date()
