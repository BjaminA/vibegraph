import subprocess

from flask import Flask, abort, request

app = Flask(__name__)


def allowed(req):
    return req.headers.get("X-Key") == "expected"


@app.route("/purge", methods=["POST"])
def purge():
    if not allowed(request):
        abort(403)
    subprocess.run(["rm", "-rf", "/tmp/cache"])
    return "purged"


@app.route("/report")
def report():
    return subprocess.run(["cat", "/tmp/report"], capture_output=True).stdout


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5050)
