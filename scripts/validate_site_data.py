#!/usr/bin/env python3
"""Validate core website JSON data contracts."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "static" / "data"


def fail(message: str) -> None:
    print(f"[FAIL] {message}")
    raise SystemExit(1)


def load_json(path: Path):
    if not path.exists():
        fail(f"Missing file: {path}")
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fail(f"Invalid JSON in {path}: {exc}")


def validate_articles() -> None:
    path = DATA_DIR / "articles.json"
    data = load_json(path)
    if not isinstance(data, dict):
        fail("articles.json must be an object with language keys")
    required_langs = {"ru", "en", "es"}
    missing_langs = required_langs - set(data.keys())
    if missing_langs:
        fail(f"articles.json missing languages: {sorted(missing_langs)}")

    required_fields = {"title", "description", "url", "keywords", "datePublished", "category"}
    for lang in required_langs:
        items = data.get(lang)
        if not isinstance(items, list):
            fail(f"articles.json[{lang}] must be a list")
        for idx, item in enumerate(items):
            if not isinstance(item, dict):
                fail(f"articles.json[{lang}][{idx}] must be an object")
            missing = required_fields - set(item.keys())
            if missing:
                fail(f"articles.json[{lang}][{idx}] missing fields: {sorted(missing)}")
            if not str(item.get("url", "")).endswith(".html"):
                fail(f"articles.json[{lang}][{idx}] has non-html url: {item.get('url')}")

    print("[OK] articles.json")


def validate_points_summaries() -> None:
    path = DATA_DIR / "points_summaries.json"
    data = load_json(path)
    if not isinstance(data, dict):
        fail("points_summaries.json must be an object")
    summaries = data.get("summaries")
    if not isinstance(summaries, list):
        fail("points_summaries.json must contain list field 'summaries'")

    for idx, summary in enumerate(summaries):
        if not isinstance(summary, dict):
            fail(f"summaries[{idx}] must be an object")
        if "post_date" not in summary:
            fail(f"summaries[{idx}] missing post_date")
        events = summary.get("events", [])
        if not isinstance(events, list):
            fail(f"summaries[{idx}].events must be a list")

    print("[OK] points_summaries.json")


def validate_champion_news() -> None:
    path = DATA_DIR / "champion_news.json"
    data = load_json(path)
    if not isinstance(data, dict):
        fail("champion_news.json must be an object")
    summaries = data.get("summaries")
    if not isinstance(summaries, list):
        fail("champion_news.json must contain list field 'summaries'")

    post_date_re = re.compile(r"^\d{4}-\d{2}-\d{2}$")
    allowed_status = {"allowed", "required"}
    seen_slugs: set[str] = set()

    for idx, summary in enumerate(summaries):
        if not isinstance(summary, dict):
            fail(f"champion_news.summaries[{idx}] must be an object")
        post_date = summary.get("post_date")
        if not isinstance(post_date, str) or not post_date_re.match(post_date.strip()):
            fail(
                f"champion_news.summaries[{idx}] post_date must be YYYY-MM-DD, "
                f"got {post_date!r}"
            )
        events = summary.get("events", [])
        if not isinstance(events, list):
            fail(f"champion_news.summaries[{idx}].events must be a list")
        for ei, event in enumerate(events):
            if not isinstance(event, dict):
                fail(f"champion_news.summaries[{idx}].events[{ei}] must be an object")
            for field in ("slug", "dancer_id", "role", "status"):
                if field not in event:
                    fail(
                        f"champion_news.summaries[{idx}].events[{ei}] missing {field}"
                    )
            status = str(event.get("status") or "").lower()
            if status not in allowed_status:
                fail(
                    f"champion_news.summaries[{idx}].events[{ei}] "
                    f"status must be allowed|required, got {event.get('status')!r}"
                )
            slug = str(event.get("slug") or "").strip()
            if not slug:
                fail(f"champion_news.summaries[{idx}].events[{ei}] slug is empty")
            if slug in seen_slugs:
                fail(f"champion_news duplicate slug: {slug}")
            seen_slugs.add(slug)
            if "path" in event and event["path"] is not None:
                if not isinstance(event["path"], dict):
                    fail(
                        f"champion_news.summaries[{idx}].events[{ei}].path "
                        "must be an object when present"
                    )

    print("[OK] champion_news.json")


def validate_events_year_calendar() -> None:
    path = DATA_DIR / "events_year_calendar.json"
    data = load_json(path)
    if not isinstance(data, dict):
        fail("events_year_calendar.json must be an object")
    for field in ("as_of", "years", "default_year", "events", "disclaimer"):
        if field not in data:
            fail(f"events_year_calendar.json missing field: {field}")
    if not isinstance(data["years"], list) or not data["years"]:
        fail("events_year_calendar.json.years must be a non-empty list")
    if not isinstance(data["events"], list):
        fail("events_year_calendar.json.events must be a list")
    disclaimer = data["disclaimer"]
    if not isinstance(disclaimer, dict):
        fail("events_year_calendar.json.disclaimer must be an object")
    for lang in ("en", "ru", "es"):
        if lang not in disclaimer:
            fail(f"events_year_calendar.json.disclaimer missing {lang}")
    allowed_status = {"confirmed", "expected", "hiatus"}
    allowed_kind = {"registry", "trial"}
    date_re = re.compile(r"^\d{4}-\d{2}-\d{2}$")
    for idx, event in enumerate(data["events"]):
        if not isinstance(event, dict):
            fail(f"events_year_calendar.events[{idx}] must be an object")
        for field in (
            "id",
            "name",
            "start_date",
            "weekend_key",
            "status",
            "kind",
            "year",
        ):
            if field not in event:
                fail(f"events_year_calendar.events[{idx}] missing {field}")
        if str(event.get("status")) not in allowed_status:
            fail(
                f"events_year_calendar.events[{idx}] bad status: {event.get('status')!r}"
            )
        if str(event.get("kind")) not in allowed_kind:
            fail(f"events_year_calendar.events[{idx}] bad kind: {event.get('kind')!r}")
        if not date_re.match(str(event.get("start_date") or "")):
            fail(f"events_year_calendar.events[{idx}] start_date must be YYYY-MM-DD")
        if not date_re.match(str(event.get("weekend_key") or "")):
            fail(f"events_year_calendar.events[{idx}] weekend_key must be YYYY-MM-DD")
        end_date = event.get("end_date")
        if end_date is not None and str(end_date).strip():
            if not date_re.match(str(end_date)):
                fail(
                    f"events_year_calendar.events[{idx}] end_date must be YYYY-MM-DD, "
                    f"got {end_date!r}"
                )
            if str(end_date) < str(event.get("start_date")):
                fail(
                    f"events_year_calendar.events[{idx}] end_date {end_date!r} "
                    f"precedes start_date {event.get('start_date')!r}"
                )
    # Duplicate edition keys in the published calendar payload.
    seen_keys: dict[tuple, int] = {}
    for idx, event in enumerate(data["events"]):
        key = (
            event.get("event_id") or event.get("id"),
            event.get("year"),
            event.get("start_date"),
        )
        if key in seen_keys:
            fail(
                f"events_year_calendar duplicate event "
                f"(event_id/year/start_date)={key!r} at indexes "
                f"{seen_keys[key]} and {idx}"
            )
        seen_keys[key] = idx
    print("[OK] events_year_calendar.json")


def validate_event_l2_cards() -> None:
    path = DATA_DIR / "event_l2_cards.json"
    if not path.exists():
        print("[SKIP] event_l2_cards.json (optional)")
        return
    data = load_json(path)
    if not isinstance(data, dict):
        fail("event_l2_cards.json must be an object")
    for field in ("as_of", "generated_at", "tier_tip", "cards"):
        if field not in data:
            fail(f"event_l2_cards.json missing field: {field}")
    tip = data["tier_tip"]
    if not isinstance(tip, dict):
        fail("event_l2_cards.json.tier_tip must be an object")
    for lang in ("en", "ru", "es"):
        if lang not in tip or not str(tip[lang]).strip():
            fail(f"event_l2_cards.json.tier_tip missing {lang}")
    cards = data["cards"]
    if not isinstance(cards, dict) or not cards:
        fail("event_l2_cards.json.cards must be a non-empty object")
    sample_key = next(iter(cards))
    sample = cards[sample_key]
    if not isinstance(sample, dict):
        fail(f"event_l2_cards.json.cards[{sample_key}] must be an object")
    if "series" not in sample:
        fail(f"event_l2_cards.json.cards[{sample_key}] missing series")
    if "history" in sample and not isinstance(sample["history"], list):
        fail(f"event_l2_cards.json.cards[{sample_key}].history must be a list")
    print(f"[OK] event_l2_cards.json ({len(cards)} cards)")


def validate_homepage_kpis() -> None:
    path = DATA_DIR / "homepage_kpis.json"
    data = load_json(path)
    if not isinstance(data, dict):
        fail("homepage_kpis.json must be an object")
    for field in ("as_of", "totals", "comparisons"):
        if field not in data:
            fail(f"homepage_kpis.json missing field: {field}")
    totals = data["totals"]
    if not isinstance(totals, dict):
        fail("homepage_kpis.json.totals must be an object")
    for metric in ("events", "points", "dancers"):
        if metric not in totals:
            fail(f"homepage_kpis.json.totals missing: {metric}")
    comparisons = data["comparisons"]
    if not isinstance(comparisons, dict):
        fail("homepage_kpis.json.comparisons must be an object")
    for scale in ("week", "month", "year"):
        block = comparisons.get(scale)
        if not isinstance(block, dict):
            fail(f"homepage_kpis.json.comparisons.{scale} must be an object")
        for field in ("label", "period", "increment"):
            if field not in block:
                fail(f"homepage_kpis.json.comparisons.{scale} missing: {field}")
        period = block["period"]
        if not isinstance(period, dict) or "start" not in period or "end" not in period:
            fail(f"homepage_kpis.json.comparisons.{scale}.period must include start/end")
        increment = block["increment"]
        if not isinstance(increment, dict):
            fail(f"homepage_kpis.json.comparisons.{scale}.increment must be an object")
        for metric in ("events", "points", "dancers"):
            if metric not in increment:
                fail(f"homepage_kpis.json.comparisons.{scale}.increment missing: {metric}")
    print("[OK] homepage_kpis.json")


def validate_event_growth() -> None:
    path = DATA_DIR / "event_growth.json"
    if not path.exists():
        print("[SKIP] event_growth.json (optional until first sync)")
        return
    data = load_json(path)
    if not isinstance(data, dict):
        fail("event_growth.json must be an object")
    for field in ("as_of", "thresholds", "years", "editions", "n_editions"):
        if field not in data:
            fail(f"event_growth.json missing field: {field}")
    editions = data["editions"]
    if not isinstance(editions, list) or not editions:
        fail("event_growth.json.editions must be a non-empty list")
    if data["n_editions"] != len(editions):
        fail("event_growth.json.n_editions must equal len(editions)")
    sample = editions[0]
    if not isinstance(sample, dict):
        fail("event_growth.json.editions[0] must be an object")
    for field in ("event_id", "name", "year", "competitors", "status", "approx"):
        if field not in sample:
            fail(f"event_growth.json.editions[0] missing: {field}")
    thr = data["thresholds"]
    if not isinstance(thr, dict) or "pct" not in thr or "abs" not in thr:
        fail("event_growth.json.thresholds must include pct and abs")
    # MapLibre + GeoJSON are required for the Growth Monitor map.
    root = DATA_DIR.parent.parent
    for rel in (
        "static/vendor/maplibre/maplibre-gl.js",
        "static/vendor/maplibre/maplibre-gl.css",
        "static/js/eg_venue_helpers.js",
        "static/data/geo/countries.geojson",
        "static/data/geo/us_states.geojson",
    ):
        if not (root / rel).is_file():
            fail(f"event growth map asset missing: {rel}")
    # Venue enrichment integrity (optional until first enrich run).
    venue_applied = 0
    hotel_without_venue = 0
    missing_edition = 0
    for ed in editions:
        if not isinstance(ed, dict):
            continue
        src = ed.get("geo_source")
        if src is not None and src not in ("city", "wsdc_venue"):
            fail(f"event_growth.json geo_source invalid: {src!r}")
        if src == "wsdc_venue":
            venue_applied += 1
            if ed.get("lat") is None or ed.get("lon") is None:
                fail("wsdc_venue edition missing lat/lon")
        # Hotel without wsdc_venue is allowed when SQL has a name but no usable
        # GPS (geo_source stays city). Drift-rejected venues must not keep hotel.
        if ed.get("hotel") and src not in ("city", "wsdc_venue", None):
            hotel_without_venue += 1
        try:
            edn = int(ed.get("edition"))
        except (TypeError, ValueError):
            edn = 0
        if edn < 1:
            missing_edition += 1
        try:
            first_year = int(ed.get("series_first_year"))
        except (TypeError, ValueError):
            first_year = 0
        try:
            ed_year = int(ed.get("year"))
        except (TypeError, ValueError):
            ed_year = 0
        if first_year < 1991 or (ed_year and first_year > ed_year):
            missing_edition += 1
    if hotel_without_venue:
        fail(
            f"event_growth.json: {hotel_without_venue} editions have hotel "
            "with unexpected geo_source"
        )
    if missing_edition:
        fail(
            f"event_growth.json: {missing_edition} editions missing positive "
            "`edition` or `series_first_year` "
            "(run scripts/enrich_event_growth_edition_numbers.py)"
        )
    edition_meta = data.get("edition_enrichment")
    if not isinstance(edition_meta, dict) or edition_meta.get("source") != "event_editions.csv":
        fail(
            "event_growth.json missing edition_enrichment "
            "(run scripts/enrich_event_growth_edition_numbers.py)"
        )
    meta = data.get("venue_enrichment")
    venue_note = ""
    if isinstance(meta, dict) and isinstance(meta.get("stats"), dict):
        venue_note = f", venue_applied={meta['stats'].get('venue_applied', venue_applied)}"
    elif venue_applied:
        venue_note = f", venue_applied={venue_applied}"
    print(
        f"[OK] event_growth.json ({len(editions)} editions, "
        f"as_of={data.get('as_of')}, data_through={data.get('data_through')}"
        f"{venue_note}, edition_enriched)"
    )


def _city_key(city: str, country: str, state: str | None) -> str:
    if country == "United States" and state:
        return f"{city}|{country}|{state}"
    return f"{city}|{country}"


def validate_edition_points() -> None:
    growth_path = DATA_DIR / "event_growth.json"
    path = DATA_DIR / "edition_points.json"
    if not growth_path.exists():
        print("[SKIP] edition_points.json (event_growth.json not published yet)")
        return
    if not path.exists():
        fail("Missing file: edition_points.json")
    growth = load_json(growth_path)
    data = load_json(path)
    if not isinstance(data, dict):
        fail("edition_points.json must be an object")
    editions = data.get("editions")
    if not isinstance(editions, dict) or not editions:
        fail("edition_points.json.editions must be a non-empty object")
    growth_keys: set[str] = set()
    for idx, edition in enumerate(growth.get("editions") or []):
        if not isinstance(edition, dict):
            fail(f"event_growth.json.editions[{idx}] must be an object")
        try:
            growth_keys.add(
                f"{int(edition['event_id'])}|{int(edition['year'])}|{int(edition['month'])}"
            )
        except (KeyError, TypeError, ValueError):
            fail(
                "event_growth.json edition missing event_id|year|month "
                f"at editions[{idx}]"
            )
    missing = sorted(growth_keys - set(editions))
    if missing:
        fail(
            "edition_points.json missing growth editions: "
            + ", ".join(missing[:20])
        )
    n_editions = data.get("n_editions")
    if n_editions is not None and n_editions != len(editions):
        fail("edition_points.json.n_editions must equal len(editions)")
    print(
        f"[OK] edition_points.json ({len(editions)} editions, "
        f"growth={len(growth_keys)}, generated_at={data.get('generated_at')})"
    )


def validate_city_boundaries() -> None:
    growth_path = DATA_DIR / "event_growth.json"
    path = DATA_DIR / "geo" / "cities.geojson"
    if not growth_path.exists():
        print("[SKIP] cities.geojson coverage (event_growth.json not published yet)")
        return
    if not path.exists():
        fail("Missing file: static/data/geo/cities.geojson")
    growth = load_json(growth_path)
    fc = load_json(path)
    features = fc.get("features") if isinstance(fc, dict) else None
    if not isinstance(features, list) or not features:
        fail("cities.geojson.features must be a non-empty list")
    city_ids = {
        (feat.get("properties") or {}).get("id")
        for feat in features
        if isinstance(feat, dict)
    }
    growth_cities: set[str] = set()
    for edition in growth.get("editions") or []:
        if not isinstance(edition, dict):
            continue
        city = (edition.get("city") or "").strip()
        country = (edition.get("country") or "").strip()
        if not city or not country:
            continue
        state = (edition.get("state") or "").strip() or None
        if country != "United States":
            state = None
        growth_cities.add(_city_key(city, country, state))
    missing = sorted(growth_cities - city_ids)
    if missing:
        fail("cities.geojson missing growth cities: " + ", ".join(missing[:20]))
    print(
        f"[OK] cities.geojson ({len(city_ids)} polygons, growth_cities={len(growth_cities)})"
    )


def validate_event_tiers_by_year() -> None:
    path = DATA_DIR / "event_tiers_by_year.json"
    if not path.exists():
        print("[SKIP] event_tiers_by_year.json (optional until first sync)")
        return
    data = load_json(path)
    if not isinstance(data, dict):
        fail("event_tiers_by_year.json must be an object")
    for field in (
        "generated_at",
        "data_through",
        "year_floor",
        "year_max",
        "n_editions",
        "editions",
        "divisions_default",
        "roles",
    ):
        if field not in data:
            fail(f"event_tiers_by_year.json missing field: {field}")
    editions = data["editions"]
    if not isinstance(editions, list) or not editions:
        fail("event_tiers_by_year.json.editions must be a non-empty list")
    if data["n_editions"] != len(editions):
        fail("event_tiers_by_year.json.n_editions must equal len(editions)")
    sample = editions[0]
    if not isinstance(sample, dict):
        fail("event_tiers_by_year.json.editions[0] must be an object")
    for field in ("event_id", "name", "year", "tiers"):
        if field not in sample:
            fail(f"event_tiers_by_year.json.editions[0] missing: {field}")
    if not isinstance(sample["tiers"], dict) or not sample["tiers"]:
        fail("event_tiers_by_year.json.editions[0].tiers must be a non-empty object")
    print(
        f"[OK] event_tiers_by_year.json ({len(editions)} editions, "
        f"years {data.get('year_floor')}–{data.get('year_max')}, "
        f"generated_at={data.get('generated_at')})"
    )


def validate_time_in_division_spells() -> None:
    shard_index = DATA_DIR / "time_in_division" / "index.json"
    if shard_index.exists():
        index = load_json(shard_index)
        if not isinstance(index, dict):
            fail("time_in_division/index.json must be an object")
        shards = index.get("shards")
        if not isinstance(shards, list) or not shards:
            fail("time_in_division/index.json.shards must be a non-empty list")
        for div in shards:
            safe = str(div).lower().replace(" ", "_").replace("/", "_")
            shard_path = DATA_DIR / "time_in_division" / f"{safe}.json"
            shard = load_json(shard_path)
            if not isinstance(shard, dict) or "spells" not in shard:
                fail(f"{shard_path.name} must contain spells")
        print(f"[OK] time_in_division shards ({len(shards)} divisions)")
        return

    path = DATA_DIR / "time_in_division_spells.json"
    if not path.exists():
        print("[SKIP] time_in_division_spells.json (optional until first sync)")
        return
    data = load_json(path)
    if not isinstance(data, dict):
        fail("time_in_division_spells.json must be an object")
    for field in ("data_as_of", "generated_at", "data_through", "spells", "n_spells", "divisions", "transitions", "qualify"):
        if field not in data:
            fail(f"time_in_division_spells.json missing field: {field}")
    spells = data["spells"]
    if not isinstance(spells, list) or not spells:
        fail("time_in_division_spells.json.spells must be a non-empty list")
    n = data["n_spells"]
    if not isinstance(n, int) or n != len(spells):
        fail("time_in_division_spells.json.n_spells must equal len(spells)")
    transitions = data["transitions"]
    if not isinstance(transitions, list):
        fail("time_in_division_spells.json.transitions must be a list")
    if data.get("n_transitions") is not None and data["n_transitions"] != len(transitions):
        fail("time_in_division_spells.json.n_transitions must equal len(transitions)")
    qualify = data["qualify"]
    if not isinstance(qualify, dict) or "advanced_allowed" not in qualify or "first_all_stars" not in qualify:
        fail("time_in_division_spells.json.qualify needs advanced_allowed and first_all_stars")
    sample = spells[0]
    if not isinstance(sample, dict):
        fail("time_in_division_spells.json.spells[0] must be an object")
    for field in ("id", "name", "role", "division", "first_ym"):
        if field not in sample:
            fail(f"time_in_division_spells.json.spells[0] missing: {field}")
    thr_keys = [k for k in ("allowed", "required") if k in sample]
    if not thr_keys:
        fail("time_in_division_spells.json.spells[0] needs allowed and/or required")
    for key in thr_keys:
        hit = sample[key]
        if not isinstance(hit, dict) or "events" not in hit or "months" not in hit:
            fail(f"time_in_division_spells.json.spells[0].{key} must include months and events")
    print(
        f"[OK] time_in_division_spells.json ({n} spells, {len(transitions)} transitions, "
        f"generated_at={data.get('generated_at')}, data_through={data.get('data_through')})"
    )


def main() -> None:
    validate_articles()
    validate_points_summaries()
    validate_champion_news()
    validate_homepage_kpis()
    validate_events_year_calendar()
    validate_event_l2_cards()
    validate_event_tiers_by_year()
    validate_event_growth()
    validate_edition_points()
    validate_city_boundaries()
    validate_time_in_division_spells()
    print("[OK] Data validation passed.")

if __name__ == "__main__":
    main()
