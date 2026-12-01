"""The WSGI app the Procfile's gunicorn serves."""


def app(environ, start_response):
    start_response("200 OK", [("Content-Type", "text/plain")])
    return [b"ok"]
