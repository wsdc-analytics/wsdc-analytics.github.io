# Year-end 2025 revision audit report

- **Snapshot (UTC):** 2026-12-16T19:42:37.130228+00:00
- **Pipeline:** `/Users/ania/.cursor/projects/python/wsdc-data-pipeline/data`
- **Skill JJ rows:** 173,856
- **Results mtime:** 2026-12-14T10:45:25.994791
- **Locations mtime:** 2026-12-11T21:34:18.171038

## Definitions

- **skill_jj:** Newcomer–Champions (+aliases), points>0
- **event_year:** WSDC event_year
- **region:** event_country continent map; NA=US+Canada; Europe includes Russia
- **new_dancers:** first Skill JJ points by (year,month); regional=first event in region

## Headline KPIs (recomputed)

| Scope | Events | Unique | Points | New |
|---|---:|---:|---:|---:|
| Global 2025 | 172 | 5886 | 58208 | 2415 |
| NA 2025 | 84 | 2800 | 28600 | 1034 |
| EU 2025 | 73 | 2835 | 26172 | 1205 |
| Global 2024 | 139 | 5048 | 45942 | 1933 |
| NA 2024 | 77 | 2654 | 25386 | 942 |
| EU 2024 | 50 | 2229 | 18012 | 861 |

## Pre-patch claim findings

| Article | Claim | Stated | Recomputed | Status | Note |
|---|---|---:|---:|---|---|
| overview | `ov_global_dancers` | 5,903 | 5,886 | **OK** |  |
| overview | `ov_global_points` | 58,211 | 58,208 | **OK** |  |
| overview | `ov_global_new` | 2,421 | 2,415 | **OK** |  |
| overview | `ov_eu_dancers` | 2,839 | 2,835 | **OK** |  |
| overview | `ov_eu_new` | 1,202 | 1,205 | **OK** |  |
| overview | `ov_na_dancers` | 2,805 | 2,800 | **OK** |  |
| overview | `ov_tx_points` | 3,063 | 3,206 | **drift** |  |
| overview | `ov_dc_points` | 1,410 | — | **unknown** | DC remapped; Virginia=1083 |
| geo | `geo_city_dc` | 1,410 | — | **unknown** | no 2025 Skill JJ rows for city Washington; Herndon=1083 |
| geo | `geo_city_phoenix` | 1,225 | 1,082 | **FAIL** |  |
| geo | `geo_state_tx` | 3,063 | 3,206 | **drift** |  |
| geo | `geo_state_nc` | 990 | 1,363 | **FAIL** |  |
| geo | `geo_state_az` | 1,225 | 1,082 | **FAIL** |  |
| geo | `geo_ca_unique` | 619 | 616 | **OK** |  |
| events | `ev_budafest` | 766 | 766 | **OK** |  |
| events | `ev_www` | 709 | 709 | **OK** |  |
| dancers | `dn_top1_points` | 160 | 160 | **OK** | Kristen Wallace |

## Methodology notes

- **Washington, DC:** `location_info` still has city Washington / District of Columbia, but 2025 Skill JJ points for DCSX and Swing Fling are under **Herndon, Virginia**. City/state tables must use Herndon/Virginia, not DC aggregates.
- **Phoenix / Arizona:** city points 1,082 (3 events); article previously 1,225 / 4 events.
- **Texas / North Carolina:** edition location coverage drift vs article freeze (TX 3,063→3,206; NC 990→1,363).
- **Events / dancers top tables:** point totals match (BudaFest 766, WWW 709, …); no critical arithmetic fixes.

## Patches applied (this PR)

- Overview RU/EN/ES: global/EU/NA KPI strips; NA state bars rebuilt; small prose % updates.
- Geo RU/EN/ES: city / region / US-state / EU-country tables rebuilt from pipeline; DC→Herndon/Virginia narrative notes.
- Events / dancers 2025: no numeric table changes required.

## Top cities (patch reference)

- Stockholm, Sweden: pts=2069, ev=5, u=368, n=68
- Budapest, Hungary: pts=1934, ev=4, u=337, n=76
- Dallas, United States: pts=1360, ev=3, u=261, n=53
- San Francisco, United States: pts=1292, ev=2, u=220, n=28
- Lyon, France: pts=1248, ev=3, u=213, n=47
- Chicago, United States: pts=1178, ev=3, u=246, n=50
- London, United Kingdom: pts=1116, ev=3, u=234, n=47
- Atlanta, United States: pts=1101, ev=2, u=205, n=34
- Freiburg, Germany: pts=1088, ev=2, u=208, n=35
- Herndon, United States: pts=1083, ev=2, u=201, n=38
- Phoenix, United States: pts=1082, ev=3, u=207, n=17
- Austin, United States: pts=1067, ev=4, u=220, n=50

## Top US states

- California: pts=5472, ev=12, u=616, n=95
- Texas: pts=3206, ev=9, u=469, n=130
- Florida: pts=1741, ev=6, u=319, n=76
- Oregon: pts=1736, ev=5, u=316, n=83
- Massachusetts: pts=1505, ev=4, u=286, n=54
- North Carolina: pts=1363, ev=3, u=242, n=61
- Illinois: pts=1178, ev=3, u=246, n=50
- Georgia: pts=1101, ev=2, u=205, n=34
- Virginia: pts=1083, ev=2, u=201, n=38
- Arizona: pts=1082, ev=3, u=207, n=17
- Washington: pts=965, ev=2, u=188, n=35
- Colorado: pts=916, ev=3, u=183, n=41
