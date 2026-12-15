"""Automated walking-route API tests using simulated coordinates."""

from __future__ import annotations

from pathlib import Path
import sys
from types import SimpleNamespace

import pytest

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import create_app
from config import TestingConfig
from services.routing_service import RoutingUnavailable, choose_route


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "navigation_test.db"

    class IsolatedTestConfig(TestingConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{db_file.as_posix()}"

    app = create_app(IsolatedTestConfig)
    with app.test_client() as test_client:
        yield test_client


def test_route_api_rejects_invalid_simulated_coordinates(client):
    response = client.get(
        "/api/route?start_lat=91&start_lon=77.5&end_lat=12.9&end_lon=77.6"
    )
    assert response.status_code == 400
    assert "latitude" in response.get_json()["error"].lower()


def test_route_api_returns_route_and_metrics_with_mocked_provider(client, monkeypatch):
    candidate = {
        "distance": 711.0,
        "duration": 569.0,
        "geometry": {
            "type": "LineString",
            "coordinates": [[77.594695, 12.971813], [77.599938, 12.973007]],
        },
    }
    monkeypatch.setattr(
        "services.routing_service._fetch_route_candidates",
        lambda *_args, **_kwargs: [candidate],
    )
    response = client.get(
        "/api/route?start_lat=12.9716&start_lon=77.5946&end_lat=12.9730&end_lon=77.6000"
    )
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["distance_m"] == 711.0
    assert payload["duration_s"] == 569
    assert payload["alternatives_considered"] == 1
    assert payload["hazards_near_route"] == []
    assert payload["geometry"] == candidate["geometry"]
    assert "not a safety guarantee" in payload["route_note"]


def test_route_api_reports_provider_unavailable(client, monkeypatch):
    def unavailable(*_args, **_kwargs):
        raise RoutingUnavailable("Simulated routing provider outage.")

    monkeypatch.setattr("routes.navigation.build_walking_route", unavailable)
    response = client.get(
        "/api/route?start_lat=12.9716&start_lon=77.5946&end_lat=12.9730&end_lon=77.6000"
    )
    assert response.status_code == 503
    assert "outage" in response.get_json()["error"].lower()


def test_route_selection_prefers_alternative_with_fewer_nearby_reports():
    hazard = SimpleNamespace(
        latitude=0.0,
        longitude=0.5,
        to_dict=lambda: {"id": 7, "hazard_type": "open_manhole"},
    )
    route_through_hazard = {
        "distance": 100,
        "duration": 60,
        "geometry": {"type": "LineString", "coordinates": [[0.0, 0.0], [1.0, 0.0]]},
    }
    route_clear_of_hazard = {
        "distance": 140,
        "duration": 90,
        "geometry": {"type": "LineString", "coordinates": [[0.0, 0.001], [1.0, 0.001]]},
    }

    selected, nearby = choose_route([route_through_hazard, route_clear_of_hazard], [hazard])
    assert selected is route_clear_of_hazard
    assert nearby == []
