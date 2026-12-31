from clinic.support.database import fetch_one
from clinic.support.errors import NotAllowed


def _badge(request):
    row = fetch_one("SELECT name, role FROM staff WHERE badge = %s", (request.headers.get("X-Badge", ""),))
    if row is None:
        raise NotAllowed("unknown badge")
    return row


def current_staff(request):
    """The name of the person at the desk."""
    return _badge(request)["name"]


def require_vet(request):
    who = _badge(request)
    if who["role"] != "vet":
        raise NotAllowed("only a vet may do this")
    return who["name"]
