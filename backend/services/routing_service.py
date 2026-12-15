"""OpenStreetMap foot routing with an optional active-hazard corridor score."""

from __future__ import annotations

import json
import math
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen


class RoutingUnavailable(RuntimeError):
    pass


def _fetch_route_candidates(start_lat: float, start_lon: float, end_lat: float, end_lon: float,
                            base_url: str) -> list[dict[str, Any]]:
    """Request walking alternatives from the FOSSGIS-hosted OSRM foot profile."""
    coordinates = f"{start_lon},{start_lat};{end_lon},{end_lat}"
    url = (
        f"{base_url.rstrip('/')}/route/v1/driving/{quote(coordinates, safe=',;')}"
        "?alternatives=3&overview=full&geometries=geojson"
    )
    request = Request(url, headers={"User-Agent": "BlindWalk-AI/1.0", "Accept": "application/json"})
    try:
        with urlopen(request, timeout=15) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        raise RoutingUnavailable("Walking route provider is unavailable.") from exc
    routes = payload.get("routes") or []
    if payload.get("code") != "Ok" or not routes:
        raise RoutingUnavailable(payload.get("message") or "No walking route was returned.")
    return routes


def _distance_point_to_segment_m(point: tuple[float, float], a: list[float], b: list[float]) -> float:
    """Local equirectangular point/segment distance. Inputs and output are metres."""
    lat, lon = point
    mean_lat = math.radians((lat + float(a[1]) + float(b[1])) / 3.0)
    scale_x = 6_371_000.0 * math.cos(mean_lat) * math.pi / 180.0
    scale_y = 6_371_000.0 * math.pi / 180.0
    ax, ay = (float(a[0]) - lon) * scale_x, (float(a[1]) - lat) * scale_y
    bx, by = (float(b[0]) - lon) * scale_x, (float(b[1]) - lat) * scale_y
    denom = (bx - ax) ** 2 + (by - ay) ** 2
    t = 0.0 if denom == 0 else max(0.0, min(1.0, -(ax * (bx - ax) + ay * (by - ay)) / denom))
    return math.hypot(ax + t * (bx - ax), ay + t * (by - ay))


def distance_to_route_m(latitude: float, longitude: float, geometry: list[list[float]]) -> float:
    if len(geometry) == 1:
        return _distance_point_to_segment_m((latitude, longitude), geometry[0], geometry[0])
    return min(
        _distance_point_to_segment_m((latitude, longitude), geometry[i], geometry[i + 1])
        for i in range(len(geometry) - 1)
    )


def choose_route(routes: list[dict[str, Any]], hazards: list[Any], corridor_m: float = 25.0) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Choose the least hazard-adjacent alternative, then shortest duration."""
    evaluated = []
    for route in routes:
        geometry = route.get("geometry", {}).get("coordinates", [])
        nearby = []
        for hazard in hazards:
            distance = distance_to_route_m(float(hazard.latitude), float(hazard.longitude), geometry)
            if distance <= corridor_m:
                item = hazard.to_dict()
                item["distance_to_route_m"] = round(distance, 1)
                nearby.append(item)
        evaluated.append((len(nearby), float(route.get("duration", 0)), float(route.get("distance", 0)), route, nearby))
    selected = min(evaluated, key=lambda item: (item[0], item[1], item[2]))
    return selected[3], selected[4]


def build_walking_route(start_lat: float, start_lon: float, end_lat: float, end_lon: float,
                        hazards: list[Any], base_url: str) -> dict[str, Any]:
    routes = _fetch_route_candidates(start_lat, start_lon, end_lat, end_lon, base_url)
    selected, nearby = choose_route(routes, hazards)
    return {
        "geometry": selected["geometry"],
        "distance_m": round(float(selected["distance"]), 1),
        "duration_s": round(float(selected["duration"])),
        "alternatives_considered": len(routes),
        "hazards_near_route": nearby,
        "hazard_aware": True,
        "hazard_corridor_m": 25,
        "route_note": (
            "Selected from the returned walking alternatives using the fewest active reports within 25 m. "
            "Hazard reports may be incomplete; this is not a safety guarantee."
            if len(routes) > 1 else
            "Only one walking route was returned. Nearby reports are shown; no alternate avoidance route was available. "
            "Hazard reports may be incomplete; this is not a safety guarantee."
        ),
    }
