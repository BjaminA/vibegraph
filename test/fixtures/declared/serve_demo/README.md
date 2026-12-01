# serve_demo

Servers the way a Python research platform starts them, none through a web
framework.

| file | how it serves | what it binds |
|---|---|---|
| `svc/model_service.py` | `HTTPServer((a.host, a.port), H).serve_forever()` | `--host` defaults to 127.0.0.1, and any other host is refused before it listens |
| `svc/embed_service.py` | the same chained form | `--host` defaults to 0.0.0.0 |
| `dashboard/run.sh` | `python3 -m http.server --bind 127.0.0.1 8050` | loopback |
| `Procfile` | `gunicorn app:app -b 0.0.0.0:8000` | every interface |

`test:exposure-py` also writes a saved host observation into a copy: a daemon
no file here starts, on every interface at port 4002.
