"""End-to-end integration tests connecting AI/ML (sidewalk_ai) + Flask Backend + SQLite + Map."""

from __future__ import annotations

import base64
from pathlib import Path
import sys

import pytest

ultralytics = pytest.importorskip(
    "ultralytics",
    reason="YOLO end-to-end tests require the optional sidewalk_ai dependencies.",
)

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import create_app
from config import TestingConfig


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "integration_hazards.db"

    class IsolatedIntegrationConfig(TestingConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{db_file.as_posix()}"

    app = create_app(IsolatedIntegrationConfig)
    with app.test_client() as test_client:
        yield test_client


def test_ai_model_loading_and_frame_detection_to_sqlite_and_map(client):
    # 1. Verify AI model loads cleanly via /api/detect/status?load=true
    status_resp = client.get("/api/detect/status?load=true")
    assert status_resp.status_code == 200
    status_data = status_resp.get_json()
    assert status_data["loaded"] is True
    assert status_data["num_classes"] >= 6

    # 2. Run detection on a real street image via multipart upload (simulating camera snapshot)
    bus_img = Path(ultralytics.__file__).parent / "assets" / "bus.jpg"
    assert bus_img.exists()

    with open(bus_img, "rb") as img_f:
        detect_resp = client.post(
            "/api/detect",
            data={"image": (img_f, "bus.jpg")},
            content_type="multipart/form-data",
        )
    assert detect_resp.status_code == 200
    detect_json = detect_resp.get_json()
    assert detect_json["count"] >= 2
    assert detect_json["frame_width"] > 0
    assert detect_json["frame_height"] > 0

    first = detect_json["detections"][0]
    assert first["direction"] in {"LEFT", "CENTRE", "RIGHT"}
    assert first["proximity"] in {"NEAR", "MEDIUM", "FAR", "UNKNOWN"}
    assert first["warningStatus"] in {"CRITICAL", "WARNING", "CAUTION"}
    assert len(first["bbox"]) == 4

    # 3. Also test base64 JSON detection path
    b64_img = base64.b64encode(bus_img.read_bytes()).decode("ascii")
    b64_resp = client.post("/api/detect", json={"image_base64": b64_img})
    assert b64_resp.status_code == 200
    assert b64_resp.get_json()["count"] >= 2

    # 4. Submit detected hazard + GPS coordinates to SQLite via /api/hazards
    submit_resp = client.post(
        "/api/hazards",
        json={
            "hazard_type": first["hazard_type"],
            "latitude": 12.9716,
            "longitude": 77.5946,
            "confidence": first["confidence"],
            "description": first["warningMessage"],
        },
    )
    assert submit_resp.status_code == 201
    created_hazard = submit_resp.get_json()["hazard"]

    # 5. Verify stored hazard appears in nearby GPS query and history list
    nearby_resp = client.get(
        "/api/hazards/nearby?latitude=12.9716&longitude=77.5946&radius=500"
    )
    assert nearby_resp.status_code == 200
    nearby_data = nearby_resp.get_json()
    assert nearby_data["count"] == 1
    assert nearby_data["hazards"][0]["id"] == created_hazard["id"]

    # 6. Verify accessibility map HTML is served
    map_resp = client.get("/map")
    assert map_resp.status_code == 200
    assert b"leaflet" in map_resp.data.lower()


def test_detect_error_handling_for_invalid_payloads(client):
    missing_resp = client.post("/api/detect", json={})
    assert missing_resp.status_code == 400

    bad_img_resp = client.post(
        "/api/detect",
        json={"image_base64": base64.b64encode(b"not-an-image").decode("ascii")},
    )
    assert bad_img_resp.status_code == 400
