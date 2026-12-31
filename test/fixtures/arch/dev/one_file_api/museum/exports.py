from flask import Blueprint

from museum.helpers import csv_response
from museum.store import objects, readings

exports = Blueprint("exports", __name__)


@exports.get("/objects.csv")
def objects_csv():
    """The whole inventory as a spreadsheet, for the insurer."""
    return csv_response(["number", "title", "maker", "room"], objects.everything())


@exports.get("/rooms/<room>/climate.csv")
def climate_csv(room):
    """A room's measurements as a spreadsheet, for the conservator."""
    return csv_response(["taken_at", "celsius", "humidity", "dew_point"], readings.history(room))
