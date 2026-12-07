/**
 * Event Trends Dynamics L2 panel renderer.
 * Expects window.EGDynamics. Host API is passed to bind/render.
 */
(function (root) {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtN(n) {
    if (n == null || !isFinite(n)) return "—";
    return Math.round(n).toLocaleString("en-US");
  }

  function fmt1(n) {
    if (n == null || !isFinite(n)) return "—";
    return (Math.round(n * 10) / 10).toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1
    });
  }

  function fmtPct(n) {
    if (n == null || !isFinite(n)) return "—";
    var s = (n >= 0 ? "+" : "") + Math.round(n * 100) + "%";
    return s;
  }

  function pathD(pts) {
    if (!pts || !pts.length) return "";
    return pts.map(function (p, i) {
      return (i ? "L" : "M") + p.x.toFixed(1) + "," + p.y.toFixed(1);
    }).join(" ");
  }

  function tierColor(tier) {
    var t = Number(tier);
    if (!isFinite(t)) return "#94a3b8";
    var map = {
      1: "#7c3aed",
      2: "#2563eb",
      3: "#059669",
      4: "#d97706",
      5: "#db2777",
      6: "#64748b"
    };
    return map[t] || "#94a3b8";
  }

  function segPts(seg) {
    // lineChartModel returns { pts, partial }; tolerate legacy bare arrays.
    return Array.isArray(seg) ? seg : (seg && seg.pts) || [];
  }

  function segPartial(seg) {
    return !!(seg && !Array.isArray(seg) && seg.partial);
  }

  function yearTickLabel(y) {
    var s = String(y);
    // Edition charts use month labels ("Sep 2025") — leave non-year strings alone.
    if (s.indexOf("/") !== -1 || s.indexOf(" ") !== -1) return s;
    var n = Number(y);
    if (!isFinite(n)) return s;
    // Partial calendar year is tagged on the model via partial last points;
    // the tick itself gets a short "YTD" suffix when the year matches.
    return s;
  }

  var CAUSE_MARK = {
    venue_move: { sym: "V", color: "#b45309", label: "Venue" },
    date_shift: { sym: "D", color: "#1d4ed8", label: "Dates" },
    concurrent: { sym: "S", color: "#7c3aed", label: "Same weekend" },
    gap: { sym: "G", color: "#64748b", label: "Gap" }
  };

  function causeMark(flag) {
    if (!flag) return null;
    if (CAUSE_MARK[flag.id]) return CAUSE_MARK[flag.id];
    if (String(flag.id).indexOf("div_drop_") === 0) {
      return { sym: "↓", color: "#be123c", label: "Division drop" };
    }
    return { sym: "!", color: "#64748b", label: flag.label || flag.id };
  }

  function pickYearTicks(years) {
    var n = (years || []).length;
    if (n <= 4) {
      return years.map(function (y, i) { return i; });
    }
    // First, ~middle, last — avoid 2025/2026 collision on dense ranges.
    var mid = Math.floor((n - 1) / 2);
    var idxs = [0, mid, n - 1];
    if (n >= 7) {
      var q = Math.floor((n - 1) / 3);
      idxs = [0, q, Math.min(n - 1, q * 2), n - 1];
    }
    // Deduplicate while preserving order.
    var seen = {};
    return idxs.filter(function (i) {
      if (seen[i]) return false;
      seen[i] = true;
      return true;
    });
  }

  function renderLineSvg(model, highlightKey, opts) {
    opts = opts || {};
    var tierDots = !!opts.tierDots;
    var parts = [];
    parts.push(
      '<svg class="dyn-chart-svg" viewBox="0 0 ' + model.width + " " +
      model.height + '" role="img" aria-hidden="true">'
    );
    // Zero baseline.
    parts.push(
      '<line x1="' + model.padL + '" x2="' + (model.width - model.padR) +
      '" y1="' + model.yAt(0).toFixed(1) + '" y2="' + model.yAt(0).toFixed(1) +
      '" stroke="#e2e8f0" stroke-width="1"/>'
    );
    // Hover guide (updated from JS).
    parts.push(
      '<line class="dyn-year-guide" x1="0" x2="0" y1="' + model.padT +
      '" y2="' + (model.height - model.padB) +
      '" stroke="#94a3b8" stroke-width="1" opacity="0" />'
    );
    // Solid lines; open/partial year drawn dashed with a hollow end mark.
    model.lines.forEach(function (line) {
      var dim = !!(highlightKey && String(line.key) !== String(highlightKey));
      var op = dim ? 0.14 : 1;
      var sw = dim ? 1.2 : (highlightKey ? 2.35 : 1.8);
      (line.segs || []).forEach(function (seg) {
        var pts = segPts(seg);
        var partial = segPartial(seg);
        if (pts.length >= 2) {
          parts.push(
            '<path data-line="' + esc(line.key) + '" d="' + pathD(pts) +
            '" fill="none" stroke="' + esc(line.color) +
            '" stroke-width="' + sw + '" opacity="' + op +
            '" stroke-linecap="round" stroke-linejoin="round"' +
            (partial ? ' stroke-dasharray="4 3"' : "") + "/>"
          );
        } else if (pts.length === 1) {
          parts.push(
            '<circle data-line="' + esc(line.key) + '" cx="' +
            pts[0].x.toFixed(1) + '" cy="' + pts[0].y.toFixed(1) +
            '" r="2.5" fill="' + (partial ? "#fff" : esc(line.color)) +
            '" stroke="' + esc(line.color) + '" stroke-width="1.4" opacity="' +
            op + '"/>'
          );
        }
        // Hollow mark on the last point of a partial segment.
        if (partial && pts.length) {
          var last = pts[pts.length - 1];
          parts.push(
            '<circle data-line="' + esc(line.key) + '" cx="' +
            last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) +
            '" r="3" fill="#fff" stroke="' + esc(line.color) +
            '" stroke-width="1.5" opacity="' + op + '"/>'
          );
        }
      });
    });
    if (tierDots) {
      model.lines.forEach(function (line) {
        line.points.forEach(function (p) {
          var src = p.meta || {};
          var info = src.meta || src;
          var tier = info.tier;
          parts.push(
            '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) +
            '" r="3.5" fill="' + esc(tierColor(tier)) +
            '" stroke="#fff" stroke-width="0.8">' +
            "<title>" + esc(line.label) + " · tier " +
            esc(String(tier || "—")) + " · " + esc(fmtN(p.v)) +
            "</title></circle>"
          );
        });
      });
    }
    if (opts.causeMarkers) {
      model.lines.forEach(function (line) {
        line.points.forEach(function (p) {
          var src = p.meta || {};
          var info = src.meta || src;
          var flags = info.flags || [];
          if (!flags.length) return;
          var edKey = info.editionKey;
          var tip = flags.map(function (f) {
            return f.label + (f.detail ? " (" + f.detail + ")" : "");
          }).join(" · ");
          var kinds = [];
          var seen = {};
          flags.forEach(function (f) {
            var m = causeMark(f);
            var k = m.label;
            if (seen[k]) return;
            seen[k] = true;
            kinds.push(m);
          });
          kinds.slice(0, 3).forEach(function (m, mi) {
            var cx = p.x;
            var cy = p.y - 10 - mi * 11;
            parts.push(
              '<g class="dyn-cause-mark"' +
              (edKey ? ' data-dyn-edition="' + esc(edKey) + '"' : "") +
              ' transform="translate(' + cx.toFixed(1) + "," + cy.toFixed(1) + ')">' +
              '<circle r="6" fill="' + esc(m.color) + '" opacity="0.92"/>' +
              '<text text-anchor="middle" dy="3.5" font-size="7" font-weight="700" fill="#fff">' +
              esc(m.sym) + "</text>" +
              "<title>" + esc(tip) + "</title></g>"
            );
          });
        });
      });
    }
    // Invisible year hit strips for shared tooltip.
    model.years.forEach(function (y, i) {
      var x = model.xAt(i);
      var half = model.years.length > 1
        ? Math.abs(model.xAt(1) - model.xAt(0)) / 2
        : 16;
      parts.push(
        '<rect class="dyn-year-hit" data-year-idx="' + i +
        '" data-year="' + esc(String(y)) + '" x="' + (x - half).toFixed(1) +
        '" y="' + model.padT + '" width="' + (half * 2).toFixed(1) +
        '" height="' + (model.height - model.padT - model.padB) +
        '" fill="transparent"/>'
      );
    });
    // Sparse x ticks; mark partial calendar year as YTD.
    var tickIdx = pickYearTicks(model.years);
    var lastYear = model.years.length ? model.years[model.years.length - 1] : null;
    var lastIsPartial = false;
    model.lines.forEach(function (line) {
      var pt = lastYear != null && line.byYear && line.byYear[String(lastYear)];
      if (pt && pt.partial) lastIsPartial = true;
    });
    tickIdx.forEach(function (i) {
      var y = model.years[i];
      var x = model.xAt(i);
      var label = yearTickLabel(y);
      if (lastIsPartial && i === model.years.length - 1 && String(label).indexOf("/") === -1) {
        label = String(y) + " YTD";
      }
      var anchor = i === 0 ? "start" : (i === model.years.length - 1 ? "end" : "middle");
      parts.push(
        '<text x="' + x.toFixed(1) + '" y="' + (model.height - 6) +
        '" text-anchor="' + anchor + '" font-size="9" fill="#94a3b8">' +
        esc(String(label)) + "</text>"
      );
    });
    parts.push(
      '<text x="4" y="' + (model.padT + 8) +
      '" font-size="9" fill="#94a3b8">' + esc(fmtN(model.max)) + "</text>"
    );
    parts.push(
      '<text x="4" y="' + (model.height - model.padB) +
      '" font-size="9" fill="#94a3b8">' + esc(fmtN(0)) + "</text>"
    );
    parts.push("</svg>");
    return parts.join("");
  }

  function geoFilterFromHost(host) {
    var s = host.state;
    var g = {};
    if (s.continent) g.continent = s.continent;
    if (s.country) g.country = s.country;
    if (s.regionState) g.state = s.regionState;
    if (s.city) g.city = s.city;
    if (s.dynEventId != null) g.event_id = s.dynEventId;
    return g;
  }

  function scopeTitle(host) {
    var s = host.state;
    if (s.dynEditionKey) return "Edition";
    if (s.dynEventId != null) {
      var eds = host.editions().filter(function (e) {
        return Number(e.event_id) === Number(s.dynEventId);
      });
      return (eds[0] && eds[0].name) || ("Event " + s.dynEventId);
    }
    if (s.city) return s.city;
    if (s.regionState) return s.regionState;
    if (s.country) return s.country;
    if (s.continent) return s.continent;
    return "World";
  }

  function crumbHtml(host) {
    var s = host.state;
    var parts = [];
    function add(label, action, current) {
      if (parts.length) parts.push('<span class="sep">/</span>');
      if (current) {
        parts.push('<button type="button" disabled>' + esc(label) + "</button>");
      } else {
        parts.push(
          '<button type="button" data-dyn-jump="' + esc(action) + '">' +
          esc(label) + "</button>"
        );
      }
    }
    add("World", "world", !s.continent && !s.dynEventId);
    if (s.continent) {
      add(s.continent, "continent", !!s.continent && !s.country && !s.dynEventId);
    }
    if (s.country) {
      add(s.country, "country", !!s.country && !s.regionState && !s.city && !s.dynEventId);
    }
    if (s.regionState) {
      add(s.regionState, "state", !!s.regionState && !s.city && !s.dynEventId);
    }
    if (s.city) {
      add(s.city, "city", !!s.city && s.dynEventId == null);
    }
    if (s.dynEventId != null) {
      add(scopeTitle(host), "event", s.dynEditionKey == null);
    }
    if (s.dynEditionKey) {
      add(s.dynEditionKey, "edition", true);
    }
    return parts.join("");
  }

  var GRAIN_LABELS = {
    continent: "Continents",
    country: "Countries",
    region: "Regions",
    state: "States",
    city: "Cities",
    event: "Events"
  };

  function yearOptsHtml(years, selected) {
    return years.map(function (y) {
      return '<option value="' + y + '"' +
        (Number(y) === Number(selected) ? " selected" : "") + ">" +
        y + "</option>";
    }).join("");
  }

  function headControlsHtml(host) {
    var s = host.state;
    var years = host.years();
    // Grain lives in the table toolbar (Monitor-style). Years stay in the head.
    return '<select id="dynFrom" class="wsdc-select" aria-label="From year">' +
      yearOptsHtml(years, s.dynFrom) + "</select>" +
      '<select id="dynTo" class="wsdc-select" aria-label="To year">' +
      yearOptsHtml(years, s.dynTo) + "</select>";
  }


  var COMPARE_MAX = 4;
  var DRIVER_LABELS = {
    ex: "Existing",
    nw: "New",
    rt: "Returning",
    gn: "Paused / ended"
  };
  var DRIVER_COLORS = {
    ex: "#868e96",
    nw: "#1f8a65",
    rt: "#7b64b8",
    gn: "#c04848"
  };
  var METRIC_OPTS = [
    { id: "entries", label: "Entries / year", fmt: "n", seriesKey: "entries" },
    { id: "events", label: "Events / year", fmt: "n", seriesKey: "events" },
    { id: "entriesPerEvent", label: "Entries / event", fmt: "1", seriesKey: "entriesPerEvent" }
  ];

  function metricMeta(id) {
    for (var i = 0; i < METRIC_OPTS.length; i++) {
      if (METRIC_OPTS[i].id === id) return METRIC_OPTS[i];
    }
    return METRIC_OPTS[0];
  }

  function fmtMetric(fmt, n) {
    return fmt === "1" ? fmt1(n) : fmtN(n);
  }

  function fmtSigned(n) {
    if (n == null || !isFinite(n)) return "—";
    var abs = Math.abs(Math.round(n));
    return (n > 0 ? "+" : n < 0 ? "−" : "") + abs.toLocaleString("en-US");
  }

  function focusKeyOf(host) {
    return host.state.dynFocusKey != null && host.state.dynFocusKey !== ""
      ? String(host.state.dynFocusKey)
      : null;
  }

  function compareKeysOf(host) {
    var EG = root.EGDynamics;
    if (!Array.isArray(host.state.dynCompareKeys)) host.state.dynCompareKeys = [];
    var norm = EG.normalizeCompareSelection(
      focusKeyOf(host), host.state.dynCompareKeys, COMPARE_MAX
    );
    host.state.dynCompareKeys = norm.compare;
    return norm.compare;
  }

  function selectedKeys(host) {
    var EG = root.EGDynamics;
    return EG.normalizeCompareSelection(
      focusKeyOf(host), compareKeysOf(host), COMPARE_MAX
    ).selected;
  }

  function compareMode(host) {
    return selectedKeys(host).length > 1;
  }

  function findRow(bd, key) {
    if (!bd || key == null) return null;
    var rows = bd.rows || [];
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].key) === String(key)) return rows[i];
    }
    return null;
  }

  function scopeLabel(host, bd) {
    var focus = focusKeyOf(host);
    if (focus) {
      var row = findRow(bd, focus);
      return (row && row.label) || focus;
    }
    return scopeTitle(host);
  }

  function periodLabel(host, suffix) {
    var s = host.state;
    var from = s.dynFrom;
    var to = s.dynTo;
    var through = host.dataThrough();
    var toLabel = String(to);
    if (root.EGDynamics.isPartialYear(to, through)) toLabel += " YTD";
    return String(from) + " – " + toLabel + (suffix ? " · " + suffix : "");
  }

  function deltaHtml(change) {
    if (!change || change.abs == null || !isFinite(change.abs)) {
      return '<div class="dyn-kpi__delta dyn-muted">—</div>';
    }
    var flat = change.pct != null && Math.abs(change.pct) < 0.02;
    var cls = flat ? "is-flat" : (change.abs >= 0 ? "is-up" : "is-down");
    var arrow = flat ? "■" : (change.abs >= 0 ? "▲" : "▼");
    var pct = change.pct == null ? "" :
      (" · " + (change.pct >= 0 ? "+" : "−") + Math.round(Math.abs(change.pct) * 100) + "%");
    return '<div class="dyn-kpi__delta ' + cls + '">' +
      '<span class="dyn-kpi__delta-main">' + arrow + " " + esc(fmtSigned(change.abs)) +
      esc(pct) + "</span>" +
      '<span class="dyn-kpi__delta-vs">vs ' + esc(String(change.startYear)) + "</span></div>";
  }

  function buildSeriesList(bd, host) {
    var EG = root.EGDynamics;
    var keys = selectedKeys(host);
    if (!keys.length) {
      return [{
        key: "__total__",
        label: "Total",
        color: EG.TOTAL_COLOR,
        points: bd.total || [],
        avg: null
      }];
    }
    return keys.map(function (key, i) {
      var row = findRow(bd, key);
      if (!row) return null;
      return {
        key: row.key,
        label: row.label,
        color: EG.colorForIndex(i),
        points: row.series,
        avg: null
      };
    }).filter(Boolean);
  }

  function enrichChartSvg(model, metric, avgs, change, compare) {
    // Nastengraph-style annotations on a single-series card chart.
    if (compare || !model.lines.length) return renderLineSvg(model, null);
    var line = model.lines[0];
    var pts = line.points || [];
    if (!pts.length) return renderLineSvg(model, null);
    var svg = renderLineSvg(model, null);
    var avg = avgs && avgs[metric];
    var extras = [];
    if (avg != null && isFinite(avg) && model.yAt) {
      var ay = model.yAt(avg);
      extras.push(
        '<line x1="' + model.padL + '" x2="' + (model.width - model.padR) +
        '" y1="' + ay.toFixed(1) + '" y2="' + ay.toFixed(1) +
        '" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4 3"/>' +
        '<text x="' + (model.width - model.padR + 2) + '" y="' + (ay + 3).toFixed(1) +
        '" font-size="9" fill="#94a3b8">avg</text>'
      );
    }
    var iMin = -1;
    var iMax = -1;
    pts.forEach(function (p, i) {
      if (iMin < 0 || p.v < pts[iMin].v) iMin = i;
      if (iMax < 0 || p.v > pts[iMax].v) iMax = i;
    });
    if (pts.length > 2 && iMin >= 0 && iMin !== pts.length - 1) {
      extras.push(
        '<text x="' + pts[iMin].x.toFixed(1) + '" y="' + (pts[iMin].y + 11).toFixed(1) +
        '" text-anchor="middle" font-size="9" fill="#c04848">' +
        esc(fmtMetric(metric === "entriesPerEvent" ? "1" : "n", pts[iMin].v)) + "</text>"
      );
    }
    if (pts.length > 2 && iMax >= 0 && iMax !== pts.length - 1) {
      extras.push(
        '<text x="' + pts[iMax].x.toFixed(1) + '" y="' + (pts[iMax].y - 5).toFixed(1) +
        '" text-anchor="middle" font-size="9" fill="#1f8a65">' +
        esc(fmtMetric(metric === "entriesPerEvent" ? "1" : "n", pts[iMax].v)) + "</text>"
      );
    }
    var last = pts[pts.length - 1];
    if (last) {
      extras.push(
        '<text x="' + (last.x + 5).toFixed(1) + '" y="' + (last.y - 4).toFixed(1) +
        '" font-size="10" font-weight="600" fill="#0b1221">' +
        esc(fmtMetric(metric === "entriesPerEvent" ? "1" : "n", last.v)) + "</text>" +
        (last.partial
          ? ('<text x="' + (last.x + 5).toFixed(1) + '" y="' + (last.y + 8).toFixed(1) +
            '" font-size="8" fill="#94a3b8">YTD</text>')
          : "")
      );
    }
    // Light area under the first non-partial segment.
    var area = "";
    (line.segs || []).forEach(function (seg) {
      var sp = segPts(seg);
      if (segPartial(seg) || sp.length < 2) return;
      if (area) return;
      var d = pathD(sp) +
        "L" + sp[sp.length - 1].x.toFixed(1) + "," + model.yAt(0).toFixed(1) +
        "L" + sp[0].x.toFixed(1) + "," + model.yAt(0).toFixed(1) + "Z";
      area = '<path d="' + d + '" fill="#eef2f7" opacity="0.9"/>';
    });
    return svg.replace(">", ">" + area + extras.join(""), 1);
  }

  function metricPeriodChange(series, metric) {
    var rows = (series || []).filter(function (p) {
      return p && !p.missing && p[metric] != null && isFinite(p[metric]);
    });
    if (!rows.length) {
      return { startYear: null, abs: null, pct: null };
    }
    var start = rows[0];
    var end = rows[rows.length - 1];
    var abs = end[metric] - start[metric];
    var pct = start[metric] ? abs / start[metric] : null;
    return { startYear: start.year, endYear: end.year, start: start[metric], end: end[metric], abs: abs, pct: pct };
  }

  function metricCard(host, bd, years, meta, seriesList, scopeName, compare) {
    var EG = root.EGDynamics;
    var focus = focusKeyOf(host);
    var row = focus ? findRow(bd, focus) : null;
    var series = row ? row.series : bd.total;
    var avgs = row ? (row.averages || EG.periodAverages(series)) : EG.periodAverages(bd.total);
    var change = metricPeriodChange(series, meta.id);
    var model = EG.lineChartModel(seriesList, {
      metric: meta.id,
      years: years,
      width: 300,
      height: 150,
      padL: 28,
      padR: compare ? 10 : 36,
      padT: 14,
      padB: 22
    });
    var tipYears = years.map(function (y, i) {
      return {
        year: y,
        x: model.xAt(i),
        rows: model.lines.map(function (line) {
          var pt = line.byYear && line.byYear[String(y)];
          return {
            key: line.key,
            label: line.label,
            color: line.color,
            value: pt ? pt.v : null
          };
        })
      };
    });
    var head =
      '<div class="dyn-metric-card" data-metric="' + esc(meta.id) + '">' +
      '<div class="dyn-metric-card__period">' +
      esc(compare ? periodLabel(host, "avg per year") : (scopeName + " · " + periodLabel(host))) +
      "</div>" +
      '<div class="dyn-metric-card__name">' + esc(meta.label) + "</div>";
    var body;
    if (compare) {
      body = '<div class="dyn-chart">' +
        renderLineSvg(model, null) +
        '<script type="application/json" class="dyn-chart-tipdata">' +
        JSON.stringify(tipYears).replace(/</g, "\\u003c") +
        "</script></div>";
    } else {
      body =
        '<div class="dyn-metric-card__val">' + esc(fmtMetric(meta.fmt, avgs[meta.id])) + "</div>" +
        deltaHtml(change) +
        '<div class="dyn-chart">' +
        enrichChartSvg(model, meta.id, avgs, change, false) +
        '<script type="application/json" class="dyn-chart-tipdata">' +
        JSON.stringify(tipYears).replace(/</g, "\\u003c") +
        "</script></div>";
    }
    return head + body + "</div>";
  }

  function eventsInPeriodCard(host, events, scopeName) {
    var groups = [
      { id: "active", label: "Active", cls: "", items: [] },
      { id: "new", label: "New", cls: "is-up", items: [] },
      { id: "paused", label: "Not held yet or paused", cls: "is-down", items: [] },
      { id: "ended", label: "Ended", cls: "is-down", items: [] }
    ];
    (events || []).forEach(function (e) {
      var g = groups[0];
      if (e.status === "new") g = groups[1];
      else if (e.status === "paused") g = groups[2];
      else if (e.status === "ended") g = groups[3];
      g.items.push(e);
    });
    var lists = groups.filter(function (g) { return g.items.length; }).map(function (g) {
      return '<div class="dyn-events-group">' +
        '<div class="dyn-events-group__lbl ' + g.cls + '">' + esc(g.label) + "</div>" +
        g.items.map(function (e) {
          var side = e.status === "new" ? ("since " + e.year) :
            (e.status === "ended" || e.status === "paused" ? ("last " + e.year) : "");
          return '<div class="dyn-events-row"><span>' + esc(e.name) +
            "</span><span class=\"dyn-muted\">" + esc(side) + "</span></div>";
        }).join("") +
        "</div>";
    }).join("");
    return '<div class="dyn-metric-card dyn-metric-card--events">' +
      '<div class="dyn-metric-card__period">' + esc(scopeName + " · " + periodLabel(host)) + "</div>" +
      '<div class="dyn-metric-card__name">Events in period</div>' +
      '<div class="dyn-metric-card__val">' + esc(fmtN((events || []).length)) + "</div>" +
      '<div class="dyn-muted dyn-metric-card__note">1–2 events per year · chart hidden</div>' +
      '<div class="dyn-events-list">' + lists + "</div></div>";
  }

  function chipsHtml(host, bd) {
    var focus = focusKeyOf(host);
    var cmp = compareKeysOf(host);
    if (!focus && !cmp.length) return "";
    var EG = root.EGDynamics;
    var keys = selectedKeys(host);
    var parts = [];
    if (focus) {
      var row = findRow(bd, focus);
      var color = compareMode(host) ? EG.colorForIndex(keys.indexOf(focus)) : null;
      parts.push(
        '<button type="button" class="dyn-chip" data-dyn-clear-focus="1">' +
        '<span' + (color ? ' style="color:' + esc(color) + '"' : "") + ">" +
        esc((row && row.label) || focus) + "</span> ×</button>"
      );
    }
    cmp.forEach(function (k) {
      if (k === focus) return;
      var row = findRow(bd, k);
      var color = EG.colorForIndex(keys.indexOf(k));
      parts.push(
        '<button type="button" class="dyn-chip" data-dyn-clear-cmp="' + esc(k) + '">' +
        '<span style="color:' + esc(color) + '">' + esc((row && row.label) || k) +
        "</span> ×</button>"
      );
    });
    parts.push('<button type="button" class="dyn-chip-reset" data-dyn-reset-sel="1">Reset</button>');
    return '<div class="dyn-chips">' + parts.join("") + "</div>";
  }

  function driversBlockHtml(host, drivers, scopeName) {
    if (!drivers || !drivers.period) return "";
    var view = host.state.dynDriverView === "period" ? "period" : "years";
    var period = drivers.period;
    var parts = period.parts || {};
    var biggest = ["nw", "ex", "rt", "gn"].sort(function (a, b) {
      return Math.abs(parts[b] || 0) - Math.abs(parts[a] || 0);
    })[0];
    var summary;
    if (view === "period") {
      summary = esc(scopeName) + ", " + esc(String(period.startYear)) +
        " → " + esc(String(period.endYear)) + (period.partial ? " YTD" : "") +
        ": <strong>" + esc(fmtSigned(period.net)) +
        "</strong> entries. Largest driver: " +
        esc(DRIVER_LABELS[biggest] || "—") + " (" +
        esc(fmtSigned(parts[biggest] || 0)) + ").";
    } else {
      var EG = root.EGDynamics;
      var peak = EG.yearlyLargestDriver(drivers.yearly || []);
      if (peak) {
        summary = esc(scopeName) + ": largest driver in " +
          esc(String(peak.year)) + (peak.partial ? " YTD" : "") +
          " was " + esc(DRIVER_LABELS[peak.key] || peak.key) +
          " (" + esc(fmtSigned(peak.value)) + ").";
      } else {
        summary = esc(scopeName) + ": no year-to-year entry changes in this period.";
      }
    }
    var chart = view === "period"
      ? periodWaterfallSvg(period)
      : yearlyDriversSvg(drivers.yearly || []);
    var legend = ["ex", "nw", "rt", "gn"].map(function (k) {
      return '<span><i class="dyn-chart__swatch" style="background:' +
        DRIVER_COLORS[k] + '"></i>' + esc(DRIVER_LABELS[k]) + "</span>";
    }).join("");
    return '<div class="dyn-drivers">' +
      '<div class="dyn-drivers__head">' +
      '<p class="dyn-drivers__summary">' + summary + "</p>" +
      '<div class="dyn-seg" role="group" aria-label="Drivers view">' +
      '<button type="button" data-dyn-dview="years" aria-pressed="' +
      (view === "years" ? "true" : "false") + '">Year by year</button>' +
      '<button type="button" data-dyn-dview="period" aria-pressed="' +
      (view === "period" ? "true" : "false") + '">Whole period</button>' +
      "</div></div>" +
      chart +
      '<div class="dyn-drivers__legend">' + legend + "</div></div>";
  }

  function driverPartsTip(parts, net, title) {
    var rows = ["ex", "nw", "rt", "gn"].map(function (k) {
      var v = (parts && parts[k]) || 0;
      if (!v) return "";
      return '<div class="dyn-float-tip__row">' +
        '<i class="dyn-chart__swatch" style="background:' + DRIVER_COLORS[k] + '"></i>' +
        "<span>" + esc(DRIVER_LABELS[k]) + "</span>" +
        "<strong>" + esc(fmtSigned(v)) + "</strong></div>";
    }).join("");
    return '<div class="dyn-float-tip__y">' + esc(title || "") + "</div>" + rows +
      '<div class="dyn-float-tip__row dyn-float-tip__net"><span>Net</span><strong>' +
      esc(fmtSigned(net)) + "</strong></div>";
  }

  function yearlyDriversSvg(yearly) {
    var W = 760;
    var H = 220;
    var left = 48;
    var right = 12;
    var top = 20;
    var bottom = 28;
    var ext = 1;
    yearly.forEach(function (y) {
      var pos = 0;
      var neg = 0;
      ["ex", "nw", "rt", "gn"].forEach(function (k) {
        var v = (y.parts && y.parts[k]) || 0;
        if (v > 0) pos += v;
        else neg += -v;
      });
      if (pos > ext) ext = pos;
      if (neg > ext) ext = neg;
    });
    var lim = Math.ceil((ext * 1.15) / 100) * 100 || 100;
    function yAt(v) {
      return top + ((lim - v) / (2 * lim)) * (H - top - bottom);
    }
    var band = (W - left - right) / Math.max(yearly.length, 1);
    var bw = Math.min(band * 0.5, 32);
    var parts = [
      '<svg class="dyn-drivers-svg" viewBox="0 0 ' + W + " " + H +
      '" role="img" aria-label="Year-over-year entries change by driver">'
    ];
    [-lim, 0, lim].forEach(function (v) {
      parts.push(
        '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + yAt(v).toFixed(1) +
        '" y2="' + yAt(v).toFixed(1) + '" stroke="' + (v === 0 ? "#94a3b8" : "#eef2f7") + '"/>' +
        '<text x="' + (left - 6) + '" y="' + (yAt(v) + 3).toFixed(1) +
        '" text-anchor="end" font-size="10" fill="#94a3b8">' +
        esc(v === 0 ? "0" : fmtSigned(v)) + "</text>"
      );
    });
    yearly.forEach(function (y, i) {
      var cx = left + band * i + (band - bw) / 2;
      var pos = 0;
      var neg = 0;
      var net = y.net || 0;
      var yearTip = driverPartsTip(
        y.parts,
        net,
        String(y.year) + (y.partial ? " YTD" : "") + " vs " + String(y.priorYear)
      );
      // Column hit behind segments — full year breakdown.
      parts.push(
        '<rect class="dyn-driver-hit dyn-driver-hit--year" data-tip-enc="' +
        encodeURIComponent(yearTip) + '" x="' + (left + band * i).toFixed(1) +
        '" width="' + band.toFixed(1) + '" y="' + top + '" height="' +
        (H - top - bottom) + '" fill="transparent"/>'
      );
      ["ex", "nw", "rt", "gn"].forEach(function (k) {
        var v = (y.parts && y.parts[k]) || 0;
        if (!v) return;
        var a;
        var b;
        if (v > 0) {
          a = pos;
          b = pos + v;
          pos = b;
        } else {
          a = neg;
          b = neg + v;
          neg = b;
        }
        var segTip = '<div class="dyn-float-tip__y">' +
          esc(String(y.year) + (y.partial ? " YTD" : "")) + "</div>" +
          '<div class="dyn-float-tip__row">' +
          '<i class="dyn-chart__swatch" style="background:' + DRIVER_COLORS[k] + '"></i>' +
          "<span>" + esc(DRIVER_LABELS[k]) + "</span>" +
          "<strong>" + esc(fmtSigned(v)) + "</strong></div>" +
          '<div class="dyn-float-tip__row"><span>Year net</span><strong>' +
          esc(fmtSigned(net)) + "</strong></div>";
        parts.push(
          '<rect class="dyn-driver-hit" data-tip-enc="' +
          encodeURIComponent(segTip) + '" x="' + cx.toFixed(1) + '" width="' +
          bw.toFixed(1) + '" y="' + Math.min(yAt(a), yAt(b)).toFixed(1) +
          '" height="' + Math.max(1, Math.abs(yAt(a) - yAt(b))).toFixed(1) +
          '" fill="' + DRIVER_COLORS[k] + '"/>'
        );
      });
      // Net label at the net value (not the top of the positive stack).
      if (Object.keys(y.parts || {}).length) {
        var ny = yAt(net);
        parts.push(
          '<line x1="' + cx.toFixed(1) + '" x2="' + (cx + bw).toFixed(1) +
          '" y1="' + ny.toFixed(1) + '" y2="' + ny.toFixed(1) +
          '" stroke="#0b1221" stroke-width="1.5"/>' +
          '<text x="' + (cx + bw / 2).toFixed(1) + '" y="' +
          (ny + (net >= 0 ? -6 : 12)).toFixed(1) +
          '" text-anchor="middle" font-size="11" font-weight="600" fill="#0b1221">' +
          esc(fmtSigned(net)) + "</text>"
        );
      }
      var lbl = String(y.year) + (y.partial ? " YTD" : "");
      parts.push(
        '<text x="' + (cx + bw / 2).toFixed(1) + '" y="' + (H - 8) +
        '" text-anchor="middle" font-size="11" fill="#64748b">' + esc(lbl) + "</text>"
      );
    });
    parts.push("</svg>");
    return parts.join("");
  }

  function periodWaterfallSvg(period) {
    var steps = [
      { label: String(period.startYear), total: period.start },
      { label: DRIVER_LABELS.ex, d: (period.parts && period.parts.ex) || 0, k: "ex" },
      { label: DRIVER_LABELS.nw, d: (period.parts && period.parts.nw) || 0, k: "nw" },
      { label: DRIVER_LABELS.rt, d: (period.parts && period.parts.rt) || 0, k: "rt" },
      { label: DRIVER_LABELS.gn, d: (period.parts && period.parts.gn) || 0, k: "gn" },
      { label: String(period.endYear) + (period.partial ? " YTD" : ""), total: period.end }
    ].filter(function (s) {
      return s.total != null || (s.d != null && s.d !== 0);
    });
    var W = 760;
    var H = 220;
    var left = 40;
    var right = 12;
    var top = 22;
    var bottom = 28;
    var run = 0;
    var peak = 0;
    steps.forEach(function (s) {
      run = s.total != null ? s.total : run + s.d;
      if (run > peak) peak = run;
    });
    var max = peak * 1.15 || 100;
    function yAt(v) {
      return H - bottom - (v / max) * (H - top - bottom);
    }
    var band = (W - left - right) / steps.length;
    var bw = Math.min(band * 0.55, 72);
    run = 0;
    var bars = steps.map(function (s, i) {
      var y0 = s.total != null ? 0 : run;
      var y1 = s.total != null ? s.total : run + s.d;
      run = y1;
      return {
        s: s,
        cx: left + band * i + (band - bw) / 2,
        top: yAt(Math.max(y0, y1)),
        bot: yAt(Math.min(y0, y1)),
        end: yAt(run),
        after: run
      };
    });
    var parts = [
      '<svg class="dyn-drivers-svg" viewBox="0 0 ' + W + " " + H +
      '" role="img" aria-label="Entries change over the period by driver">'
    ];
    bars.forEach(function (b, i) {
      var color = b.s.total != null ? "#64748b" : DRIVER_COLORS[b.s.k];
      var lab = b.s.total != null ? fmtN(b.s.total) : fmtSigned(b.s.d);
      var tip;
      if (b.s.total != null) {
        tip = '<div class="dyn-float-tip__y">' + esc(b.s.label) + "</div>" +
          '<div class="dyn-float-tip__row"><span>Entries</span><strong>' +
          esc(fmtN(b.s.total)) + "</strong></div>";
      } else {
        tip = '<div class="dyn-float-tip__y">' + esc(b.s.label) + "</div>" +
          '<div class="dyn-float-tip__row">' +
          '<i class="dyn-chart__swatch" style="background:' + color + '"></i>' +
          "<span>" + esc(DRIVER_LABELS[b.s.k] || b.s.label) + "</span>" +
          "<strong>" + esc(fmtSigned(b.s.d)) + "</strong></div>" +
          '<div class="dyn-float-tip__row"><span>Running total</span><strong>' +
          esc(fmtN(b.after)) + "</strong></div>";
      }
      parts.push(
        '<rect class="dyn-driver-hit" data-tip-enc="' + encodeURIComponent(tip) +
        '" x="' + b.cx.toFixed(1) + '" width="' + bw.toFixed(1) +
        '" y="' + b.top.toFixed(1) + '" height="' +
        Math.max(1, b.bot - b.top).toFixed(1) + '" rx="2" fill="' + color + '"/>' +
        '<text x="' + (b.cx + bw / 2).toFixed(1) + '" y="' + (b.top - 6).toFixed(1) +
        '" text-anchor="middle" font-size="12" font-weight="600" fill="#0b1221">' +
        esc(lab) + "</text>" +
        '<text x="' + (b.cx + bw / 2).toFixed(1) + '" y="' + (H - 8) +
        '" text-anchor="middle" font-size="11" fill="#64748b">' + esc(b.s.label) + "</text>"
      );
      if (i < bars.length - 1) {
        parts.push(
          '<line x1="' + (b.cx + bw).toFixed(1) + '" x2="' + bars[i + 1].cx.toFixed(1) +
          '" y1="' + b.end.toFixed(1) + '" y2="' + b.end.toFixed(1) +
          '" stroke="#94a3b8" stroke-dasharray="2 2"/>'
        );
      }
    });
    parts.push("</svg>");
    return parts.join("");
  }

  function sparkMetricOf(host) {
    var id = host.state.dynSparkMetric || "entries";
    if (id !== "entries" && id !== "events" && id !== "entriesPerEvent") id = "entries";
    return id;
  }

  function sparkSvgHtml(pts) {
    var EG = root.EGDynamics;
    var vals = (pts || []).map(function (p) {
      return p && p.v != null ? p.v : null;
    }).filter(function (v) { return v != null; });
    if (!vals.length) return '<span class="dyn-muted">—</span>';
    var path = EG.sparklinePath(vals, 72, 22, 2);
    return '<svg class="dyn-spark" viewBox="0 0 72 22" aria-hidden="true">' +
      '<path d="' + path + '" fill="none" stroke="#94a3b8" stroke-width="1.4"' +
      ' stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  function sparkSelectHtml(host) {
    var cur = sparkMetricOf(host);
    var opts = [
      { id: "entries", label: "Entries" },
      { id: "events", label: "Events" },
      { id: "entriesPerEvent", label: "Entries / event" }
    ];
    return '<select id="dynSparkMetric" class="wsdc-select eg-metric-select" aria-label="Trend metric">' +
      opts.map(function (o) {
        return '<option value="' + o.id + '"' +
          (o.id === cur ? " selected" : "") + ">" + esc(o.label) + "</option>";
      }).join("") +
      "</select>";
  }

  function driverBarHtml(parts) {
    parts = parts || {};
    var keys = ["ex", "nw", "rt", "gn"].filter(function (k) { return parts[k]; });
    if (!keys.length) return '<span class="dyn-muted">—</span>';
    var sum = keys.reduce(function (s, k) { return s + Math.abs(parts[k]); }, 0) || 1;
    var tip = keys.map(function (k) {
      return DRIVER_LABELS[k] + " " + fmtSigned(parts[k]);
    }).join(" · ");
    return '<span class="dyn-driver-bar" data-driver-tip="' + esc(tip) +
      '" aria-label="' + esc(tip) + '">' +
      keys.map(function (k) {
        return '<i style="width:' + ((Math.abs(parts[k]) / sum) * 100).toFixed(1) +
          "%;background:" + DRIVER_COLORS[k] + '"></i>';
      }).join("") + "</span>";
  }

  function driverTipHtml(tip) {
    // tip is "Existing +12 · New +3" — rebuild with swatches when possible.
    return String(tip || "").split(" · ").map(function (line) {
      var label = line;
      var color = null;
      Object.keys(DRIVER_LABELS).forEach(function (k) {
        if (line.indexOf(DRIVER_LABELS[k]) === 0) color = DRIVER_COLORS[k];
      });
      return '<div class="dyn-float-tip__row">' +
        (color
          ? '<i class="dyn-chart__swatch" style="background:' + esc(color) + '"></i>'
          : "") +
        "<span>" + esc(label) + "</span></div>";
    }).join("");
  }

  function tableHtml(host, bd, grain) {
    var EG = root.EGDynamics;
    var focus = focusKeyOf(host);
    var cmp = compareKeysOf(host);
    var keys = selectedKeys(host);
    var sortKey = host.state.dynSort || "change";
    var sortDir = host.state.dynSortDir == null ? -1 : Number(host.state.dynSortDir);
    var eventGrain = grain === "event";
    var rows = (bd.rows || []).slice().sort(function (a, b) {
      function val(r) {
        if (sortKey === "change") return r.change && r.change.abs != null ? r.change.abs : -Infinity;
        if (sortKey === "entries") return (r.averages && r.averages.entries) || 0;
        if (sortKey === "events") return (r.averages && r.averages.events) || 0;
        if (sortKey === "entriesPerEvent") return (r.averages && r.averages.entriesPerEvent) || 0;
        return 0;
      }
      return sortDir * (val(a) - val(b)) || String(a.label).localeCompare(String(b.label));
    });

    function sortBtn(id, label) {
      var mark = sortKey === id ? (sortDir < 0 ? " ↓" : " ↑") : "";
      return '<button type="button" class="dyn-sort" data-dyn-sort="' + id + '">' +
        esc(label) + mark + "</button>";
    }

    var toolbar =
      '<div class="region-list-head dyn-table-toolbar">' +
      '<div class="region-list-head__geo">' +
      grainSelectInline(host) +
      '<div class="region-list-head__metric-cluster">' +
      '<div class="region-list-head__metric">' + sparkSelectHtml(host) + "</div>" +
      "</div></div></div>";

    var head =
      "<thead><tr>" +
      '<th class="dyn-col-btn"></th>' +
      "<th>" + esc(GRAIN_LABELS[grain] || grain) + "</th>" +
      '<th class="num">' + sortBtn("entries", "Entries / yr") + "</th>" +
      (eventGrain
        ? ('<th class="num">Editions</th><th class="num">First year</th>')
        : ('<th class="num">' + sortBtn("events", "Events / yr") + "</th>" +
          '<th class="num">' + sortBtn("entriesPerEvent", "Entries / event") + "</th>")) +
      '<th class="num">' + sortBtn("change", "Change") + "</th>" +
      "<th>What drove it</th><th>Trend</th>" +
      '<th class="dyn-col-btn"></th></tr></thead>';

    var sparkMetric = sparkMetricOf(host);
    var totalAv = EG.periodAverages(bd.total || []);
    var totalChange = EG.periodChange(bd.total || []);
    var totalDrivers = EG.driverBreakdown(
      host.editions(), geoFilterFromHost(host),
      { from: host.state.dynFrom, to: host.state.dynTo }, host.dataThrough()
    );
    function seriesSparkPts(series) {
      return (series || []).map(function (p) {
        if (!p || p.missing) return null;
        var v = p[sparkMetric];
        if (v == null || !isFinite(v)) return null;
        return { year: p.year, v: v };
      }).filter(Boolean);
    }
    var totalSpark = seriesSparkPts(bd.total || []);

    function rowHtml(r, isTotal) {
      var key = isTotal ? null : String(r.key);
      var isFocus = !isTotal && focus === key;
      var ci = !isTotal ? keys.indexOf(key) : -1;
      var color = ci >= 0 ? EG.colorForIndex(ci) : null;
      var a = isTotal ? totalAv : (r.averages || {});
      var ch = isTotal ? totalChange : (r.change || {});
      var parts = isTotal
        ? (totalDrivers.period && totalDrivers.period.parts)
        : (r.drivers && r.drivers.period && r.drivers.period.parts);
      var sparkPts = isTotal ? totalSpark : seriesSparkPts(r.series || []);
      var nameStyle = color ? (' style="color:' + esc(color) + ';font-weight:600"') : (isFocus ? ' style="font-weight:600;text-decoration:underline"' : "");
      var name = isTotal
        ? "<strong>Total</strong>"
        : ('<button type="button" class="dyn-row-name" data-dyn-focus="' + esc(key) + '"' +
          nameStyle + ">" + esc(r.label) + "</button>" +
          (r.isNew ? '<span class="dyn-tag">New</span>' : ""));
      var cmpBtn = isTotal ? "" :
        ('<button type="button" class="dyn-icon-btn' +
          (cmp.indexOf(key) >= 0 || isFocus ? " is-on" : "") +
          '" data-dyn-cmp="' + esc(key) + '" title="Compare" aria-label="Compare ' +
          esc(r.label) + '">' + (cmp.indexOf(key) >= 0 || isFocus ? "✓" : "+") + "</button>");
      var drillBtn = isTotal ? "" :
        ('<button type="button" class="dyn-icon-btn" data-dyn-drill="' + esc(key) +
          '" title="Open" aria-label="Open ' + esc(r.label) + '">→</button>');
      var mid = eventGrain
        ? ('<td class="num">' + esc(fmtN(r.nEditions)) + "</td>" +
          '<td class="num">' + esc(r.firstYear != null ? String(r.firstYear) : "—") + "</td>")
        : ('<td class="num">' + esc(fmtN(a.events)) + "</td>" +
          '<td class="num">' + esc(fmt1(a.entriesPerEvent)) + "</td>");
      if (isTotal && eventGrain) {
        mid = '<td class="num">—</td><td class="num">—</td>';
      }
      return '<tr class="' +
        (isTotal ? "is-total" : "") +
        (isFocus ? " is-focus" : "") +
        (ci >= 0 ? " is-compare" : "") + '"' +
        (key ? ' data-dyn-row="' + esc(key) + '"' : ' data-dyn-total-row="1"') + ">" +
        '<td class="dyn-col-btn">' + cmpBtn + "</td>" +
        "<td>" + name + "</td>" +
        '<td class="num">' + esc(fmtN(a.entries)) + "</td>" +
        mid +
        '<td class="num ' + (ch.abs >= 0 ? "is-up" : "is-down") + '">' +
        esc(fmtSigned(ch.abs)) + "</td>" +
        "<td>" + driverBarHtml(parts) + "</td>" +
        "<td>" + sparkSvgHtml(sparkPts) + "</td>" +
        '<td class="dyn-col-btn">' + drillBtn + "</td></tr>";
    }

    var body = rowHtml({ averages: totalAv, change: totalChange }, true) +
      rows.map(function (r) { return rowHtml(r, false); }).join("");

    return '<div class="dyn-table-pane">' + toolbar +
      '<div class="dyn-table-scroll"><table class="dyn-table">' + head +
      "<tbody>" + body + "</tbody></table></div>" +
      '<p class="dyn-compare-hint dyn-muted">Click a name to focus · + compare (max ' +
      COMPARE_MAX + ") · → drill in. What drove it details are in the hover tip.</p></div>";
  }

  function grainSelectInline(host) {
    var EG = root.EGDynamics;
    var s = host.state;
    var allowed = EG.allowedGrains(s.level, s.continent, s.country, s.city);
    var grain = s.dynGrain;
    if (!grain || allowed.indexOf(grain) === -1) {
      grain = EG.naturalGrain(s.level, s.country, s.city);
      s.dynGrain = grain;
    }
    if (allowed.length <= 1) {
      return '<div class="region-list-head__title">' +
        esc(GRAIN_LABELS[allowed[0] || "event"] || "Events") + "</div>";
    }
    return '<div class="region-list-head__grain">' +
      '<select id="dynGrain" class="wsdc-select eg-grain-select" aria-label="Breakdown">' +
      allowed.map(function (g) {
        return '<option value="' + g + '"' +
          (g === grain ? " selected" : "") + ">" +
          esc(GRAIN_LABELS[g] || g) + "</option>";
      }).join("") +
      "</select></div>";
  }

  function renderGeoView(host) {
    var EG = root.EGDynamics;
    var s = host.state;
    var range = { from: s.dynFrom, to: s.dynTo };
    var through = host.dataThrough();
    var geo = geoFilterFromHost(host);
    delete geo.event_id;
    var grain = s.dynGrain;
    var allowed = EG.allowedGrains(s.level, s.continent, s.country, s.city);
    if (!grain || allowed.indexOf(grain) === -1) {
      grain = EG.naturalGrain(s.level, s.country, s.city);
      s.dynGrain = grain;
    }
    // Drop compare/focus keys that left the current breakdown.
    var bd = EG.breakdown(
      host.editions(), geo, grain, range, through, 50
    );
    var valid = {};
    (bd.rows || []).forEach(function (r) { valid[String(r.key)] = true; });
    if (s.dynFocusKey && !valid[String(s.dynFocusKey)]) s.dynFocusKey = null;
    s.dynCompareKeys = compareKeysOf(host).filter(function (k) { return valid[k]; });

    var years = EG.yearsInRange(s.dynFrom, s.dynTo);
    var seriesList = buildSeriesList(bd, host);
    var scopeName = scopeLabel(host, bd);
    var compare = compareMode(host);
    var focus = focusKeyOf(host);
    var focusRow = focus ? findRow(bd, focus) : null;
    var focusSeries = focusRow ? focusRow.series : bd.total;
    var showEventsChart = compare || EG.eventsRelevant(focusSeries);
    var topMode = host.state.dynTopMode === "drivers" ? "drivers" : "kpi";
    var topHtml;
    if (topMode === "drivers") {
      if (compare) {
        topHtml = '<p class="dyn-muted dyn-drivers-hidden">Compare mode: reset selection to see what changed.</p>';
      } else {
        var d = focusRow && focusRow.drivers
          ? focusRow.drivers
          : EG.driverBreakdown(host.editions(), geo, range, through);
        topHtml = driversBlockHtml(host, d, scopeName);
      }
    } else {
      topHtml = '<div class="dyn-charts is-geo">' +
        metricCard(host, bd, years, metricMeta("entries"), seriesList, scopeName, compare) +
        (showEventsChart
          ? metricCard(host, bd, years, metricMeta("events"), seriesList, scopeName, compare)
          : eventsInPeriodCard(
            host,
            EG.eventsInPeriod(
              host.editions(),
              focusRow
                ? (grain === "city"
                  ? { city: focusRow.sample && focusRow.sample.city, country: focusRow.sample && focusRow.sample.country, state: focusRow.sample && focusRow.sample.state }
                  : grain === "event"
                    ? { event_id: focusRow.key }
                    : geo)
                : geo,
              range,
              through
            ),
            scopeName
          )) +
        metricCard(host, bd, years, metricMeta("entriesPerEvent"), seriesList, scopeName, compare) +
        "</div>";
    }

    return chipsHtml(host, bd) +
      '<div class="dyn-top">' + topHtml + "</div>" +
      tableHtml(host, bd, grain);
  }

  function eventKpiCard(host, series, scopeName) {
    var EG = root.EGDynamics;
    var eds = series.editions || [];
    var labels = eds.map(function (e) {
      return EG.editionMonthLabel(e.year, e.month);
    });
    var modelPts = eds.map(function (e, i) {
      return {
        year: labels[i],
        entries: e.entries,
        partial: e.partial
      };
    });
    var model = EG.lineChartModel([{
      key: "__event__",
      label: "Entries",
      color: EG.TOTAL_COLOR,
      points: modelPts,
      avg: null
    }], {
      metric: "entries",
      years: labels,
      width: 320,
      height: 150,
      padL: 28,
      padR: 36,
      padT: 14,
      padB: 22
    });
    var change = null;
    if (eds.length) {
      var start = eds[0];
      var end = eds[eds.length - 1];
      var abs = end.entries - start.entries;
      change = {
        startYear: EG.editionMonthLabel(start.year, start.month),
        abs: abs,
        pct: start.entries ? abs / start.entries : null
      };
    }
    var avgs = { entries: series.average };
    return '<div class="dyn-metric-card" data-metric="entries">' +
      '<div class="dyn-metric-card__period">' +
      esc(scopeName + " · " + periodLabel(host)) + "</div>" +
      '<div class="dyn-metric-card__name">Entries / edition</div>' +
      '<div class="dyn-metric-card__val">' + esc(fmtN(series.average)) + "</div>" +
      deltaHtml(change) +
      '<div class="dyn-chart">' +
      enrichChartSvg(model, "entries", avgs, change, false) +
      "</div></div>";
  }

  function causeLegendHtml() {
    var keys = ["venue_move", "date_shift", "concurrent", "div_drop"];
    return '<div class="dyn-cause-legend">' + keys.map(function (id) {
      var m = id === "div_drop"
        ? { sym: "↓", color: "#be123c", label: "Division drop" }
        : CAUSE_MARK[id];
      return '<span><i class="dyn-cause-legend__dot" style="background:' +
        esc(m.color) + '">' + esc(m.sym) + "</i>" + esc(m.label) + "</span>";
    }).join("") + "</div>";
  }

  function flagsCellHtml(flags) {
    if (!flags || !flags.length) {
      return '<span class="dyn-muted">—</span>';
    }
    return '<div class="dyn-flag-chips">' + flags.map(function (f) {
      var m = causeMark(f);
      return '<span class="dyn-flag-chip" title="' +
        esc(f.label + (f.detail ? " · " + f.detail : "")) +
        '" style="background:' + esc(m.color) + '">' + esc(m.sym) + "</span>";
    }).join("") + "</div>";
  }

  function renderEventView(host) {
    var EG = root.EGDynamics;
    var s = host.state;
    var range = { from: s.dynFrom, to: s.dynTo };
    var through = host.dataThrough();
    var allEditions = host.editions();
    var series = EG.eventEditionSeries(allEditions, s.dynEventId, range, through);
    var scopeName = scopeTitle(host);
    var history = allEditions.filter(function (e) {
      return Number(e.event_id) === Number(s.dynEventId);
    });
    var flagMap = EG.flagsByEditionKey(
      series.editions, history, allEditions, host.tiersEditions()
    );

    var labels = series.editions.map(function (e) {
      return EG.editionMonthLabel(e.year, e.month);
    });
    var modelPts = series.editions.map(function (e, i) {
      var key = EG.editionKey(e.year, e.month);
      return {
        year: labels[i],
        entries: e.entries,
        partial: e.partial,
        meta: {
          editionKey: key,
          flags: flagMap[key] || [],
          edition: e
        }
      };
    });
    var model = EG.lineChartModel([{
      key: "__event__",
      label: "Entries",
      color: EG.TOTAL_COLOR,
      points: modelPts,
      avg: null
    }], {
      metric: "entries",
      years: labels,
      width: 640,
      height: 220,
      padL: 40,
      padR: 14,
      padT: 28,
      padB: 28
    });

    var role = s.dynRole || "Leader";
    var divChart = renderDivisionChart(host, series.editions, role);

    var table =
      '<div class="dyn-table-wrap"><table class="dyn-table"><thead><tr>' +
      "<th>Edition</th><th class=\"num\">Entries</th><th class=\"num\">vs avg</th>" +
      "<th>Flags</th></tr></thead><tbody>" +
      series.editions.map(function (e) {
        var key = EG.editionKey(e.year, e.month);
        var label = EG.editionMonthLabel(e.year, e.month) +
          (e.partial ? " · YTD" : "");
        return '<tr class="dyn-edition-row" data-dyn-edition="' + esc(key) + '">' +
          "<td>" + esc(label) + "</td>" +
          '<td class="num">' + esc(fmtN(e.entries)) + "</td>" +
          '<td class="num">' + esc(fmtPct(e.pctFromAvg)) + "</td>" +
          "<td>" + flagsCellHtml(flagMap[key]) + "</td></tr>";
      }).join("") +
      "</tbody></table></div>";

    return '<button type="button" class="dyn-back-link" data-dyn-jump="back-event">← Back to geography</button>' +
      '<div class="dyn-charts is-geo">' + eventKpiCard(host, series, scopeName) + "</div>" +
      '<div class="dyn-charts">' +
      '<div class="dyn-chart">' +
      '<div class="dyn-chart__title">Entries by edition</div>' +
      renderLineSvg(model, null, { causeMarkers: true }) +
      causeLegendHtml() +
      "</div></div>" +
      '<div class="dyn-seg" role="group" aria-label="Role">' +
      '<button type="button" data-dyn-role="Leader" aria-pressed="' +
      (role === "Leader" ? "true" : "false") + '">Leader</button>' +
      '<button type="button" data-dyn-role="Follower" aria-pressed="' +
      (role === "Follower" ? "true" : "false") + '">Follower</button>' +
      "</div>" +
      '<div class="dyn-charts">' + divChart + "</div>" +
      '<div class="dyn-table-head"><div class="dyn-table-head__title">Editions</div>' +
      '<span class="dyn-muted">Click a row for the edition card</span></div>' +
      table;
  }

  function renderDivisionChart(host, eventEditions, role) {
    var EG = root.EGDynamics;
    var tiers = host.tiersEditions();
    var years = eventEditions.map(function (e) {
      return EG.editionMonthLabel(e.year, e.month);
    });
    var seriesList = EG.DYNAMICS_RULES.divisions.map(function (div, i) {
      var points = eventEditions.map(function (e, idx) {
        var row = EG.findTiersRow(tiers, e.event_id, e.year, e.month);
        var counts = (row && row.counts && row.counts[div]) || {};
        var n = Number(counts[role]) || 0;
        var tier = row && row.tiers && row.tiers[div] ? row.tiers[div][role] : null;
        return {
          year: years[idx],
          entries: n,
          partial: !!e.partial,
          meta: { div: div, tier: tier, edition: e }
        };
      });
      return {
        key: div,
        label: div,
        color: EG.colorForIndex(i),
        points: points,
        avg: null
      };
    });
    var model = EG.lineChartModel(seriesList, {
      metric: "entries",
      years: years,
      width: 640,
      height: 220,
      padL: 36,
      padR: 10,
      padT: 12,
      padB: 28
    });
    var svg = renderLineSvg(model, null, { tierDots: true });
    return '<div class="dyn-chart"><div class="dyn-chart__title">Division headcount (' +
      esc(role) + ") — point color = tier</div>" + svg +
      '<div class="dyn-chart__legend" role="list">' +
      EG.DYNAMICS_RULES.divisions.map(function (d, i) {
        return '<span role="listitem" class="dyn-chart__legend-item">' +
          '<i class="dyn-chart__swatch" style="background:' +
          EG.colorForIndex(i) + '"></i>' + esc(d) + "</span>";
      }).join("") +
      "</div></div>";
  }

  function renderEditionCard(host) {
    var EG = root.EGDynamics;
    var s = host.state;
    var parts = String(s.dynEditionKey || "").split("-");
    var year = Number(parts[0]);
    var month = Number(parts[1]);
    var eds = host.editions().filter(function (e) {
      return Number(e.event_id) === Number(s.dynEventId);
    }).sort(function (a, b) {
      return Number(a.year) - Number(b.year) || Number(a.month) - Number(b.month);
    });
    var edition = eds.find(function (e) {
      return Number(e.year) === year && Number(e.month) === month;
    });
    if (!edition) {
      return '<p class="dyn-muted">Edition not found.</p>';
    }
    var idx = eds.indexOf(edition);
    var prev = idx > 0 ? eds[idx - 1] : null;
    var tiers = host.tiersEditions();
    var tRow = EG.findTiersRow(tiers, edition.event_id, edition.year, edition.month);
    var tPrev = prev
      ? EG.findTiersRow(tiers, prev.event_id, prev.year, prev.month)
      : null;
    var flags = EG.editionFlags(edition, prev, tRow, tPrev);
    var concurrent = EG.concurrentEditions(edition, host.editions());
    if (concurrent.length && !flags.some(function (f) { return f.id === "concurrent"; })) {
      flags.unshift({
        id: "concurrent",
        label: "Same-weekend events",
        detail: concurrent.length + " on this continent"
      });
    }

    var flagsHtml = flags.length
      ? '<div class="dyn-flags">' + flags.map(function (f) {
          return '<span class="dyn-flag">' + esc(f.label) +
            (f.detail ? '<span class="dyn-flag__detail">· ' + esc(f.detail) + "</span>" : "") +
            "</span>";
        }).join("") + "</div>"
      : '<p class="dyn-muted">No automatic hypothesis flags for this edition.</p>';

    var divRows = EG.DYNAMICS_RULES.divisions.map(function (div) {
      var cur = (tRow && tRow.counts && tRow.counts[div]) || {};
      var prv = (tPrev && tPrev.counts && tPrev.counts[div]) || {};
      var tiersCur = (tRow && tRow.tiers && tRow.tiers[div]) || {};
      return EG.DYNAMICS_RULES.roles.map(function (role) {
        var c = Number(cur[role]) || 0;
        var p = Number(prv[role]) || 0;
        var dlt = prev ? c - p : null;
        return "<tr><td>" + esc(div) + "</td><td>" + esc(role) + "</td>" +
          '<td class="num">' + esc(fmtN(c)) + "</td>" +
          '<td class="num">' + (dlt == null ? "—" : esc((dlt >= 0 ? "+" : "") + dlt)) +
          "</td><td class=\"num\">" + esc(String(tiersCur[role] != null ? tiersCur[role] : "—")) +
          "</td></tr>";
      }).join("");
    }).join("");

    var concHtml = concurrent.length
      ? '<div class="dyn-table-wrap"><table class="dyn-table"><thead><tr>' +
        "<th>Event</th><th class=\"num\">Entries</th><th class=\"num\">km</th>" +
        "<th>Dates</th></tr></thead><tbody>" +
        concurrent.map(function (c) {
          return "<tr><td>" + esc(c.name) + "</td>" +
            '<td class="num">' + esc(fmtN(c.competitors)) + "</td>" +
            '<td class="num">' + (c.km == null ? "—" : esc(String(Math.round(c.km)))) +
            "</td><td>" + esc(String(c.start || "")) +
            (c.end ? " – " + esc(String(c.end)) : "") +
            "</td></tr>";
        }).join("") +
        "</tbody></table></div>"
      : '<p class="dyn-muted">No overlapping events on this continent.</p>';

    var venueHtml =
      "<p><strong>Venue now:</strong> " + esc(edition.hotel || "—") +
      " · " + esc([edition.city, edition.country].filter(Boolean).join(", ")) + "</p>" +
      (prev
        ? "<p><strong>Prior edition:</strong> " + esc(prev.hotel || "—") +
          " · " + esc(String(prev.start || "")) + "</p>"
        : "") +
      "<p><strong>Dates:</strong> " + esc(String(edition.start || "")) +
      (edition.end ? " – " + esc(String(edition.end)) : "") +
      " · <strong>Entries:</strong> " + esc(fmtN(edition.competitors)) + "</p>";

    return '<button type="button" class="dyn-back-link" data-dyn-jump="back-edition">← Back to event</button>' +
      "<h3 style=\"font-size:14px;margin:0 0 8px\">" +
      esc(edition.name) + " · " + esc(s.dynEditionKey) + "</h3>" +
      flagsHtml +
      '<div class="dyn-blocks">' +
      '<div class="dyn-block"><h3>Divisions × roles</h3>' +
      '<div class="dyn-table-wrap"><table class="dyn-table"><thead><tr>' +
      "<th>Division</th><th>Role</th><th class=\"num\">Entries</th>" +
      "<th class=\"num\">Δ vs prior</th><th class=\"num\">Tier</th></tr></thead><tbody>" +
      divRows + "</tbody></table></div></div>" +
      '<div class="dyn-block"><h3>Same-weekend competitors (continent)</h3>' +
      concHtml + "</div>" +
      '<div class="dyn-block"><h3>Venue &amp; dates</h3>' + venueHtml + "</div>" +
      "</div>";
  }

  function renderBody(host) {
    var s = host.state;
    if (s.dynEditionKey && s.dynEventId != null) return renderEditionCard(host);
    if (s.dynEventId != null) return renderEventView(host);
    return renderGeoView(host);
  }

  function ensureFloatTip(body) {
    var tip = body.querySelector(".dyn-float-tip");
    if (tip) return tip;
    tip = document.createElement("div");
    tip.className = "dyn-float-tip";
    tip.setAttribute("role", "tooltip");
    body.appendChild(tip);
    return tip;
  }

  function showFloatTip(body, html, clientX, clientY) {
    var tip = ensureFloatTip(body);
    var rect = body.getBoundingClientRect();
    tip.innerHTML = html;
    tip.classList.add("is-open");
    var x = clientX - rect.left + body.scrollLeft + 12;
    var y = clientY - rect.top + body.scrollTop + 12;
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }

  function hideFloatTip(body) {
    var tip = body.querySelector(".dyn-float-tip");
    if (tip) tip.classList.remove("is-open");
  }

  function wire(host, rootEl) {
    var body = rootEl.querySelector("#dynBody") || rootEl;
    var from = rootEl.querySelector("#dynFrom");
    var to = rootEl.querySelector("#dynTo");
    if (from) {
      from.addEventListener("change", function () {
        var c = root.EGDynamics.clampPeriod(
          Number(from.value), host.state.dynTo, host.years()
        );
        host.state.dynFrom = c.from;
        host.state.dynTo = c.to;
        host.writeUrl();
        host.render();
      });
    }
    if (to) {
      to.addEventListener("change", function () {
        var c = root.EGDynamics.clampPeriod(
          host.state.dynFrom, Number(to.value), host.years()
        );
        host.state.dynFrom = c.from;
        host.state.dynTo = c.to;
        host.writeUrl();
        host.render();
      });
    }
    var grain = rootEl.querySelector("#dynGrain");
    if (grain) {
      grain.addEventListener("change", function () {
        host.state.dynGrain = grain.value;
        host.state.dynFocusKey = null;
        host.state.dynCompareKeys = [];
        host.state.dynHighlightKey = null;
        host.writeUrl();
        host.render();
      });
    }
    rootEl.querySelectorAll("[data-dyn-jump]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        host.jump(btn.getAttribute("data-dyn-jump"));
      });
    });
    rootEl.querySelectorAll("[data-dyn-focus]").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var key = btn.getAttribute("data-dyn-focus");
        host.state.dynFocusKey =
          String(host.state.dynFocusKey) === String(key) ? null : key;
        host.writeUrl();
        host.render();
      });
    });
    rootEl.querySelectorAll("[data-dyn-cmp]").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var key = String(btn.getAttribute("data-dyn-cmp"));
        var EG = root.EGDynamics;
        // First "+" with no focus → focus that row (keeps KPI/charts aligned).
        if (!focusKeyOf(host)) {
          host.state.dynFocusKey = key;
          host.state.dynCompareKeys = [];
          host.writeUrl();
          host.render();
          return;
        }
        var keys = compareKeysOf(host).slice();
        var i = keys.indexOf(key);
        if (String(key) === String(focusKeyOf(host))) {
          // Focus row: "+" is a no-op (already drawn as focus).
          return;
        }
        if (i >= 0) keys.splice(i, 1);
        else if (keys.length < COMPARE_MAX) keys.push(key);
        host.state.dynCompareKeys = EG.normalizeCompareSelection(
          focusKeyOf(host), keys, COMPARE_MAX
        ).compare;
        host.writeUrl();
        host.render();
      });
    });
    rootEl.querySelectorAll("[data-dyn-drill]").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        host.drillRow(btn.getAttribute("data-dyn-drill"));
      });
    });
    rootEl.querySelectorAll("[data-dyn-clear-focus]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        host.state.dynFocusKey = null;
        host.writeUrl();
        host.render();
      });
    });
    rootEl.querySelectorAll("[data-dyn-clear-cmp]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var key = String(btn.getAttribute("data-dyn-clear-cmp"));
        host.state.dynCompareKeys = compareKeysOf(host).filter(function (k) {
          return k !== key;
        });
        host.writeUrl();
        host.render();
      });
    });
    rootEl.querySelectorAll("[data-dyn-reset-sel]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        host.state.dynFocusKey = null;
        host.state.dynCompareKeys = [];
        host.writeUrl();
        host.render();
      });
    });
    rootEl.querySelectorAll("[data-dyn-dview]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        host.state.dynDriverView = btn.getAttribute("data-dyn-dview");
        host.writeUrl();
        host.render();
      });
    });
    if (!rootEl.getAttribute("data-dyn-top-wired")) {
      rootEl.setAttribute("data-dyn-top-wired", "1");
      rootEl.addEventListener("click", function (ev) {
        var t = ev.target && ev.target.closest && ev.target.closest("[data-dyn-top]");
        if (!t || !rootEl.contains(t)) return;
        host.state.dynTopMode = t.getAttribute("data-dyn-top") === "drivers"
          ? "drivers"
          : "kpi";
        host.render();
      });
    }
    rootEl.querySelectorAll("[data-tip-enc]").forEach(function (el) {
      el.addEventListener("mousemove", function (ev) {
        var enc = el.getAttribute("data-tip-enc") || "";
        var html = "";
        try { html = decodeURIComponent(enc); } catch (err) { html = ""; }
        if (!html) return;
        showFloatTip(body, html, ev.clientX, ev.clientY);
      });
      el.addEventListener("mouseleave", function () {
        hideFloatTip(body);
      });
    });
    rootEl.querySelectorAll("[data-dyn-sort]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-dyn-sort");
        if (host.state.dynSort === id) {
          host.state.dynSortDir = Number(host.state.dynSortDir || -1) * -1;
        } else {
          host.state.dynSort = id;
          host.state.dynSortDir = -1;
        }
        host.writeUrl();
        host.render();
      });
    });
    rootEl.querySelectorAll("[data-driver-tip]").forEach(function (el) {
      el.addEventListener("mousemove", function (ev) {
        var tip = el.getAttribute("data-driver-tip") || "";
        showFloatTip(body, driverTipHtml(tip), ev.clientX, ev.clientY);
      });
      el.addEventListener("mouseleave", function () {
        hideFloatTip(body);
      });
    });
    var sparkSel = rootEl.querySelector("#dynSparkMetric");
    if (sparkSel) {
      sparkSel.addEventListener("change", function () {
        host.state.dynSparkMetric = sparkSel.value;
        host.writeUrl();
        host.render();
      });
    }
    rootEl.querySelectorAll("[data-dyn-edition]").forEach(function (tr) {
      tr.addEventListener("click", function () {
        host.state.dynEditionKey = tr.getAttribute("data-dyn-edition");
        host.writeUrl();
        host.render();
      });
    });
    rootEl.querySelectorAll("[data-dyn-role]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        host.state.dynRole = btn.getAttribute("data-dyn-role");
        host.render();
      });
    });
    rootEl.querySelectorAll(".dyn-chart").forEach(function (chart) {
      var dataEl = chart.querySelector(".dyn-chart-tipdata");
      if (!dataEl) return;
      var tipYears = [];
      try {
        tipYears = JSON.parse(dataEl.textContent || "[]");
      } catch (err) {
        tipYears = [];
      }
      if (!tipYears.length) return;
      var svg = chart.querySelector(".dyn-chart-svg");
      var guide = chart.querySelector(".dyn-year-guide");
      function paintYear(idx, clientX, clientY) {
        var row = tipYears[idx];
        if (!row) return;
        if (guide) {
          guide.setAttribute("x1", String(row.x));
          guide.setAttribute("x2", String(row.x));
          guide.setAttribute("opacity", "0.55");
        }
        var html = "<div class=\"dyn-float-tip__y\">" + esc(String(row.year)) + "</div>";
        row.rows.forEach(function (r) {
          html += '<div class="dyn-float-tip__row">' +
            '<i class="dyn-chart__swatch" style="background:' + esc(r.color) + '"></i>' +
            "<span>" + esc(r.label) + "</span>" +
            "<strong>" + (r.value == null ? "—" : esc(fmtN(r.value))) +
            "</strong></div>";
        });
        showFloatTip(body, html, clientX, clientY);
      }
      chart.querySelectorAll(".dyn-year-hit").forEach(function (hit) {
        hit.addEventListener("mousemove", function (ev) {
          paintYear(Number(hit.getAttribute("data-year-idx")), ev.clientX, ev.clientY);
        });
        hit.addEventListener("mouseleave", function () {
          if (guide) guide.setAttribute("opacity", "0");
          hideFloatTip(body);
        });
      });
      if (svg) {
        svg.addEventListener("mouseleave", function () {
          if (guide) guide.setAttribute("opacity", "0");
          hideFloatTip(body);
        });
      }
    });
  }

  function syncTopModeButtons(host) {
    var mode = host.state.dynTopMode === "drivers" ? "drivers" : "kpi";
    var wrap = document.getElementById("dynTopMode");
    if (!wrap) return;
    // Geo view only — hide on event/edition cards.
    var geo = host.state.dynEventId == null && !host.state.dynEditionKey;
    wrap.hidden = !geo;
    wrap.querySelectorAll("[data-dyn-top]").forEach(function (btn) {
      btn.setAttribute(
        "aria-pressed",
        btn.getAttribute("data-dyn-top") === mode ? "true" : "false"
      );
    });
  }

  function render(host) {
    var layer = document.getElementById("dynLayer");
    var body = document.getElementById("dynBody");
    var crumb = document.getElementById("dynCrumb");
    var headControls = document.getElementById("dynHeadControls");
    if (!layer || !body || !host.state.dynOpen) return;
    if (crumb) crumb.innerHTML = crumbHtml(host);
    if (headControls) {
      headControls.innerHTML = headControlsHtml(host);
    }
    syncTopModeButtons(host);
    body.innerHTML = renderBody(host);
    if (window.WsdcSelect) WsdcSelect.enhanceAll(layer);
    wire(host, layer);
  }

  function open(host) {
    var layer = document.getElementById("dynLayer");
    var btn = document.getElementById("dynOpenBtn");
    if (!layer) return;
    host.state.dynOpen = true;
    var years = host.years();
    var clamped = root.EGDynamics.clampPeriod(
      host.state.dynFrom,
      host.state.dynTo,
      years
    );
    host.state.dynFrom = clamped.from;
    host.state.dynTo = clamped.to;
    if (!host.state.dynGrain) {
      host.state.dynGrain = root.EGDynamics.naturalGrain(
        host.state.level, host.state.country, host.state.city
      );
    }
    layer.hidden = false;
    layer.classList.add("is-open");
    layer.setAttribute("aria-hidden", "false");
    if (btn) btn.setAttribute("aria-pressed", "true");
    host.writeUrl();
    render(host);
    var closeBtn = document.getElementById("dynCloseBtn");
    if (closeBtn) closeBtn.focus();
  }

  function close(host) {
    var layer = document.getElementById("dynLayer");
    var btn = document.getElementById("dynOpenBtn");
    if (!layer) return;
    host.state.dynOpen = false;
    host.state.dynHighlightKey = null;
    host.state.dynFocusKey = null;
    host.state.dynCompareKeys = [];
    host.state.dynEventId = null;
    host.state.dynEditionKey = null;
    layer.classList.remove("is-open");
    layer.hidden = true;
    layer.setAttribute("aria-hidden", "true");
    if (btn) {
      btn.setAttribute("aria-pressed", "false");
      btn.focus();
    }
    host.writeUrl();
  }

  root.EGDynamicsPanel = {
    open: open,
    close: close,
    render: render
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
