"""Unit and API integration tests for the Sidewalk AI Flask backend."""

from __future__ import annotations

from pathlib import Path
import sqlite3
import sys

import pytest

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import create_app
from config import TestingConfig


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_hazards.db"

    class IsolatedTestConfig(TestingConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{db_file.as_posix()}"
        UPLOAD_FOLDER = tmp_path / "uploads"

    app = create_app(IsolatedTestConfig)
    with app.test_client() as test_client:
        yield test_client


def test_health_and_map_routes(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.get_json()["status"] == "ok"
    assert resp.get_json()["database"] == "ok"

    map_resp = client.get("/map")
    assert map_resp.status_code == 200
    assert b"Sidewalk AI" in map_resp.data
    assert b"leaflet" in map_resp.data.lower()


def test_categories_are_read_from_backend_configuration(client):
    from config import Config

    response = client.get("/api/hazards/categories")
    assert response.status_code == 200
    category_ids = {item["id"] for item in response.get_json()["categories"]}
    assert category_ids == Config.ALLOWED_HAZARD_TYPES


def test_nearby_empty_database_returns_empty_list(client):
    response = client.get(
        "/api/hazards/nearby?latitude=12.9716&longitude=77.5946&radius=500"
    )
    assert response.status_code == 200
    assert response.get_json()["count"] == 0
    assert response.get_json()["hazards"] == []


def test_nearby_radii_distance_and_category_filter(client):
    # Use the isolated test database. These are explicit test fixtures, not live app records.
    types = ["open_manhole", "broken_sidewalk", "construction_barrier", "roadside_obstacle"]
    offsets_m = [100, 300, 700, 1500]
    for hazard_type, offset in zip(types, offsets_m):
        response = client.post("/api/hazards", json={
            "hazard_type": hazard_type,
            "latitude": 12.9716 + offset / 111_195,
            "longitude": 77.5946,
            "confidence": 0.8,
            "description": f"Test fixture at about {offset} m",
            "timestamp": "2026-12-06T09:15:00Z",
        })
        assert response.status_code == 201

    expected_counts = {250: 1, 500: 2, 1000: 3, 2500: 4}
    for radius, expected_count in expected_counts.items():
        response = client.get(
            f"/api/hazards/nearby?latitude=12.9716&longitude=77.5946&radius={radius}"
        )
        assert response.status_code == 200
        payload = response.get_json()
        assert payload["count"] == expected_count
        assert all(0 <= item["distance_meters"] <= radius for item in payload["hazards"])
        assert payload["hazards"] == sorted(payload["hazards"], key=lambda item: item["distance_meters"])

    filtered = client.get(
        "/api/hazards/nearby?latitude=12.9716&longitude=77.5946&radius=2500&hazard_type=broken_sidewalk"
    )
    assert filtered.status_code == 200
    assert [item["hazard_type"] for item in filtered.get_json()["hazards"]] == ["broken_sidewalk"]
    all_with_distances = client.get(
        "/api/hazards/nearby?latitude=12.9716&longitude=77.5946&radius=2500"
    ).get_json()["hazards"]
    assert [item["distance_meters"] for item in all_with_distances] == pytest.approx(
        offsets_m, abs=1.0
    )


def test_health_and_nearby_report_database_connection_failure(client, monkeypatch):
    from sqlalchemy.exc import SQLAlchemyError

    class BrokenQuery:
        def limit(self, _count):
            return self

        def filter(self, *_args):
            return self

        def all(self):
            raise SQLAlchemyError("simulated SQLite unavailable")

    class BrokenSession:
        def query(self, *_args):
            return BrokenQuery()

        def rollback(self):
            pass

    monkeypatch.setattr("routes.hazards.get_session", lambda: BrokenSession())
    health = client.get("/api/health")
    assert health.status_code == 503
    assert health.get_json()["database"] == "unavailable"

    nearby = client.get(
        "/api/hazards/nearby?latitude=12.9716&longitude=77.5946&radius=500"
    )
    assert nearby.status_code == 500
    assert "database" in nearby.get_json()["error"].lower()


def test_multipart_report_persists_severity_and_photo(client):
    from io import BytesIO

    response = client.post("/api/hazards", data={
        "hazard_type": "broken_sidewalk",
        "latitude": "12.9716",
        "longitude": "77.5946",
        "confidence": "1",
        "severity": "HIGH",
        "description": "Large broken slab blocks wheelchair access",
        "timestamp": "2026-12-06T09:15:00Z",
        "photo": (BytesIO(b"\x89PNG\r\n\x1a\n"), "hazard.png", "image/png"),
    }, content_type="multipart/form-data")
    assert response.status_code == 201
    hazard = response.get_json()["hazard"]
    assert hazard["severity"] == "HIGH"
    assert hazard["photo_url"].startswith("/uploads/")

    listed = client.get("/api/hazards/nearby?latitude=12.9716&longitude=77.5946&radius=250")
    assert listed.status_code == 200
    saved = listed.get_json()["hazards"][0]
    assert saved["severity"] == "HIGH"
    assert saved["photo_url"] == hazard["photo_url"]
    photo_response = client.get(hazard["photo_url"])
    assert photo_response.status_code == 200


def test_existing_sqlite_schema_migrates_without_losing_rows(tmp_path: Path):
    db_file = tmp_path / "legacy_hazards.db"
    with sqlite3.connect(db_file) as connection:
        connection.execute("""
            CREATE TABLE hazards (
                id INTEGER PRIMARY KEY,
                hazard_type VARCHAR(80) NOT NULL,
                latitude FLOAT NOT NULL,
                longitude FLOAT NOT NULL,
                confidence FLOAT NOT NULL,
                description TEXT NOT NULL,
                reported_at DATETIME NOT NULL,
                status VARCHAR(32) NOT NULL
            )
        """)
        connection.execute("""
            INSERT INTO hazards (id, hazard_type, latitude, longitude, confidence, description, reported_at, status)
            VALUES (1, 'open_manhole', 12.9716, 77.5946, 0.8, 'Legacy report', '2026-12-06 09:15:00', 'active')
        """)

    class LegacyDbConfig(TestingConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{db_file.as_posix()}"

    app = create_app(LegacyDbConfig)
    with app.test_client() as client:
        response = client.get("/api/hazards")
    assert response.status_code == 200
    hazard = response.get_json()["hazards"][0]
    assert hazard["id"] == 1
    assert hazard["severity"] is None
    assert hazard["photo_url"] is None


def test_create_and_retrieve_hazards(client):
    payload = {
        "hazard_type": "open_manhole",
        "latitude": 12.9716,
        "longitude": 77.5946,
        "confidence": 0.91,
        "description": "Uncovered drainage manhole near curb",
        "timestamp": "2026-12-06T09:15:00Z",
    }
    create_resp = client.post("/api/hazards", json=payload)
    assert create_resp.status_code == 201
    created = create_resp.get_json()
    assert created["duplicate"] is False
    hazard_id = created["hazard"]["id"]
    assert created["hazard"]["hazard_type"] == "open_manhole"
    assert created["hazard"]["status"] == "active"

    # List all hazards
    list_resp = client.get("/api/hazards")
    assert list_resp.status_code == 200
    list_data = list_resp.get_json()
    assert list_data["count"] == 1
    assert list_data["hazards"][0]["id"] == hazard_id

    # Retrieve single hazard by ID
    single_resp = client.get(f"/api/hazards/{hazard_id}")
    assert single_resp.status_code == 200
    assert single_resp.get_json()["hazard"]["confidence"] == pytest.approx(0.91, abs=1e-4)


def test_duplicate_hazard_suppression(client):
    base_payload = {
        "hazard_type": "motorcycle",  # alias -> parked_two_wheeler
        "latitude": 12.97160,
        "longitude": 77.59460,
        "confidence": 0.80,
        "description": "Parked bike on footpath",
        "timestamp": "2026-12-06T09:20:00Z",
    }
    first = client.post("/api/hazards", json=base_payload)
    assert first.status_code == 201
    assert first.get_json()["hazard"]["hazard_type"] == "parked_two_wheeler"

    # ~3 meters away within 10-minute window -> merged as duplicate
    near_dup = dict(base_payload)
    near_dup["latitude"] = 12.97162
    near_dup["confidence"] = 0.92
    near_dup["timestamp"] = "2026-12-06T09:22:00Z"
    second = client.post("/api/hazards", json=near_dup)
    assert second.status_code == 200
    assert second.get_json()["duplicate"] is True
    assert second.get_json()["hazard"]["confidence"] == pytest.approx(0.92, abs=1e-4)

    all_resp = client.get("/api/hazards").get_json()
    assert all_resp["count"] == 1


def test_nearby_hazard_search_sorted_by_distance(client):
    # User reference: (12.9716, 77.5946)
    # Closest (~55m north)
    client.post(
        "/api/hazards",
        json={
            "hazard_type": "broken_sidewalk",
            "latitude": 12.9721,
            "longitude": 77.5946,
            "confidence": 0.88,
            "description": "Cracked concrete slab",
        },
    )
    # Medium (~220m north)
    client.post(
        "/api/hazards",
        json={
            "hazard_type": "construction_barrier",
            "latitude": 12.9736,
            "longitude": 77.5946,
            "confidence": 0.84,
            "description": "Orange barricade",
        },
    )
    # Far (~2.2km away, outside 500m radius)
    client.post(
        "/api/hazards",
        json={
            "hazard_type": "open_manhole",
            "latitude": 12.9916,
            "longitude": 77.5946,
            "confidence": 0.95,
            "description": "Far away manhole",
        },
    )

    resp = client.get("/api/hazards/nearby?latitude=12.9716&longitude=77.5946&radius=500")
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["count"] == 2
    hazards = data["hazards"]
    assert hazards[0]["hazard_type"] == "broken_sidewalk"
    assert hazards[1]["hazard_type"] == "construction_barrier"
    assert hazards[0]["distance_meters"] < hazards[1]["distance_meters"]


def test_invalid_gps_and_missing_fields(client):
    # Latitude > 90
    bad_lat = client.post(
        "/api/hazards",
        json={
            "hazard_type": "open_manhole",
            "latitude": 95.0,
            "longitude": 77.59,
            "confidence": 0.9,
        },
    )
    assert bad_lat.status_code == 400
    assert "latitude" in bad_lat.get_json()["error"].lower()

    # Longitude < -180
    bad_lon = client.post(
        "/api/hazards",
        json={
            "hazard_type": "open_manhole",
            "latitude": 12.97,
            "longitude": -181.0,
            "confidence": 0.9,
        },
    )
    assert bad_lon.status_code == 400
    assert "longitude" in bad_lon.get_json()["error"].lower()

    # Unavailable GPS (None)
    missing_gps = client.post(
        "/api/hazards",
        json={
            "hazard_type": "open_manhole",
            "latitude": None,
            "longitude": None,
            "confidence": 0.9,
        },
    )
    assert missing_gps.status_code == 400

    # Missing hazard_type & invalid confidence
    missing_type = client.post(
        "/api/hazards",
        json={"latitude": 12.97, "longitude": 77.59, "confidence": 0.8},
    )
    assert missing_type.status_code == 400

    bad_conf = client.post(
        "/api/hazards",
        json={
            "hazard_type": "open_manhole",
            "latitude": 12.97,
            "longitude": 77.59,
            "confidence": 1.5,
        },
    )
    assert bad_conf.status_code == 400

    # Invalid nearby query params
    bad_nearby = client.get("/api/hazards/nearby?latitude=abc&longitude=77.5")
    assert bad_nearby.status_code == 400

    bad_radius = client.get("/api/hazards/nearby?latitude=12.97&longitude=77.5&radius=-10")
    assert bad_radius.status_code == 400

    invalid_nearby_coordinates = client.get(
        "/api/hazards/nearby?latitude=91&longitude=181&radius=500"
    )
    assert invalid_nearby_coordinates.status_code == 400


def test_error_handling_and_authorized_delete(client):
    # Non-JSON request
    non_json = client.post("/api/hazards", data="not json", content_type="text/plain")
    assert non_json.status_code == 400

    # Not found
    not_found = client.get("/api/hazards/99999")
    assert not_found.status_code == 404

    # Create a record to test authorization on DELETE
    created = client.post(
        "/api/hazards",
        json={
            "hazard_type": "roadside_obstacle",
            "latitude": 12.9716,
            "longitude": 77.5946,
            "confidence": 0.77,
        },
    ).get_json()["hazard"]
    hid = created["id"]

    # Unauthorized without header -> 401
    unauth = client.delete(f"/api/hazards/{hid}")
    assert unauth.status_code == 401

    # Wrong admin key -> 403
    forbidden = client.delete(
        f"/api/hazards/{hid}",
        headers={"X-Admin-Key": "wrong-key"},
    )
    assert forbidden.status_code == 403

    # Authorized delete -> 200
    deleted = client.delete(
        f"/api/hazards/{hid}",
        headers={"X-Admin-Key": TestingConfig.ADMIN_API_KEY},
    )
    assert deleted.status_code == 200

    # Verify deleted
    after = client.get(f"/api/hazards/{hid}")
    assert after.status_code == 404

