"""The one module that runs raw queries; everything else goes through it."""


def raw_query(sql):
    return {"sql": sql}


def get_user(uid):
    return raw_query(f"select * from users where id = {int(uid)}")
