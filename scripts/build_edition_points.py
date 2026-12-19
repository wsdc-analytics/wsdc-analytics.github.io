#!/usr/bin/env python3
"""Build static/data/edition_points.json for Dynamics edition cards.

Registry placements (1–5 + Final) per growth edition, keyed by
`event_id|year|month`. Labels match Point Summary style, plus WSDC id:

  Name (+award) [division_total_after_this_event] #dancer_id [🟡|🟢]

Markers (same idea as Points Summary):
  🟡 crossed ALLOWED this event (may move up)
  🟢 crossed REQUIRED this event, or first points in
     Intermediate / Advanced / All-Star / Champion

Running totals walk dancers_results_info.csv chronologically.

  python3 scripts/build_edition_points.py \\
    --source-dir ~/.cursor/projects/python/wsdc-data-pipeline/data \\
    --growth static/data/event_growth.json \\
    --rules static/data/rules_advancement_thresholds.json \\
    --output static/data/edition_points.json
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
DEFAULT_GROWTH = REPO / "static" / "data" / "event_growth.json"
DEFAULT_OUT = REPO / "static" / "data" / "edition_points.json"
DEFAULT_RULES = REPO / "static" / "data" / "rules_advancement_thresholds.json"
DEFAULT_SOURCE = (
    Path.home() / ".cursor" / "projects" / "python" / "wsdc-data-pipeline" / "data"
)

# Senior → junior (plus age divisions after skill ladder).
DIVISION_RANK = {
    "champion": 0,
    "champions": 0,
    "allstar": 1,
    "allstars": 1,
    "advanced": 2,
    "intermediate": 3,
    "novice": 4,
    "novices": 4,
    "newcomer": 5,
    "newcomers": 5,
    "master": 6,
    "masters": 6,
    "sophisticated": 7,
}

FIRST_POINTS_GREEN = {
    "intermediate",
    "advanced",
    "allstar",
    "allstars",
    "champion",
    "champions",
}


def _intish(val) -> int | None:
    if val is None or val == "":
        return None
    try:
        return int(float(val))
    except (TypeError, ValueError):
        return None


def _norm_div(name: str) -> str:
    return (
        str(name or "")
        .lower()
        .replace("stars", "star")
        .replace("champions", "champion")
        .replace("novices", "novice")
        .replace("newcomers", "newcomer")
        .replace("masters", "master")
        .replace("-", "")
        .replace(" ", "")
    )


def _div_sort_key(name: str) -> tuple:
    key = _norm_div(name)
    return (DIVISION_RANK.get(key, 50), key)


def _fmt_num(n: float) -> str:
    return str(int(n)) if n == int(n) else str(n)


def load_names(path: Path) -> dict[str, str]:
    names: dict[str, str] = {}
    with path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            did = row.get("dancer_id")
            if not did:
                continue
            names[did] = (row.get("dancer_name") or did).strip() or did
    return names


def growth_index(growth_path: Path) -> dict[str, int]:
    data = json.loads(growth_path.read_text(encoding="utf-8"))
    out: dict[str, int] = {}
    for e in data.get("editions") or []:
        name = (e.get("name") or "").strip()
        y = _intish(e.get("year"))
        m = _intish(e.get("month"))
        eid = _intish(e.get("event_id"))
        if not name or y is None or m is None or eid is None:
            continue
        out[f"{name}|{y}|{m}"] = eid
    return out


def load_edition_starts(source_dir: Path, growth_path: Path) -> dict[str, str]:
    """Map `name|year|month` → YYYY-MM-DD for within-month chronology.

    Results CSV only has year/month; alphabetical event-name order wrongly
    places later weekends before earlier ones (e.g. DCSX before Scandinavian
    Open in 2026-11). Prefer event_editions.start_date, then growth.start.
    """
    out: dict[str, str] = {}
    editions_path = source_dir / "event_editions.csv"
    if editions_path.exists():
        with editions_path.open(newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                name = (row.get("event_name") or "").strip()
                y = _intish(row.get("event_year"))
                m = _intish(row.get("event_month"))
                start = (
                    row.get("start_date") or row.get("edition_date") or ""
                ).strip()
                if not name or y is None or m is None or not start:
                    continue
                out[f"{name}|{y}|{m}"] = start[:10]
    growth = json.loads(growth_path.read_text(encoding="utf-8"))
    for e in growth.get("editions") or []:
        name = (e.get("name") or "").strip()
        y = _intish(e.get("year"))
        m = _intish(e.get("month"))
        start = (e.get("start") or "").strip()
        if not name or y is None or m is None or not start:
            continue
        key = f"{name}|{y}|{m}"
        if key not in out:
            out[key] = start[:10]
    return out


def load_threshold_epochs(rules_path: Path) -> list[dict]:
    if not rules_path.exists():
        return []
    data = json.loads(rules_path.read_text(encoding="utf-8"))
    return list(data.get("epochs") or [])


def thresholds_for_year(epochs: list[dict], year: int) -> dict:
    """Return division → {allowed, required} for the rules epoch covering year."""
    hit = None
    for ep in epochs:
        vf = ep.get("valid_from")
        vt = ep.get("valid_to")
        if vf is not None and year < int(vf):
            continue
        if vt is not None and year > int(vt):
            continue
        hit = ep
    if not hit:
        return {}
    out: dict[str, dict] = {}
    model = hit.get("model")
    if model == "allowed_required":
        for div, cfg in (hit.get("divisions") or {}).items():
            if isinstance(cfg, dict) and "allowed" in cfg:
                out[_norm_div(div)] = {
                    "allowed": cfg.get("allowed"),
                    "required": cfg.get("required"),
                }
        return out
    # Older cumulative epochs: treat points as required-only (green).
    for div, cfg in (hit.get("transitions") or {}).items():
        if isinstance(cfg, dict) and cfg.get("points") is not None:
            out[_norm_div(div)] = {
                "allowed": None,
                "required": cfg.get("points"),
            }
    return out


def marker_for(
    div: str,
    year: int,
    award: float,
    total_before: float,
    total_after: float,
    epochs: list[dict],
) -> str:
    """Point Summary–style 🟡 / 🟢 for a single award row."""
    key = _norm_div(div)
    if award > 0 and total_before <= 0 and key in FIRST_POINTS_GREEN:
        return " 🟢"
    thr = thresholds_for_year(epochs, year).get(key) or {}
    allowed = thr.get("allowed")
    required = thr.get("required")
    if required is not None:
        try:
            req = float(required)
            if total_before < req <= total_after:
                return " 🟢"
        except (TypeError, ValueError):
            pass
    if allowed is not None:
        try:
            alw = float(allowed)
            if total_before < alw <= total_after:
                return " 🟡"
        except (TypeError, ValueError):
            pass
    return ""


def _pts_label(
    name: str,
    award: float,
    total_after: float,
    marker: str,
    dancer_id: str,
) -> str:
    did = str(dancer_id or "").strip()
    base = f"{name} (+{_fmt_num(award)}) [{_fmt_num(total_after)}]"
    if did:
        base = f"{base} #{did}"
    return base + marker


def _label_identity(label: str) -> str:
    """Prefer #dancer_id for uniqueness; fall back to display name."""
    s = str(label or "")
    for ch in ("🟢", "🟡"):
        s = s.replace(ch, "")
    s = s.strip()
    hash_at = s.rfind("#")
    if hash_at >= 0:
        tail = s[hash_at + 1 :].strip()
        if tail.isdigit():
            return "#" + tail
    return s.split(" (+", 1)[0].strip() or s


