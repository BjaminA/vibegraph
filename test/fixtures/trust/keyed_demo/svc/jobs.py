"""A Python handler: the job store is keyed by a constant while the user is known."""
from flask import Flask, request
from flask_login import current_user

app = Flask(__name__)
RESULTS = {}


@app.route("/jobs/latest")
def latest_route():
    user = current_user()
    return RESULTS.get("latest", {})
