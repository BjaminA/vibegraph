#!/usr/bin/env python3
"""Serves the ui/ folder on this machine for local preview."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 8000), SimpleHTTPRequestHandler)
    server.serve_forever()


if __name__ == "__main__":
    main()
