#!/usr/bin/env python3
"""An embedding service, made and served in one expression."""
import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        self.send_response(200)
        self.end_headers()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8200)
    a = ap.parse_args()
    HTTPServer((a.host, a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
