"""Builds the web application."""
from flask import Flask, jsonify

from clinic.routes import appointments, payments, pets, prescriptions
from clinic.support.errors import ClinicError


def create_app():
    app = Flask(__name__)
    app.register_blueprint(appointments.bp)
    app.register_blueprint(pets.bp)
    app.register_blueprint(prescriptions.bp)
    app.register_blueprint(payments.bp)
    app.register_error_handler(ClinicError, show_error)
    return app


def show_error(error):
    return jsonify({"error": str(error)}), error.status
