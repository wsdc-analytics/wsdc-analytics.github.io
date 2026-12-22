#!/usr/bin/env python3
"""City-boundary builder: --missing-only reuses published polygons."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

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
