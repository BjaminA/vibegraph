"""A Flask app on every interface: one route behind login, one not."""
import os

from flask import Flask
from flask_login import login_required

app = Flask(__name__)


@app.route("/report")
@login_required
def report_route():
    return os.popen("make report").read()


@app.route("/purge", methods=["POST"])
def purge_route():
    os.system("purge --all")
    return "ok"


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
