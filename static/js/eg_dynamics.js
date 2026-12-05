/**
 * Event Trends — Dynamics mode helpers (descriptive multi-year view).
 * Browser: window.EGDynamics. Node: module.exports.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.EGDynamics = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () { // v=20261128d
  "use strict";

  var DYNAMICS_RULES = {
    concurrentSameContinent: true,
    venueMoveKm: 5,
    dateShiftDays: 14,
    divisionDropPct: 0.25,
    divisionMinCount: 5,
    roleImbalancePct: 0.2,
    topN: 5,
    // Reserved for later manual overrides.
    concurrentExcludeCountryPairs: [],
    concurrentAlwaysIncludeEventIds: [],
    divisions: [
      "Newcomer",
      "Novice",
      "Intermediate",
      "Advanced",
      "All-Star",
      "Champions"
    ],
    roles: ["Leader", "Follower"]
  };

  var PALETTE = [
    "#2563eb",
    "#059669",
    "#d97706",
    "#7c3aed",
    "#db2777",
    "#0d9488",
    "#ca8a04",
    "#4f46e5"
  ];
  var TOTAL_COLOR = "#111827";
  var OTHER_COLOR = "#9ca3af";
  var AVG_COLOR = "#6b7280";

  function parseThroughYearMonth(dataThrough) {
    var s = String(dataThrough || "");
    var m = /^(\d{4})-(\d{2})$/.exec(s);
    if (!m) return null;
    return { year: Number(m[1]), month: Number(m[2]) };
  }

  function isPartialYear(year, dataThrough) {
    var through = parseThroughYearMonth(dataThrough);
    return !!(through && Number(year) === through.year);
  }

  function yearsInRange(fromY, toY) {
    var a = Number(fromY);
    var b = Number(toY);
    if (!isFinite(a) || !isFinite(b) || b < a) return [];
    var out = [];
    var y;
    for (y = a; y <= b; y += 1) out.push(y);
    return out;
  }

  /**
   * Clamp from/to into available years list; ensure from ≤ to.
   * @returns {{ from: number, to: number }}
   */
  function clampPeriod(fromY, toY, years) {
    var list = (years || []).map(Number).filter(isFinite).sort(function (a, b) {
      return a - b;
    });
    var lo = list.length ? list[0] : 2018;
    var hi = list.length ? list[list.length - 1] : 2026;
    function parseYear(v, fallback) {
      if (v == null || v === "") return fallback;
      var n = Number(v);
      return isFinite(n) ? n : fallback;
    }
    var from = parseYear(fromY, lo);
    var to = parseYear(toY, hi);
    if (from < lo) from = lo;
    if (to > hi) to = hi;
    if (from > hi) from = hi;
    if (to < lo) to = lo;
    if (from > to) {
      var tmp = from;
      from = to;
      to = tmp;
    }
    return { from: from, to: to };
  }

  function matchesGeo(e, geoFilter) {
    if (!e) return false;
    var g = geoFilter || {};
    if (g.continent && e.continent !== g.continent) return false;
    if (g.country && e.country !== g.country) return false;
    if (g.state && e.state !== g.state) return false;
    if (g.city && e.city !== g.city) return false;
    if (g.event_id != null && Number(e.event_id) !== Number(g.event_id)) return false;
    return true;
  }

  function filterEditions(editions, geoFilter, range) {
    var fromY = range && range.from != null ? Number(range.from) : -Infinity;
    var toY = range && range.to != null ? Number(range.to) : Infinity;
    return (editions || []).filter(function (e) {
      if (!matchesGeo(e, geoFilter)) return false;
      var y = Number(e.year);
      if (!isFinite(y)) return false;
      return y >= fromY && y <= toY;
    });
  }

  function emptyYearPoint(year, dataThrough) {
    return {
      year: year,
      entries: 0,
      events: 0,
      entriesPerEvent: null,
      partial: isPartialYear(year, dataThrough)
    };
  }

  /**
   * Aggregate metrics by calendar year for a geo slice.
   * @returns {{ year:number, entries:number, events:number, entriesPerEvent:number|null, partial:boolean }[]}
   */
  function seriesByYear(editions, geoFilter, range, dataThrough) {
    var years = yearsInRange(range && range.from, range && range.to);
    var byYear = {};
    years.forEach(function (y) {
      byYear[y] = emptyYearPoint(y, dataThrough);
    });
    filterEditions(editions, geoFilter, range).forEach(function (e) {
      var y = Number(e.year);
      var row = byYear[y];
      if (!row) return;
      var n = Number(e.competitors);
      if (!isFinite(n)) n = 0;
      row.entries += n;
      row.events += 1;
    });
    return years.map(function (y) {
      var row = byYear[y];
      // No editions that year → gap in the line (do not pin to zero).
      if (!row.events) {
        row.entries = null;
        row.events = null;
        row.entriesPerEvent = null;
        row.missing = true;
      } else {
        row.entriesPerEvent = row.entries / row.events;
        row.missing = false;
      }
      return row;
    });
  }

  function periodAverages(series, opts) {
    opts = opts || {};
    // Default includes the open/partial year (YTD as published). Pass
    // { fullYearsOnly: true } when a caller needs closed years only.
    var fullYearsOnly = opts.fullYearsOnly === true;
    var rows = (series || []).filter(function (r) {
      if (!r) return false;
      if (fullYearsOnly && r.partial) return false;
      return true;
    });
    if (!rows.length) {
      return { entries: null, events: null, entriesPerEvent: null, nYears: 0 };
    }
    var sumE = 0;
    var sumN = 0;
    var sumAvg = 0;
    var nActive = 0;
    var nAvg = 0;
    rows.forEach(function (r) {
      if (r.missing || r.entries == null) return;
      sumE += r.entries || 0;
      sumN += r.events || 0;
      nActive += 1;
      if (r.entriesPerEvent != null && isFinite(r.entriesPerEvent)) {
        sumAvg += r.entriesPerEvent;
        nAvg += 1;
      }
    });
    if (!nActive) {
      return { entries: null, events: null, entriesPerEvent: null, nYears: 0 };
    }
    return {
      entries: sumE / nActive,
      events: sumN / nActive,
      entriesPerEvent: nAvg ? sumAvg / nAvg : null,
      nYears: nActive
    };
  }

  function grainKey(e, grain) {
    if (!e) return null;
    if (grain === "continent") return e.continent || "Unknown";
    if (grain === "country") return e.country || "Unknown";
    if (grain === "state") return e.state || "Unknown";
    if (grain === "region") {
      if (e.country === "United States" && e.state) return "US|" + e.state;
      return e.country ? ("C|" + e.country) : "Unknown";
    }
    if (grain === "city") {
      return [e.city || "Unknown", e.country || "", e.state || ""].join("|");
    }
    if (grain === "event") {
      return e.event_id != null ? String(e.event_id) : null;
    }
    return null;
  }

  function grainLabel(e, grain) {
    if (!e) return "—";
    if (grain === "continent") return e.continent || "Unknown";
    if (grain === "country") return e.country || "Unknown";
    if (grain === "state") return e.state || "Unknown";
    if (grain === "region") {
      if (e.country === "United States" && e.state) return e.state;
      return e.country || "Unknown";
    }
    if (grain === "city") return e.city || "Unknown";
    if (grain === "event") return e.name || ("Event " + e.event_id);
    return "—";
  }

  function naturalGrain(level, country, city) {
    if (city) return "event";
    if (level === "world") return "continent";
    if (level === "continent") return "country";
    if (level === "country" && country === "United States") return "state";
    if (level === "country" || level === "state") return "city";
    return "continent";
  }

  function allowedGrains(level, continent, country, city) {
    if (city) return ["event"];
    if (level === "world") return ["continent", "region", "city", "event"];
    if (level === "continent") {
      if (continent === "America") return ["country", "region", "city", "event"];
      return ["country", "city", "event"];
    }
    if (level === "country" && country === "United States") {
      return ["state", "city", "event"];
    }
    if (level === "country" || level === "state") return ["city", "event"];
    return ["continent"];
  }

  /**
   * Breakdown series for chart + table.
   * @returns {{ total: object[], rows: object[], other: object[]|null, topKeys: string[] }}
   */
  function breakdown(editions, geoFilter, grain, range, dataThrough, topN) {
    var n = topN != null ? Number(topN) : DYNAMICS_RULES.topN;
    if (!isFinite(n) || n < 1) n = 5;
    var scoped = filterEditions(editions, geoFilter, range);
    var total = seriesByYear(scoped, null, range, dataThrough);
    var groups = {};
    scoped.forEach(function (e) {
      var key = grainKey(e, grain);
      if (key == null) return;
      if (!groups[key]) {
        groups[key] = {
          key: key,
          label: grainLabel(e, grain),
          sample: e,
          editions: []
        };
      }
      groups[key].editions.push(e);
    });
    var rows = Object.keys(groups).map(function (k) {
      var g = groups[k];
      var series = seriesByYear(g.editions, null, range, dataThrough);
      var sumEntries = 0;
      series.forEach(function (p) {
        // Include partial years so current-year debuts appear in ranking.
        if (p.missing || p.entries == null) return;
        sumEntries += p.entries;
      });
      // Full edition history for this grain key (needed for Returning after a gap).
      var rowGeo = { event_id: null };
      if (grain === "continent") rowGeo = { continent: g.key };
      else if (grain === "country") rowGeo = { country: g.key };
      else if (grain === "state") rowGeo = { country: "United States", state: g.key };
      else if (grain === "region") {
        if (String(g.key).indexOf("US|") === 0) {
          rowGeo = { country: "United States", state: String(g.key).slice(3) };
        } else if (String(g.key).indexOf("C|") === 0) {
          rowGeo = { country: String(g.key).slice(2) };
        } else {
          rowGeo = { country: g.key };
        }
      } else if (grain === "city") {
        rowGeo = {
          city: g.sample && g.sample.city,
          country: g.sample && g.sample.country,
          state: g.sample && g.sample.state
        };
      } else if (grain === "event") {
        rowGeo = { event_id: g.key };
      }
      var drivers = driverBreakdown(editions, rowGeo, range, dataThrough);
      var change = periodChange(series);
      var yearsPresent = series.filter(function (p) {
        return p && !p.missing && p.events;
      }).map(function (p) { return p.year; });
      var firstYear = yearsPresent.length ? yearsPresent[0] : null;
      var nEditions = g.editions.length;
      return {
        key: g.key,
        label: g.label,
        sample: g.sample,
        series: series,
        sumEntries: sumEntries,
        averages: periodAverages(series),
        change: change,
        drivers: drivers,
        firstYear: firstYear,
        nEditions: nEditions,
        isNew: change && change.isNew
      };
    });
    rows.sort(function (a, b) {
      var ca = a.change && a.change.abs != null ? a.change.abs : -Infinity;
      var cb = b.change && b.change.abs != null ? b.change.abs : -Infinity;
      return cb - ca ||
        String(a.label).localeCompare(String(b.label));
    });
    var top = rows.slice(0, n);
    var rest = rows.slice(n);
    var other = null;
    if (rest.length) {
      var otherEds = [];
      rest.forEach(function (r) {
        (groups[r.key].editions || []).forEach(function (e) {
          otherEds.push(e);
        });
      });
      var otherSeries = seriesByYear(otherEds, null, range, dataThrough);
      other = {
        key: "__other__",
        label: "Other",
        series: otherSeries,
        sumEntries: rest.reduce(function (s, r) { return s + r.sumEntries; }, 0),
        averages: periodAverages(otherSeries),
        n: rest.length
      };
    }
    return {
      total: total,
      rows: rows,
      top: top,
      other: other,
      topKeys: top.map(function (r) { return r.key; })
    };
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    if (![lat1, lon1, lat2, lon2].every(function (v) {
      return v != null && isFinite(Number(v));
    })) return null;
    var toRad = Math.PI / 180;
    var r = 6371;
    var dLat = (Number(lat2) - Number(lat1)) * toRad;
    var dLon = (Number(lon2) - Number(lon1)) * toRad;
    var a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(Number(lat1) * toRad) * Math.cos(Number(lat2) * toRad) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function parseIsoDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ""));
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function dateRangesOverlap(aStart, aEnd, bStart, bEnd) {
    var as = parseIsoDate(aStart);
    var ae = parseIsoDate(aEnd) || as;
    var bs = parseIsoDate(bStart);
    var be = parseIsoDate(bEnd) || bs;
    if (as == null || bs == null) return false;
    return as <= be && bs <= ae;
  }

  function dayOfYear(iso) {
    var t = parseIsoDate(iso);
    if (t == null) return null;
    var d = new Date(t);
    var start = Date.UTC(d.getUTCFullYear(), 0, 0);
    return Math.floor((t - start) / 86400000);
  }

  /**
   * Concurrent editions: overlapping dates, same continent (configurable).
   */
  function concurrentEditions(edition, allEditions, rules) {
    rules = rules || DYNAMICS_RULES;
    if (!edition) return [];
    var start = edition.start;
    var end = edition.end || edition.start;
    var out = [];
    (allEditions || []).forEach(function (o) {
      if (!o || o === edition) return;
      if (Number(o.event_id) === Number(edition.event_id) &&
          Number(o.year) === Number(edition.year) &&
          Number(o.month) === Number(edition.month)) return;
      if (rules.concurrentSameContinent !== false) {
        if ((o.continent || "") !== (edition.continent || "")) return;
      }
      if (!dateRangesOverlap(start, end, o.start, o.end || o.start)) return;
      var km = haversineKm(edition.lat, edition.lon, o.lat, o.lon);
      if (km == null) {
        km = haversineKm(edition.city_lat, edition.city_lon, o.city_lat, o.city_lon);
      }
      out.push({
        event_id: o.event_id,
        name: o.name,
        year: o.year,
        month: o.month,
        start: o.start,
        end: o.end || null,
        competitors: o.competitors,
        continent: o.continent,
        country: o.country,
        city: o.city,
        km: km
      });
    });
    out.sort(function (a, b) {
      var ak = a.km == null ? Infinity : a.km;
      var bk = b.km == null ? Infinity : b.km;
      return ak - bk || (b.competitors || 0) - (a.competitors || 0);
    });
    return out;
  }

  function divisionCounts(tiersRow, role) {
    var counts = (tiersRow && tiersRow.counts) || {};
    var out = {};
    DYNAMICS_RULES.divisions.forEach(function (div) {
      var cell = counts[div] || {};
      if (role) {
        out[div] = Number(cell[role]) || 0;
      } else {
        out[div] = (Number(cell.Leader) || 0) + (Number(cell.Follower) || 0);
      }
    });
    return out;
  }

  function editionFlags(edition, prevEdition, tiersRow, prevTiersRow, rules) {
    rules = rules || DYNAMICS_RULES;
    var flags = [];
    if (!edition) return flags;

    if (edition.gap_flag) {
      flags.push({
        id: "gap",
        label: "Gap before this edition",
        detail: String(edition.gap_flag)
      });
    }

    if (prevEdition) {
      var km = haversineKm(
        prevEdition.lat, prevEdition.lon, edition.lat, edition.lon
      );
      var hotelChanged = !!(prevEdition.hotel && edition.hotel &&
        String(prevEdition.hotel).toLowerCase() !== String(edition.hotel).toLowerCase());
      if ((km != null && km >= rules.venueMoveKm) || hotelChanged) {
        flags.push({
          id: "venue_move",
          label: "Venue changed",
          detail: km != null
            ? (Math.round(km) + " km" + (hotelChanged ? "; hotel changed" : ""))
            : "Hotel changed"
        });
      }
      var d0 = dayOfYear(prevEdition.start);
      var d1 = dayOfYear(edition.start);
      if (d0 != null && d1 != null) {
        var shift = Math.abs(d1 - d0);
        if (shift > 180) shift = 365 - shift;
        if (shift >= rules.dateShiftDays) {
          flags.push({
            id: "date_shift",
            label: "Date shifted",
            detail: shift + " days vs prior edition"
          });
        }
      }
    }

    var cur = divisionCounts(tiersRow, null);
    var prev = divisionCounts(prevTiersRow, null);
    DYNAMICS_RULES.divisions.forEach(function (div) {
      var c = cur[div] || 0;
      var p = prev[div] || 0;
      if (p < rules.divisionMinCount) return;
      if (c <= p * (1 - rules.divisionDropPct)) {
        var pct = p ? Math.round((1 - c / p) * 100) : 0;
        flags.push({
          id: "div_drop_" + div,
          label: div + " drop",
          detail: c + " vs " + p + " (−" + pct + "%)"
        });
      }
    });

    var L = 0;
    var F = 0;
    DYNAMICS_RULES.divisions.forEach(function (div) {
      var cell = (tiersRow && tiersRow.counts && tiersRow.counts[div]) || {};
      L += Number(cell.Leader) || 0;
      F += Number(cell.Follower) || 0;
    });
    var tot = L + F;
    if (tot >= rules.divisionMinCount * 2) {
      var shareL = L / tot;
      var shareF = F / tot;
      if (Math.abs(shareL - shareF) >= rules.roleImbalancePct) {
        flags.push({
          id: "role_imbalance",
          label: "Role imbalance",
          detail: "L " + L + " / F " + F
        });
      }
    }

    return flags;
  }

  function findTiersRow(tiersEditions, eventId, year, month) {
    var list = tiersEditions || [];
    var eid = Number(eventId);
    var y = Number(year);
    var m = month != null ? Number(month) : NaN;
    var i;
    var best = null;
    for (i = 0; i < list.length; i += 1) {
      var row = list[i];
      if (!row || Number(row.event_id) !== eid || Number(row.year) !== y) continue;
      if (isFinite(m) && Number(row.month) === m) return row;
      if (!best) best = row;
    }
    return best;
  }

  var MONTH_SHORT = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
  ];

  function editionMonthLabel(year, month) {
    var m = Number(month);
    var name = isFinite(m) && m >= 1 && m <= 12 ? MONTH_SHORT[m - 1] : String(month || "");
    return name + " " + String(year);
  }

  function editionKey(year, month) {
    return String(year) + "-" + String(month).padStart(2, "0");
  }

  function eventEditionSeries(editions, eventId, range, dataThrough) {
    var eid = Number(eventId);
    var rows = filterEditions(editions, { event_id: eid }, range)
      .slice()
      .sort(function (a, b) {
        return Number(a.year) - Number(b.year) ||
          Number(a.month) - Number(b.month);
      });
    // Include the open/partial year in the edition average (same rule as period averages).
    var sum = 0;
    rows.forEach(function (e) {
      sum += Number(e.competitors) || 0;
    });
    var avg = rows.length ? sum / rows.length : null;
    return {
      editions: rows.map(function (e) {
        var n = Number(e.competitors);
        if (!isFinite(n)) n = 0;
        return {
          event_id: e.event_id,
          name: e.name,
          year: e.year,
          month: e.month,
          start: e.start,
          entries: n,
          partial: isPartialYear(e.year, dataThrough),
          deltaFromAvg: avg != null ? n - avg : null,
          pctFromAvg: avg ? (n - avg) / avg : null,
          hotel: e.hotel || null,
          lat: e.lat,
          lon: e.lon,
          city: e.city,
          country: e.country,
          continent: e.continent,
          gap_flag: e.gap_flag || null,
          prev: e.prev || null
        };
      }),
      average: avg
    };
  }

  function editionCauseFlags(edition, prevEdition, tiersRow, prevTiersRow, allEditions) {
    var flags = editionFlags(edition, prevEdition, tiersRow, prevTiersRow).filter(function (f) {
      // Surface the cause markers called out in the Dynamics event view.
      return f.id === "venue_move" ||
        f.id === "date_shift" ||
        f.id === "gap" ||
        String(f.id).indexOf("div_drop_") === 0;
    });
    var concurrent = concurrentEditions(edition, allEditions);
    if (concurrent.length && !flags.some(function (f) { return f.id === "concurrent"; })) {
      flags.unshift({
        id: "concurrent",
        label: "Same-weekend events",
        detail: concurrent.length + " on this continent"
      });
    }
    return flags;
  }

  function flagsByEditionKey(eventEditions, allOfEvent, allEditions, tiersEditions) {
    var history = (allOfEvent || []).slice().sort(function (a, b) {
      return Number(a.year) - Number(b.year) ||
        Number(a.month) - Number(b.month);
    });
    var out = {};
    (eventEditions || []).forEach(function (edition) {
      var idx = -1;
      for (var i = 0; i < history.length; i += 1) {
        if (Number(history[i].year) === Number(edition.year) &&
            Number(history[i].month) === Number(edition.month)) {
          idx = i;
          break;
        }
      }
      var prev = idx > 0 ? history[idx - 1] : null;
      var curFull = idx >= 0 ? history[idx] : edition;
      var tRow = findTiersRow(tiersEditions, edition.event_id, edition.year, edition.month);
      var tPrev = prev
        ? findTiersRow(tiersEditions, prev.event_id, prev.year, prev.month)
        : null;
      out[editionKey(edition.year, edition.month)] =
        editionCauseFlags(curFull, prev, tRow, tPrev, allEditions);
    });
    return out;
  }

  function sparklinePath(values, w, h, pad) {
    pad = pad == null ? 2 : pad;
    var vals = (values || []).map(function (v) {
      return isFinite(Number(v)) ? Number(v) : 0;
    });
    if (!vals.length) return "";
    var min = Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals);
    var span = max - min || 1;
    var plotW = w - pad * 2;
    var plotH = h - pad * 2;
    return vals.map(function (v, i) {
      var x = pad + (vals.length === 1 ? plotW / 2 : (i / (vals.length - 1)) * plotW);
      var y = pad + plotH - ((v - min) / span) * plotH;
      return (i ? "L" : "M") + x.toFixed(1) + "," + y.toFixed(1);
    }).join(" ");
  }

  function lineChartModel(seriesList, opts) {
    opts = opts || {};
    var w = opts.width || 560;
    var h = opts.height || 180;
    var padL = opts.padL != null ? opts.padL : 36;
    var padR = opts.padR != null ? opts.padR : 12;
    var padT = opts.padT != null ? opts.padT : 12;
    var padB = opts.padB != null ? opts.padB : 24;
    var metric = opts.metric || "entries";
    var years = opts.years || [];
    if (!years.length && seriesList && seriesList[0] && seriesList[0].points) {
      years = seriesList[0].points.map(function (p) { return p.year; });
    }
    var allVals = [];
    (seriesList || []).forEach(function (s) {
      (s.points || []).forEach(function (p) {
        var v = p[metric];
        if (v != null && isFinite(v)) allVals.push(v);
      });
      if (s.avg != null && isFinite(s.avg)) allVals.push(s.avg);
    });
    // Always anchor at zero so small swings are not drawn as crashes.
    var min = 0;
    var max = allVals.length ? Math.max.apply(null, allVals) : 1;
    if (max <= 0) max = 1;
    var yPad = max * 0.08;
    max += yPad;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;
    function xAt(i, n) {
      if (n <= 1) return padL + plotW / 2;
      return padL + (i / (n - 1)) * plotW;
    }
    function yAt(v) {
      return padT + plotH - ((v - min) / (max - min || 1)) * plotH;
    }
    var lines = (seriesList || []).map(function (s) {
      var pts = s.points || [];
      var segs = [];
      var cur = [];
      var byYear = {};
      pts.forEach(function (p, i) {
        var v = p[metric];
        // Missing / no editions that year → break the polyline (no zero pin).
        if (v == null || !isFinite(v) || p.missing) {
          if (cur.length) {
            segs.push(cur);
            cur = [];
          }
          return;
        }
        var pt = {
          x: xAt(i, pts.length || years.length),
          y: yAt(v),
          v: v,
          year: p.year,
          i: i,
          partial: !!p.partial,
          meta: p
        };
        byYear[String(p.year)] = pt;
        cur.push(pt);
      });
      if (cur.length) segs.push(cur);
      // Split each continuous seg into full + partial tail so the renderer
      // can dash the open year without inventing geometry.
      var drawnSegs = [];
      segs.forEach(function (seg) {
        if (seg.length === 1) {
          drawnSegs.push({ pts: seg, partial: !!seg[0].partial });
          return;
        }
        var cut = -1;
        for (var si = 0; si < seg.length; si++) {
          if (seg[si].partial) {
            cut = si;
            break;
          }
        }
        if (cut <= 0) {
          drawnSegs.push({ pts: seg, partial: cut === 0 });
          return;
        }
        drawnSegs.push({ pts: seg.slice(0, cut), partial: false });
        drawnSegs.push({ pts: seg.slice(cut - 1), partial: true });
      });
      return {
        key: s.key,
        label: s.label,
        color: s.color,
        avg: s.avg,
        avgY: s.avg != null && isFinite(s.avg) ? yAt(s.avg) : null,
        segs: drawnSegs,
        byYear: byYear,
        points: Object.keys(byYear).map(function (k) { return byYear[k]; })
      };
    });
    return {
      width: w,
      height: h,
      padL: padL,
      padR: padR,
      padT: padT,
      padB: padB,
      min: min,
      max: max,
      years: years,
      lines: lines,
      xAt: function (i) { return xAt(i, years.length); },
      yAt: yAt
    };
  }

  function colorForIndex(i) {
    return PALETTE[i % PALETTE.length];
  }

  function emptyDriverParts() {
    return { ex: 0, nw: 0, rt: 0, gn: 0 };
  }

  function addParts(target, key, n) {
    if (!n) return;
    target[key] = (target[key] || 0) + n;
  }

  /**
   * Index editions by year → event_id → { entries, edition, name, sample }.
   * Uses all editions in geo (not only the range) so Returning can see history.
   */
  function eventYearIndex(editions, geoFilter) {
    var byYear = {};
    var firstYear = {};
    (editions || []).forEach(function (e) {
      if (geoFilter && !matchesGeo(e, geoFilter)) return;
      var id = e.event_id != null ? String(e.event_id) : null;
      if (id == null) return;
      var y = Number(e.year);
      if (!isFinite(y)) return;
      if (!byYear[y]) byYear[y] = {};
      var n = Number(e.competitors);
      if (!isFinite(n)) n = 0;
      if (!byYear[y][id]) {
        byYear[y][id] = {
          entries: 0,
          edition: e.edition != null ? Number(e.edition) : null,
          name: e.name || ("Event " + id),
          sample: e
        };
      }
      byYear[y][id].entries += n;
      if (e.edition != null) {
        var ed = Number(e.edition);
        if (byYear[y][id].edition == null || ed < byYear[y][id].edition) {
          byYear[y][id].edition = ed;
        }
      }
      if (firstYear[id] == null || y < firstYear[id]) firstYear[id] = y;
    });
    return { byYear: byYear, firstYear: firstYear };
  }

  /**
   * Classify entries change between priorYear and year.
   * mode "yoy" (default): New = first edition in `year`; Returning = ran
   * earlier, missed priorYear.
   * mode "period": New = first ever appearance after priorYear; Returning =
   * existed before priorYear but was absent that year.
   */
  function driverPartsBetween(idx, priorYear, year, mode) {
    var parts = emptyDriverParts();
    var cur = (idx.byYear[year]) || {};
    var prev = priorYear != null ? ((idx.byYear[priorYear]) || {}) : {};
    var firstYear = idx.firstYear || {};
    var periodMode = mode === "period";
    Object.keys(cur).forEach(function (id) {
      var c = cur[id];
      if (prev[id]) {
        addParts(parts, "ex", c.entries - prev[id].entries);
        return;
      }
      var first = firstYear[id];
      var isNew;
      if (periodMode) {
        isNew = first == null || first > priorYear;
      } else {
        isNew = c.edition === 1 || first === year;
      }
      addParts(parts, isNew ? "nw" : "rt", c.entries);
    });
    Object.keys(prev).forEach(function (id) {
      if (!cur[id]) addParts(parts, "gn", -prev[id].entries);
    });
    return parts;
  }

  function partsNet(parts) {
    return (parts.ex || 0) + (parts.nw || 0) + (parts.rt || 0) + (parts.gn || 0);
  }

  function periodChange(series) {
    var rows = (series || []).filter(function (p) {
      return p && !p.missing && p.entries != null && isFinite(p.entries);
    });
    if (!rows.length) {
      return {
        startYear: null,
        endYear: null,
        start: null,
        end: null,
        abs: null,
        pct: null,
        isNew: false
      };
    }
    var start = rows[0];
    var end = rows[rows.length - 1];
    var abs = end.entries - start.entries;
    var pct = start.entries ? abs / start.entries : null;
    // New = no entries in the first calendar year of the requested series range.
    var rangeStartYear = series && series[0] ? series[0].year : null;
    var presentInStartYear = rows.some(function (p) {
      return p.year === rangeStartYear;
    });
    return {
      startYear: start.year,
      endYear: end.year,
      start: start.entries,
      end: end.entries,
      abs: abs,
      pct: pct,
      isNew: !presentInStartYear
    };
  }

  function eventsRelevant(series) {
    var max = 0;
    (series || []).forEach(function (p) {
      if (!p || p.missing || p.events == null) return;
      if (p.events > max) max = p.events;
    });
    return max > 2;
  }

  /**
   * Active / New / Ended (or paused) event list for the "Events in period" card.
   * Open/partial end years use status "paused" instead of "ended".
   */
  function eventsInPeriod(editions, geoFilter, range, dataThrough) {
    var from = range && range.from != null ? Number(range.from) : null;
    var to = range && range.to != null ? Number(range.to) : null;
    var endPartial = to != null && isPartialYear(to, dataThrough);
    var byId = {};
    (editions || []).forEach(function (e) {
      if (geoFilter && !matchesGeo(e, geoFilter)) return;
      var id = e.event_id != null ? String(e.event_id) : null;
      if (id == null) return;
      var y = Number(e.year);
      if (from != null && y < from) return;
      if (to != null && y > to) return;
      if (!byId[id]) {
        byId[id] = {
          key: id,
          name: e.name || ("Event " + id),
          firstYear: y,
          lastYear: y,
          debutYear: e.edition === 1 ? y : null,
          sample: e
        };
      } else {
        if (y < byId[id].firstYear) byId[id].firstYear = y;
        if (y > byId[id].lastYear) byId[id].lastYear = y;
        if (e.edition === 1) byId[id].debutYear = y;
        byId[id].name = e.name || byId[id].name;
      }
    });
    var endYear = to;
    return Object.keys(byId).map(function (id) {
      var o = byId[id];
      var status;
      if (endYear != null && o.lastYear < endYear) {
        status = endPartial ? "paused" : "ended";
      } else if (o.debutYear != null && from != null && o.debutYear > from) {
        status = "new";
      } else if (o.debutYear != null && from == null) {
        status = "new";
      } else {
        status = "active";
      }
      return {
        key: o.key,
        name: o.name,
        status: status,
        firstYear: o.firstYear,
        lastYear: o.lastYear,
        year: status === "new"
          ? o.debutYear
          : (status === "ended" || status === "paused" ? o.lastYear : null),
        sample: o.sample
      };
    }).sort(function (a, b) {
      return String(a.name).localeCompare(String(b.name));
    });
  }

  /**
   * Largest |bucket| across yearly driver rows (for Year-by-year summary).
   */
  function yearlyLargestDriver(yearly) {
    var peak = null;
    (yearly || []).forEach(function (y) {
      var parts = y.parts || {};
      ["ex", "nw", "rt", "gn"].forEach(function (k) {
        var v = parts[k] || 0;
        if (!v) return;
        if (!peak || Math.abs(v) > Math.abs(peak.value)) {
          peak = {
            year: y.year,
            partial: !!y.partial,
            key: k,
            value: v,
            net: y.net
          };
        }
      });
    });
    return peak;
  }

  /**
   * Build compare key list: focus is separate; cmp holds up to maxKeys others.
   */
  function normalizeCompareSelection(focusKey, compareKeys, maxKeys) {
    var max = maxKeys != null ? Number(maxKeys) : 4;
    var focus = focusKey != null && focusKey !== "" ? String(focusKey) : null;
    var cmp = [];
    (compareKeys || []).forEach(function (k) {
      var key = String(k);
      if (!key || (focus && key === focus)) return;
      if (cmp.indexOf(key) >= 0) return;
      if (cmp.length < max) cmp.push(key);
    });
    var selected = [];
    if (focus) selected.push(focus);
    cmp.forEach(function (k) { selected.push(k); });
    return { focus: focus, compare: cmp, selected: selected };
  }

  /**
   * Yearly + whole-period driver breakdown for a geo slice.
   * @returns {{ yearly: object[], period: object }}
   */
  function driverBreakdown(editions, geoFilter, range, dataThrough) {
    var years = yearsInRange(range && range.from, range && range.to);
    var idx = eventYearIndex(editions, geoFilter);
    var yearly = [];
    for (var i = 1; i < years.length; i++) {
      var year = years[i];
      var prior = years[i - 1];
      var parts = driverPartsBetween(idx, prior, year);
      yearly.push({
        year: year,
        priorYear: prior,
        partial: isPartialYear(year, dataThrough),
        parts: parts,
        net: partsNet(parts)
      });
    }
    var startYear = years[0];
    var endYear = years[years.length - 1];
    var periodParts = driverPartsBetween(idx, startYear, endYear, "period");
    var startMap = idx.byYear[startYear] || {};
    var endMap = idx.byYear[endYear] || {};
    function sumMap(m) {
      return Object.keys(m).reduce(function (s, id) { return s + (m[id].entries || 0); }, 0);
    }
    var nExisting = 0;
    var nNew = 0;
    var nReturning = 0;
    Object.keys(endMap).forEach(function (id) {
      if (startMap[id]) {
        nExisting += 1;
        return;
      }
      if (idx.firstYear[id] == null || idx.firstYear[id] > startYear) nNew += 1;
      else nReturning += 1;
    });
    return {
      yearly: yearly,
      period: {
        startYear: startYear,
        endYear: endYear,
        start: sumMap(startMap),
        end: sumMap(endMap),
        parts: periodParts,
        net: partsNet(periodParts),
        partial: isPartialYear(endYear, dataThrough),
        nExisting: nExisting,
        nNew: nNew,
        nReturning: nReturning,
        nGone: Object.keys(startMap).filter(function (id) { return !endMap[id]; }).length
      }
    };
  }

  return {
    DYNAMICS_RULES: DYNAMICS_RULES,
    TOTAL_COLOR: TOTAL_COLOR,
    OTHER_COLOR: OTHER_COLOR,
    AVG_COLOR: AVG_COLOR,
    PALETTE: PALETTE,
    parseThroughYearMonth: parseThroughYearMonth,
    isPartialYear: isPartialYear,
    yearsInRange: yearsInRange,
    clampPeriod: clampPeriod,
    matchesGeo: matchesGeo,
    filterEditions: filterEditions,
    seriesByYear: seriesByYear,
    periodAverages: periodAverages,
    periodChange: periodChange,
    eventsRelevant: eventsRelevant,
    eventsInPeriod: eventsInPeriod,
    yearlyLargestDriver: yearlyLargestDriver,
    normalizeCompareSelection: normalizeCompareSelection,
    driverBreakdown: driverBreakdown,
    grainKey: grainKey,
    grainLabel: grainLabel,
    naturalGrain: naturalGrain,
    allowedGrains: allowedGrains,
    breakdown: breakdown,
    haversineKm: haversineKm,
    dateRangesOverlap: dateRangesOverlap,
    concurrentEditions: concurrentEditions,
    divisionCounts: divisionCounts,
    editionFlags: editionFlags,
    editionCauseFlags: editionCauseFlags,
    flagsByEditionKey: flagsByEditionKey,
    editionMonthLabel: editionMonthLabel,
    editionKey: editionKey,
    findTiersRow: findTiersRow,
    eventEditionSeries: eventEditionSeries,
    sparklinePath: sparklinePath,
    lineChartModel: lineChartModel,
    colorForIndex: colorForIndex
  };
});
