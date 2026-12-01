"""Python routes: a URL fetched, a file opened, a redirect, markup marked safe."""
import os

import requests
from flask import Flask, redirect, request
from markupsafe import Markup
from werkzeug.utils import secure_filename

app = Flask(__name__)
BASE = "/srv/files"


@app.route("/proxy")
def proxy_route():
    target = request.args.get("url")
    return requests.get(target, timeout=5).text


@app.route("/file")
def file_route():
    name = request.args.get("f")
    with open(os.path.join(BASE, name)) as fh:
        return fh.read()


@app.route("/file-safe")
def file_safe_route():
    name = secure_filename(request.args.get("f"))
    with open(os.path.join(BASE, name)) as fh:
        return fh.read()


@app.route("/next")
def next_route():
    return redirect(request.args.get("to"))


@app.route("/bio", methods=["POST"])
def bio_route():
    return Markup(request.form["bio"])
