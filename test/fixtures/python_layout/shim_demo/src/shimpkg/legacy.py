"""Two more shim forms: a star import, and one module's names copied in."""
from shimpkg.readers import *  # noqa: F401,F403
from shimpkg import textops as _impl

globals().update(vars(_impl))
