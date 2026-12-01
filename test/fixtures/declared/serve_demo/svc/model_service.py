#!/usr/bin/env python3
"""A model behind HTTP, for this machine only."""
import argparse
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

LOOPBACK = {"127.0.0.1", "localhost", "::1"}


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        self.send_response(200)
        self.end_headers()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8100)
    a = ap.parse_args()
    if a.host not in LOOPBACK:
        print("refusing to bind a non-loopback host", file=sys.stderr)
        sys.exit(2)
    HTTPServer((a.host, a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
