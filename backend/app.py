"""Flask application entry point for Sidewalk AI Hazard & Accessibility Backend."""

from __future__ import annotations

from flask import Flask, jsonify, render_template, request, send_from_directory
from flask_cors import CORS

from config import Config
from database import init_db, remove_session
from routes.detect import detect_bp
from routes.hazards import hazards_bp
from routes.navigation import navigation_bp


def create_app(config_object=None) -> Flask:
    """Create and configure the Flask backend application."""
    app = Flask(__name__, template_folder="templates", static_folder="static")
    app.config.from_object(config_object or Config)
    app.config.setdefault("MAX_CONTENT_LENGTH", 8 * 1024 * 1024)

    CORS(
        app,
        resources={r"/api/*": {"origins": app.config.get("CORS_ORIGINS", "*")}},
    )

    init_db(app.config["SQLALCHEMY_DATABASE_URI"])
    app.teardown_appcontext(remove_session)

    app.register_blueprint(hazards_bp)
    app.register_blueprint(navigation_bp)
    app.register_blueprint(detect_bp)

    @app.route("/", methods=["GET"])
    @app.route("/map", methods=["GET"])
    def accessibility_map():
        """Serve the interactive Leaflet.js / OpenStreetMap accessibility map."""
        return render_template("map.html", embedded=request.args.get("embed") == "1")

    @app.route("/uploads/<path:filename>", methods=["GET"])
    def uploaded_hazard_photo(filename):
        return send_from_directory(app.config["UPLOAD_FOLDER"], filename, max_age=3600)

    @app.errorhandler(400)
    def handle_bad_request(err):
        return jsonify({"error": "Bad request."}), 400

    @app.errorhandler(404)
    def handle_not_found(err):
        return jsonify({"error": "Requested resource not found."}), 404

    @app.errorhandler(405)
    def handle_method_not_allowed(err):
        return jsonify({"error": "HTTP method not allowed on this endpoint."}), 405

    @app.errorhandler(500)
    def handle_server_error(err):
        return jsonify({"error": "Internal server error."}), 500

    return app


if __name__ == "__main__":
    application = create_app()
    application.run(
        host=application.config["HOST"],
        port=application.config["PORT"],
        debug=application.config["DEBUG"],
    )

