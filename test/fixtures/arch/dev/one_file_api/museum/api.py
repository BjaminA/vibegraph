"""The web API. Run with: flask --app museum.api run"""

from flask import Flask, jsonify, request

from museum.database import fetch
from museum.desk import desk
from museum.exports import exports
from museum.generated.probe_reading import ProbeReading
from museum.helpers import bad_request, clean_text, today
from museum.rules.dewpoint import dew_point
from museum.rules.limits import breaches
from museum.rules.numbering import next_number
from museum.rules.pricing import total_pence
from museum.store import objects, readings, tickets

app = Flask(__name__)
app.register_blueprint(desk)
app.register_blueprint(exports)


@app.get("/health")
def health():
    """Answers the load balancer once the database answers."""
    fetch("SELECT 1 AS ok")
    return jsonify(ok=True)


@app.get("/days/<day>/places")
def show_places(day):
    """How many visitors can still be admitted on a day."""
    return jsonify(day=day, left=tickets.places_left(day))


@app.post("/tickets")
def sell_ticket():
    """Sells one party's admission for a day."""
    body = request.get_json()
    adults, children = int(body["adults"]), int(body["children"])
    if adults + children > tickets.places_left(body["day"]):
        return bad_request("that day is full")
    pence = total_pence(adults, children)
    ticket_id = tickets.add(body["day"], adults + children, pence)
    return jsonify(id=ticket_id, pence=pence), 201


@app.post("/objects")
def add_object():
    """Records a new acquisition and gives it its number."""
    body = request.get_json()
    title = clean_text(body["title"])
    if not title:
        return bad_request("an object needs a title")
    number = next_number(today().year, objects.count_in_year(today().year))
    objects.add(number, title, clean_text(body.get("maker", "")))
    return jsonify(number=number), 201


@app.get("/objects/<number>")
def show_object(number):
    """One object's record, with where it is now."""
    record = objects.find(number)
    if record is None:
        return jsonify(error="no such object"), 404
    return jsonify(record)


@app.post("/objects/<number>/move")
def move_object(number):
    """Records that an object now stands in another room."""
    room = clean_text(request.get_json()["room"])
    if objects.find(number) is None:
        return jsonify(error="no such object"), 404
    objects.move(number, room, today())
    return "", 204


@app.post("/probes/readings")
def record_reading():
    """Stores what a room's probe measured and lists any limit it broke."""
    reading = ProbeReading.from_dict(request.get_json())
    dew = dew_point(reading.celsius, reading.humidity)
    readings.add(reading.room, reading.celsius, reading.humidity, dew)
    return jsonify(breaches=breaches(reading.celsius, reading.humidity)), 201


@app.get("/rooms/<room>/climate")
def show_climate(room):
    """The latest measurement in a room and any limit it breaks."""
    latest = readings.latest(room)
    if latest is None:
        return jsonify(error="no readings"), 404
    return jsonify(latest=latest, breaches=breaches(latest["celsius"], latest["humidity"]))
