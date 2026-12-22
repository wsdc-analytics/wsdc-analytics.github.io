#!/usr/bin/env python3
"""City-boundary builder: --missing-only reuses published polygons."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import build_event_growth_city_boundaries as city_mod  # noqa: E402
from build_event_growth_city_boundaries import (  # noqa: E402
    seed_cache_from_geojson,
    unique_cities,
)


def test_seed_cache_from_published_geojson(tmp_path, monkeypatch):
    geo = tmp_path / "cities.geojson"
    geo.write_text(
        json.dumps(
            {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "properties": {
                            "id": "Geneva|Switzerland",
                            "name": "Geneva",
                            "country": "Switzerland",
                            "state": None,
                            "osm_type": "relation",
                            "osm_id": 1685488,
                        },
                        "geometry": {
                            "type": "Polygon",
                            "coordinates": [[[6.1, 46.2], [6.2, 46.2], [6.2, 46.3], [6.1, 46.2]]],
                        },
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(
        "build_event_growth_city_boundaries.OUT",
        geo,
    )
    cache = seed_cache_from_geojson({})
    assert cache["Geneva|Switzerland"]["osm_id"] == 1685488
    assert cache["Geneva|Switzerland"]["geojson"]["type"] == "Polygon"


def test_unique_cities_keys_geneva():
    cities = unique_cities(
        [
            {
                "city": "Geneva",
                "country": "Switzerland",
                "city_lat": 46.2,
                "city_lon": 6.14,
            }
        ]
    )
    assert cities[0]["id"] == "Geneva|Switzerland"


def test_missing_only_fails_when_city_stays_unresolved(tmp_path, monkeypatch):
    growth = tmp_path / "event_growth.json"
    growth.write_text(
        json.dumps(
            {
                "editions": [
                    {
                        "city": "Nowhere",
                        "country": "Noland",
                        "city_lat": 1.0,
                        "city_lon": 2.0,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    out = tmp_path / "cities.geojson"
    out.write_text(
        json.dumps({"type": "FeatureCollection", "features": []}),
        encoding="utf-8",
    )
    monkeypatch.setattr(city_mod, "GROWTH", growth)
    monkeypatch.setattr(city_mod, "OUT", out)
    monkeypatch.setattr(city_mod, "CACHE", tmp_path / "cache.json")
    monkeypatch.setattr(city_mod, "fetch_best", lambda city: None)
    monkeypatch.setattr(
        sys,
        "argv",
        ["build_event_growth_city_boundaries.py", "--missing-only"],
    )
    assert city_mod.main() == 1


def test_missing_only_succeeds_when_published_polygon_is_seeded(tmp_path, monkeypatch):
    growth = tmp_path / "event_growth.json"
    growth.write_text(
        json.dumps(
            {
                "editions": [
                    {
                        "city": "Geneva",
                        "country": "Switzerland",
                        "city_lat": 46.2,
                        "city_lon": 6.14,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    out = tmp_path / "cities.geojson"
    out.write_text(
        json.dumps(
            {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "properties": {
                            "id": "Geneva|Switzerland",
                            "name": "Geneva",
                            "country": "Switzerland",
                        },
                        "geometry": {
                            "type": "Polygon",
                            "coordinates": [[[6.1, 46.2], [6.2, 46.2], [6.2, 46.3], [6.1, 46.2]]],
                        },
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(city_mod, "GROWTH", growth)
    monkeypatch.setattr(city_mod, "OUT", out)
    monkeypatch.setattr(city_mod, "CACHE", tmp_path / "cache.json")
    monkeypatch.setattr(
        sys,
        "argv",
        ["build_event_growth_city_boundaries.py", "--missing-only"],
    )
    assert city_mod.main() == 0
    written = json.loads(out.read_text(encoding="utf-8"))
    assert written["features"][0]["properties"]["id"] == "Geneva|Switzerland"
