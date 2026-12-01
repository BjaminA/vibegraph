"""The old module name, kept working: re-exports the modules it was split into."""
from shimpkg import readers as _fetch
from shimpkg import textops as _text
from shimpkg.patterns import SPAN_RE  # noqa: F401  (re-exported)

for _m in (_fetch, _text):
    globals().update(vars(_m))
