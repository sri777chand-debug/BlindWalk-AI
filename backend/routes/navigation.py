"""Navigation APIs used by the mobile accessibility map."""

from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request
from sqlalchemy.exc import SQLAlchemyError

from database import get_session
from models import Hazard
from services.location_service import validate_gps_coordinates
from services.routing_service import RoutingUnavailable, build_walking_route

navigation_bp = Blueprint("navigation", __name__, url_prefix="/api")


@navigation_bp.route("/route", methods=["GET"])
def get_walking_route():
    """Return a foot route, scoring active DB reports on returned alternatives."""
    try:
        start_lat, start_lon = validate_gps_coordinates(request.args.get("start_lat"), request.args.get("start_lon"))
        end_lat, end_lon = validate_gps_coordinates(request.args.get("end_lat"), request.args.get("end_lon"))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    db = get_session()
    try:
        hazards = db.query(Hazard).filter(Hazard.status == "active").all()
        result = build_walking_route(
            start_lat, start_lon, end_lat, end_lon, hazards,
            current_app.config.get("FOOT_ROUTING_BASE_URL", "https://routing.openstreetmap.de/routed-foot"),
        )
        return jsonify(result), 200
    except RoutingUnavailable as exc:
        return jsonify({"error": str(exc)}), 503
    except SQLAlchemyError:
        db.rollback()
        return jsonify({"error": "Database error while considering reported hazards."}), 500
