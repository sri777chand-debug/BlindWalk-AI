"""Configuration settings for the Sidewalk AI Flask backend."""

from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent


class Config:
    """Base application configuration."""

    DEBUG = os.environ.get("FLASK_DEBUG", "false").lower() == "true"
    TESTING = False

    # SQLite database path (hazards.db inside backend/ by default)
    DATABASE_PATH = BASE_DIR / "hazards.db"
    SQLALCHEMY_DATABASE_URI = os.environ.get(
        "HAZARDS_DATABASE_URL",
        f"sqlite:///{DATABASE_PATH.as_posix()}",
    )
    UPLOAD_FOLDER = Path(os.environ.get("HAZARD_UPLOAD_FOLDER", BASE_DIR / "uploads"))
    MAX_CONTENT_LENGTH = 8 * 1024 * 1024
    ALLOWED_PHOTO_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
    FOOT_ROUTING_BASE_URL = os.environ.get(
        "FOOT_ROUTING_BASE_URL", "https://routing.openstreetmap.de/routed-foot"
    )

    # Server binding: 0.0.0.0 allows Android devices on the same Wi-Fi LAN to connect
    HOST = os.environ.get("BACKEND_HOST", "0.0.0.0")
    PORT = int(os.environ.get("BACKEND_PORT", "5000"))

    # Comma-separated CORS origins ('*' allowed for local prototype development)
    CORS_ORIGINS = os.environ.get("CORS_ORIGINS", "*")

    # Admin token required for DELETE /api/hazards/<id>
    # Set SIDEWALK_ADMIN_KEY in environment for production use.
    ADMIN_API_KEY = os.environ.get("SIDEWALK_ADMIN_KEY", "dev-admin-key-change-me")

    # Nearby search defaults
    DEFAULT_RADIUS_METERS = 500.0
    MAX_RADIUS_METERS = 25000.0

    # Duplicate report suppression window (same hazard type within radius & time)
    DUPLICATE_RADIUS_METERS = 15.0
    DUPLICATE_WINDOW_SECONDS = 600  # 10 minutes

    # Canonical sidewalk hazard categories
    ALLOWED_HAZARD_TYPES = {
        "open_manhole",
        "broken_sidewalk",
        "construction_barrier",
        "parked_two_wheeler",
        "parked_motorcycle_scooter",
        "roadside_obstacle",
        "pedestrian_path_obstacle",
        "other_obstacle",
    }

    # Map common YOLO/mobile labels into canonical backend hazard categories
    HAZARD_TYPE_ALIASES = {
        "motorcycle": "parked_two_wheeler",
        "parked_motorcycle": "parked_two_wheeler",
        "scooter": "parked_two_wheeler",
        "bicycle": "parked_two_wheeler",
        "person": "pedestrian_path_obstacle",
        "pedestrian": "pedestrian_path_obstacle",
        "dog": "pedestrian_path_obstacle",
        "backpack": "pedestrian_path_obstacle",
        "suitcase": "pedestrian_path_obstacle",
        "umbrella": "pedestrian_path_obstacle",
        "handbag": "pedestrian_path_obstacle",
        "skateboard": "pedestrian_path_obstacle",
        "bench": "roadside_obstacle",
        "fire hydrant": "roadside_obstacle",
        "stop sign": "roadside_obstacle",
        "parking meter": "roadside_obstacle",
        "chair": "roadside_obstacle",
        "potted plant": "roadside_obstacle",
        "car": "roadside_obstacle",
        "bus": "roadside_obstacle",
        "truck": "roadside_obstacle",
        "obstacle": "other_obstacle",
    }


class TestingConfig(Config):
    """Test configuration using isolated database and explicit test admin token."""

    TESTING = True
    ADMIN_API_KEY = "test-admin-secret"