def _uniq_keep(seq: list[tuple[str, float]]) -> list[tuple[str, float]]:
    seen: set[str] = set()
    out: list[tuple[str, float]] = []
    for label, pts in seq:
        key = _label_identity(label)
        if key in seen:
            continue
        seen.add(key)
        out.append((label, pts))
    return out


def _row_year_month(row: dict) -> tuple[int, int]:
    y = _intish(row.get("event_year")) or 0
    m = _intish(row.get("event_month")) or 0
    ym = (row.get("event_year_and_month") or "").strip()
    if len(ym) >= 7 and ym[4] == "-":
        try:
            y = int(ym[0:4])
            m = int(ym[5:7])
        except ValueError:
            pass
    return y, m


def make_sort_key(starts: dict[str, str]):
    """Chronological key: real start date when known, else year-month fallback."""

    def _key(row: dict) -> tuple:
        y, m = _row_year_month(row)
        ename = (row.get("event_name") or "").strip()
        name_key = f"{ename}|{y}|{m}"
        start = starts.get(name_key) or f"{y:04d}-{m:02d}-15"
        return (
            start,
            ename.lower(),
            (row.get("event_competition") or "").lower(),
            row.get("dancer_id") or "",
        )

    return _key


def build(source_dir: Path, growth_path: Path, rules_path: Path) -> dict:
    allowed = growth_index(growth_path)
    starts = load_edition_starts(source_dir, growth_path)
    names = load_names(source_dir / "dancer_role_info.csv")
    epochs = load_threshold_epochs(rules_path)
    results_path = source_dir / "dancers_results_info.csv"

    with results_path.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    rows.sort(key=make_sort_key(starts))

    running: dict[tuple[str, str, str], float] = defaultdict(float)
    editions: dict[str, dict] = defaultdict(
        lambda: defaultdict(lambda: {"L": {}, "F": {}, "Lfin": [], "Ffin": []})
    )

    for row in rows:
        y = _intish(row.get("event_year"))
        m = _intish(row.get("event_month"))
        ename = (row.get("event_name") or "").strip()
        div = (row.get("event_competition") or "").strip()
        did = (row.get("dancer_id") or "").strip()
        if not ename or y is None or m is None or not div or not did:
            continue
        role_raw = (row.get("event_role") or "").lower()
        role = "L" if role_raw.startswith("lead") else "F"
        try:
            pts = float(row.get("event_points") or 0)
        except (TypeError, ValueError):
            pts = 0.0

        run_key = (did, div, role)
        before = running[run_key]
        running[run_key] = before + pts
        after = running[run_key]

        name_key = f"{ename}|{y}|{m}"
        if name_key not in allowed:
            continue

        res = (
            row.get("event_result_standardized") or row.get("event_result") or ""
        ).strip()
        mark = marker_for(div, y, pts, before, after, epochs)
        label = _pts_label(names.get(did, did), pts, after, mark, did)
        bucket = editions[name_key][div]
        if res.lower() in ("final", "f"):
            bucket[role + "fin"].append((label, pts))
        elif res.isdigit():
            bucket[role][res] = label

    out_editions: dict[str, dict] = {}
    for name_key, divs in editions.items():
        eid = allowed[name_key]
        _, y_s, m_s = name_key.rsplit("|", 2)
        id_key = f"{eid}|{y_s}|{m_s}"
        dlist = []
        for div, bucket in sorted(divs.items(), key=lambda kv: _div_sort_key(kv[0])):
            places = []
            nums = sorted(
                {p for p in set(bucket["L"]) | set(bucket["F"]) if str(p).isdigit()},
                key=lambda x: int(x),
            )
            for p in nums:
                places.append(
                    {
                        "place": p,
                        "leader": bucket["L"].get(p),
                        "follower": bucket["F"].get(p),
                    }
                )
            lf = _uniq_keep(bucket["Lfin"])
            ff = _uniq_keep(bucket["Ffin"])
            if lf or ff:
                places.append(
                    {
                        "place": "F",
                        "place_label": "Final",
                        "leaders": [x[0] for x in lf],
                        "followers": [x[0] for x in ff],
                        "points_leader": str(int(lf[0][1])) if lf else None,
                        "points_follower": str(int(ff[0][1])) if ff else None,
                    }
                )
            dlist.append({"division": div, "places": places})
        out_editions[id_key] = {
            "event_id": eid,
            "name_key": name_key,
            "divisions": dlist,
        }

    return {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "dancers_results_info.csv + dancer_role_info.csv + rules thresholds",
        "growth": str(growth_path.name),
        "n_editions": len(out_editions),
        "n_start_dates": len(starts),
        "label_format": "Name (+award) [division_total_after] #dancer_id [marker]",
        "chronology": "running totals ordered by edition start_date (event_editions / growth)",
        "markers": {
            "yellow": "crossed ALLOWED this event",
            "green": "crossed REQUIRED this event, or first points in Int/Adv/AS/Champ",
        },
        "editions": out_editions,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source-dir", type=Path, default=DEFAULT_SOURCE)
    ap.add_argument("--growth", type=Path, default=DEFAULT_GROWTH)
    ap.add_argument("--rules", type=Path, default=DEFAULT_RULES)
    ap.add_argument("--output", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args()
    payload = build(args.source_dir, args.growth, args.rules)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(
        f"Wrote {args.output} ({payload['n_editions']} editions, "
        f"{args.output.stat().st_size} bytes)"
    )


if __name__ == "__main__":
    main()
