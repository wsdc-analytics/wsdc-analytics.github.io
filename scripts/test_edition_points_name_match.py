#!/usr/bin/env python3
"""Awarded-points builder matches growth editions across alias names."""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from build_edition_points import build  # noqa: E402


def _write_csv(path: Path, fieldnames: list[str], rows: list[dict]) -> None:
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def test_build_matches_alias_result_name_to_growth_catalog_name(tmp_path: Path):
    source = tmp_path / "data"
    source.mkdir()
    (source / "event_aliases.json").write_text(
        json.dumps(
            {
                "version": 1,
                "mappings": {"Mid-Atlantic Dance Jam": "MADjam"},
            }
        ),
        encoding="utf-8",
    )
    _write_csv(
        source / "dancer_role_info.csv",
        ["dancer_id", "dancer_name"],
        [{"dancer_id": "1", "dancer_name": "Alex Leader"}],
    )
    _write_csv(
        source / "dancers_results_info.csv",
        [
            "dancer_id",
            "event_competition",
            "event_role",
            "event_result",
            "event_points",
            "event_name",
            "event_year",
            "event_month",
            "event_year_and_month",
            "event_result_standardized",
        ],
        [
            {
                "dancer_id": "1",
                "event_competition": "Novice",
                "event_role": "Leader",
                "event_result": "1",
                "event_points": "3",
                "event_name": "Mid-Atlantic Dance Jam",
                "event_year": "2026",
                "event_month": "4",
                "event_year_and_month": "2026-04",
                "event_result_standardized": "1",
            }
        ],
    )
    _write_csv(
        source / "event_editions.csv",
        ["event_name", "event_year", "event_month", "start_date"],
        [
            {
                "event_name": "MADjam",
                "event_year": "2026",
                "event_month": "4",
                "start_date": "2026-04-03",
            }
        ],
    )
    growth = tmp_path / "event_growth.json"
    growth.write_text(
        json.dumps(
            {
                "editions": [
                    {
                        "event_id": 77,
                        "name": "MADjam",
                        "year": 2026,
                        "month": 4,
                        "start": "2026-04-03",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    rules = tmp_path / "rules.json"
    rules.write_text(json.dumps({"epochs": []}), encoding="utf-8")

    payload = build(source, growth, rules)
    assert "77|2026|4" in payload["editions"]
    assert payload["n_editions"] == 1
    assert payload["editions"]["77|2026|4"]["name_key"] == "MADjam|2026|4"


def test_alias_match_does_not_guess_when_two_growth_editions_collide(tmp_path: Path):
    source = tmp_path / "data"
    source.mkdir()
    (source / "event_aliases.json").write_text(
        json.dumps(
            {
                "version": 1,
                "mappings": {
                    "Seattle's Easter Swing": "Easter Swing Classic",
                    "Portland Easter Swing": "Easter Swing Classic",
                },
            }
        ),
        encoding="utf-8",
    )
    _write_csv(
        source / "dancer_role_info.csv",
        ["dancer_id", "dancer_name"],
        [{"dancer_id": "1", "dancer_name": "Alex Leader"}],
    )
    _write_csv(
        source / "dancers_results_info.csv",
        [
            "dancer_id",
            "event_competition",
            "event_role",
            "event_result",
            "event_points",
            "event_name",
            "event_year",
            "event_month",
            "event_year_and_month",
            "event_result_standardized",
        ],
        [
            {
                "dancer_id": "1",
                "event_competition": "Novice",
                "event_role": "Leader",
                "event_result": "1",
                "event_points": "3",
                "event_name": "Easter Swing Classic",
                "event_year": "2026",
                "event_month": "4",
                "event_year_and_month": "2026-04",
                "event_result_standardized": "1",
            }
        ],
    )
    growth = tmp_path / "event_growth.json"
    growth.write_text(
        json.dumps(
            {
                "editions": [
                    {
                        "event_id": 10,
                        "name": "Seattle's Easter Swing",
                        "year": 2026,
                        "month": 4,
                    },
                    {
                        "event_id": 11,
                        "name": "Portland Easter Swing",
                        "year": 2026,
                        "month": 4,
                    },
                ]
            }
        ),
        encoding="utf-8",
    )
    rules = tmp_path / "rules.json"
    rules.write_text(json.dumps({"epochs": []}), encoding="utf-8")

    payload = build(source, growth, rules)
    assert payload["n_editions"] == 0
    assert payload["editions"] == {}
