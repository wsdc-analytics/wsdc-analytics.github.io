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

  // Note-dot colors: muted signal hues, kept off the division chart palette
  // (blue/green/yellow/violet) so dots are not read as Champion / All-Star tiers.
  var CAUSE_MARK = {
    venue_move: { sym: "V", color: "#0f766e", label: "Venue" },
    date_shift: { sym: "D", color: "#1e3a8a", label: "Dates" },
    concurrent: { sym: "S", color: "#a16207", label: "Same weekend" },
    gap: { sym: "G", color: "#57534e", label: "Gap" },
    div_drop: { sym: "↓", color: "#9f1239", label: "Division drop" }
  };

  function causeMark(flag) {
    if (!flag) return null;
    if (CAUSE_MARK[flag.id]) return CAUSE_MARK[flag.id];
    if (String(flag.id).indexOf("div_drop") === 0) {
      return CAUSE_MARK.div_drop;
    }
    return { sym: "!", color: "#64748b", label: flag.label || flag.id };
  }

  // ISO → regional-indicator emoji (same map as L1 event tips).
  var COUNTRY_TO_FLAG_CODE = {
    "United States": "US",
    "Russia": "RU",
    "Germany": "DE",
    "France": "FR",
    "Canada": "CA",
    "Sweden": "SE",
    "Poland": "PL",
    "Hungary": "HU",
    "Australia": "AU",
    "Finland": "FI",
    "Austria": "AT",
    "Netherlands": "NL",
    "United Kingdom": "GB",
    "New Zealand": "NZ",
    "Norway": "NO",
    "Czech Republic": "CZ",
    "Singapore": "SG",
    "Italy": "IT",
    "Israel": "IL",
    "Republic of Korea": "KR",
    "South Korea": "KR",
    "Switzerland": "CH",
    "Belgium": "BE",
    "Latvia": "LV",
    "Spain": "ES",
    "Slovenia": "SI",
    "Portugal": "PT",
    "Romania": "RO",
    "Ireland": "IE",
    "Bulgaria": "BG",
    "Malaysia": "MY",
    "Estonia": "EE",
    "Ukraine": "UA",
    "Brazil": "BR",
    "Denmark": "DK",
    "Japan": "JP",
    "Mexico": "MX",
    "Argentina": "AR",
    "South Africa": "ZA"
  };

  function countryFlagEmoji(country) {
    var code = COUNTRY_TO_FLAG_CODE[country];
    if (!code || code.length !== 2) return "";
    return String.fromCodePoint(
      127397 + code.charCodeAt(0),
      127397 + code.charCodeAt(1)
    );
  }

  function fmtDate(iso) {
    if (!iso) return "";
    var p = String(iso).slice(0, 10).split("-");
    if (p.length !== 3) return String(iso);
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var m = months[Number(p[1]) - 1] || p[1];
    return Number(p[2]) + " " + m + " " + p[0];
  }

  function dateRangeLabel(start, end) {
    var a = fmtDate(start);
    if (!a) return "";
    var b = end ? fmtDate(end) : "";
    return b && b !== a ? (a + " – " + b) : a;
  }

  /** Compact place/date card for Same-weekend event rows (not a metric tip). */
  function concurrentEventTipHtml(c) {
    if (!c) return "";
    var name = String(c.name || "Event");
    var country = c.country ? String(c.country) : "";
    var city = c.city ? String(c.city) : "";
    var flag = countryFlagEmoji(country);
    var place = [country, city].filter(Boolean).join(" · ");
    var dates = dateRangeLabel(c.start, c.end);
    var html = '<div class="dyn-float-tip__y">' + esc(name) + "</div>";
    if (place) {
      html += '<div class="dyn-float-tip__place">' +
        (flag
          ? '<span class="dyn-float-tip__flag" aria-hidden="true">' + flag + "</span>"
          : "") +
        "<span>" + esc(place) + "</span></div>";
    }
    if (dates) {
      html += '<div class="dyn-float-tip__dates">' + esc(dates) + "</div>";
    }
    return html;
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
    // Solid lines; open/partial year dashed.
    // Hollow ring = present in the chart's last year (current period).
    // Filled dot = lone single value (no lasting line); never on multi-point segs.
    function lineEndRing(lineKey, x, y, color, opacity) {
      return '<circle class="dyn-line-end" data-line="' + esc(lineKey) +
        '" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) +
        '" r="3" fill="#fff" stroke="' + esc(color) +
        '" stroke-width="1.5" opacity="' + opacity + '"/>';
    }
    function lineLoneDot(lineKey, x, y, color, opacity) {
      return '<circle class="dyn-line-dot" data-line="' + esc(lineKey) +
        '" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) +
        '" r="2.4" fill="' + esc(color) +
        '" stroke="#fff" stroke-width="0.8" opacity="' + opacity + '"/>';
    }
    var lastYearKey = model.years && model.years.length
      ? String(model.years[model.years.length - 1])
      : null;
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
        }
      });
      var endPt = lastYearKey && line.byYear ? line.byYear[lastYearKey] : null;
      var hasEndRing = !!(endPt && endPt.v != null && isFinite(endPt.v) &&
        endPt.x != null && endPt.y != null);
      if (hasEndRing) {
        parts.push(lineEndRing(line.key, endPt.x, endPt.y, line.color, op));
      }
      // Single-value nomination: filled dot (skip if already the last-year ring).
      (line.segs || []).forEach(function (seg) {
        var pts = segPts(seg);
        if (pts.length !== 1) return;
        var p = pts[0];
        if (hasEndRing && lastYearKey && String(p.year) === lastYearKey) return;
        parts.push(lineLoneDot(line.key, p.x, p.y, line.color, op));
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

  /** Geo filter for one breakdown row (focus scope for What changed top). */
  function geoForBreakdownRow(grain, row, baseGeo) {
    if (!row) return baseGeo || {};
    if (grain === "continent") return { continent: row.key };
    if (grain === "country") return { country: row.key };
    if (grain === "state") return { country: "United States", state: row.key };
    if (grain === "region") {
      if (String(row.key).indexOf("US|") === 0) {
        return { country: "United States", state: String(row.key).slice(3) };
      }
      if (String(row.key).indexOf("C|") === 0) {
        return { country: String(row.key).slice(2) };
      }
      return { country: row.key };
    }
    if (grain === "city") {
      return {
        city: row.sample && row.sample.city,
        country: row.sample && row.sample.country,
        state: row.sample && row.sample.state
      };
    }
    if (grain === "event") return { event_id: row.key };
    return baseGeo || {};
  }

  function scopeTitle(host) {
    var s = host.state;
    if (s.dynEventId != null) {
      var eds = eventEditionsSorted(host);
      return (eds[0] && eds[0].name) || ("Event " + s.dynEventId);
    }
    if (s.city) return s.city;
    if (s.regionState) return s.regionState;
    if (s.country) return s.country;
    if (s.continent) return s.continent;
    return "World";
  }

  /** Edition crumb: year only (event name is the previous crumb). */
  function editionCrumbLabel(host) {
    var key = String(host.state.dynEditionKey || "");
    var year = Number(key.split("-")[0]);
    return isFinite(year) ? String(year) : (key || "Edition");
  }

  /** All editions of the open event, newest → oldest (same as Editions table). */
  function eventEditionsSorted(host) {
    var eid = Number(host.state.dynEventId);
    if (!isFinite(eid)) return [];
    return host.editions().filter(function (e) {
      return Number(e.event_id) === eid;
    }).slice().sort(function (a, b) {
      return Number(b.year) - Number(a.year) || Number(b.month) - Number(a.month);
    });
  }

  function editionYearLabel(EG, edition, allOfEvent) {
    var y = Number(edition.year);
    var sameYear = (allOfEvent || []).filter(function (e) {
      return Number(e.year) === y;
    }).length;
    if (sameYear > 1) return EG.editionMonthLabel(edition.year, edition.month);
    return String(y);
  }

  /** Full-history ordinal baked from event_editions.csv (1991+). */
  function editionOrdinalText(edition) {
    var n = Number(edition && edition.edition);
    if (!isFinite(n) || n < 1) return "";
    return "#" + String(Math.round(n));
  }

  function editionLabelForSelect(EG, edition, allOfEvent) {
    var year = editionYearLabel(EG, edition, allOfEvent);
    var ord = editionOrdinalText(edition);
    return ord ? (ord + " · " + year) : year;
  }

  /**
   * X-axis keys for event/edition charts. Must be unique: lineChartModel
   * indexes points by year string, so two editions in one calendar year
   * need month-qualified labels (same rule as the edition select).
   */
  function editionChartAxisKeys(EG, eds) {
    return (eds || []).map(function (e) {
      return editionYearLabel(EG, e, eds);
    });
  }

  /** Grain-style year switch in the crumb (stay on edition card). */
  function editionCrumbSelectHtml(host) {
    var EG = root.EGDynamics;
    var selected = String(host.state.dynEditionKey || "");
    var eds = eventEditionsSorted(host);
    if (!eds.length) {
      return '<button type="button" disabled>' + esc(editionCrumbLabel(host)) +
        "</button>";
    }
    var opts = eds.map(function (e) {
      var key = EG.editionKey(e.year, e.month);
      return '<option value="' + esc(key) + '"' +
        (key === selected ? " selected" : "") + ">" +
        esc(editionLabelForSelect(EG, e, eds)) + "</option>";
    }).join("");
    return '<div class="dyn-edition-year-switch dyn-th-switch">' +
      '<select id="dynEditionSelect" class="wsdc-select eg-grain-select" aria-label="Edition year">' +
      opts +
      "</select></div>";
  }

  /** Prefer host geo; if event is open and parents missing, fill from editions. */
  function eventGeoPath(host) {
    var s = host.state;
    var path = {
      continent: s.continent || null,
      country: s.country || null,
      regionState: s.regionState || null,
      city: s.city || null
    };
    if (s.dynEventId == null) return path;
    if (path.continent && path.country && path.city &&
        (path.country !== "United States" || path.regionState)) {
      return path;
    }
    var id = Number(s.dynEventId);
    var sample = null;
    (host.editions() || []).forEach(function (e) {
      if (!e || Number(e.event_id) !== id) return;
      if (!sample) {
        sample = e;
        return;
      }
      var ey = Number(e.year) * 100 + Number(e.month || 0);
      var sy = Number(sample.year) * 100 + Number(sample.month || 0);
      if (ey >= sy) sample = e;
    });
    if (!sample) return path;
    path.continent = path.continent || sample.continent || null;
    path.country = path.country || sample.country || null;
    path.city = path.city || sample.city || null;
    if (path.country === "United States") {
      path.regionState = path.regionState || sample.state || null;
    } else {
      path.regionState = null;
    }
    // Keep host.state in sync so crumb jumps land on the right geo.
    if (!s.continent && path.continent) s.continent = path.continent;
    if (!s.country && path.country) s.country = path.country;
    if (!s.city && path.city) s.city = path.city;
    if (path.country === "United States" && !s.regionState && path.regionState) {
      s.regionState = path.regionState;
      s.level = "state";
    } else if (s.country && s.level === "world") {
      s.level = "country";
    }
    return path;
  }

  function crumbHtml(host) {
    var s = host.state;
    var geo = eventGeoPath(host);
    var parts = [];
    function add(label, action, current) {
      if (!label) return;
      if (parts.length) parts.push('<span class="sep">/</span>');
      if (current) {
        parts.push('<button type="button" disabled data-dyn-tip="' + esc(label) + '">' +
          esc(label) + "</button>");
      } else {
        parts.push(
          '<button type="button" data-dyn-jump="' + esc(action) +
          '" data-dyn-tip="' + esc(label) + '">' + esc(label) + "</button>"
        );
      }
    }
    var onEvent = s.dynEventId != null;
    add("World", "world", !geo.continent && !onEvent);
    if (geo.continent) {
      add(geo.continent, "continent", !!geo.continent && !geo.country && !onEvent);
    }
    if (geo.country) {
      add(geo.country, "country",
        !!geo.country && !geo.regionState && !geo.city && !onEvent);
    }
    if (geo.regionState) {
      add(geo.regionState, "state", !!geo.regionState && !geo.city && !onEvent);
    }
    if (geo.city) {
      add(geo.city, "city", !!geo.city && !onEvent);
    }
    if (onEvent) {
      add(scopeTitle(host), "event", s.dynEditionKey == null);
    }
    // Edition year lives in #dynEditionYearSlot (header select, not a crumb link).
    return parts.join("");
  }

  function syncDynEditionYearSlot(host) {
    var slot = document.getElementById("dynEditionYearSlot");
    if (!slot) return;
    if (!host.state.dynEditionKey) {
      slot.hidden = true;
      slot.innerHTML = "";
      return;
    }
    slot.hidden = false;
    slot.innerHTML = '<span class="sep" aria-hidden="true">/</span>' +
      editionCrumbSelectHtml(host);
  }

  var GRAIN_LABELS = {
    continent: "Continents",
    country: "Countries",
    region: "Regions",
    state: "States",
    city: "Cities",
    event: "Events"
  };
  // Same singular labels as the main Monitor region-list grain select.
  var GRAIN_SELECT_LABELS = {
    continent: "Continent",
    country: "Country",
    region: "Region",
    state: "State",
    city: "City",
    event: "Event"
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
    // Edition card is one weekend — period From/To is not relevant there.
    if (s.dynEditionKey) return "";
    var years = host.years();
    // Grain lives in the table toolbar (Monitor-style). Years stay in the head.
    return '<div class="dyn-period-ctls" role="group" aria-label="Period">' +
      '<div class="dyn-period-ctl">' +
      '<span class="dyn-period-ctl__lbl" id="dynFromLbl">From</span>' +
      '<select id="dynFrom" class="wsdc-select" aria-labelledby="dynFromLbl">' +
      yearOptsHtml(years, s.dynFrom) + "</select></div>" +
      '<div class="dyn-period-ctl">' +
      '<span class="dyn-period-ctl__lbl" id="dynToLbl">To</span>' +
      '<select id="dynTo" class="wsdc-select" aria-labelledby="dynToLbl">' +
      yearOptsHtml(years, s.dynTo) + "</select></div>" +
      "</div>";
  }

  /** Step-back pill next to crumb (same idea as Monitor #backBtn). */
  function syncDynBackBtn(host) {
    var btn = document.getElementById("dynBackBtn");
    if (!btn) return;
    var s = host.state;
    var action = null;
    var label = "Back";
    if (s.dynEditionKey) {
      action = "back-edition";
      label = "Back";
    } else if (s.dynEventId != null) {
      action = "back-event";
      label = "Back";
    }
    if (!action) {
      btn.hidden = true;
      btn.removeAttribute("data-dyn-jump");
      return;
    }
    btn.hidden = false;
    btn.textContent = label;
    btn.setAttribute("data-dyn-jump", action);
    var tip = action === "back-edition" ? "Back to event" : "Back to geography";
    btn.setAttribute("aria-label", tip);
    btn.setAttribute("data-dyn-tip", tip);
  }


  var COMPARE_MAX = 4;
  var DRIVER_LABELS = {
    ex: "Existing",
    nw: "New",
    rt: "Returning",
    gn: "Absent"
  };
  var DRIVER_COLORS = {
    ex: "#94a3b8",
    nw: "#34b87a",
    rt: "#8b7ec8",
    gn: "#e06b6b"
  };
  var METRIC_OPTS = [
    { id: "entries", label: "Entries", fmt: "n", seriesKey: "entries" },
    { id: "events", label: "Events", fmt: "n", seriesKey: "events" },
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

  /**
   * If focus is empty but exactly one compare key remains, promote it to focus.
   * Prevents KPI (Total) + chart (compare row) mismatch for avg / big number.
   */
  function promoteLoneCompare(host) {
    if (focusKeyOf(host)) return;
    var cmp = compareKeysOf(host);
    if (cmp.length !== 1) return;
    host.state.dynFocusKey = cmp[0];
    host.state.dynCompareKeys = [];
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

  /** Period Δ / What changed ready for this To year (open year from Sep). */
  function periodCompareReady(host) {
    return root.EGDynamics.periodCompareReady(
      host.state.dynTo, host.dataThrough()
    );
  }

  function periodCompareLockedMsg() {
    return "Period comparison for the open year unlocks from September " +
      "(year-to-date needs enough of the year). KPI charts, events and editions " +
      "already include what has been published.";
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
      // Number only — dashed line already reads as period average.
      extras.push(
        '<line x1="' + model.padL + '" x2="' + (model.width - model.padR) +
        '" y1="' + ay.toFixed(1) + '" y2="' + ay.toFixed(1) +
        '" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4 3"/>' +
        '<text x="' + (model.width - model.padR + 2) + '" y="' + (ay + 3).toFixed(1) +
        '" font-size="9" fill="#94a3b8">' +
        esc(fmtMetric(metric === "entriesPerEvent" ? "1" : "n", avg)) + "</text>"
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
    // Latest value lives in the card big number — no end-point label on the line.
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

  function metricActiveRows(series, metric) {
    return (series || []).filter(function (p) {
      return p && !p.missing && p[metric] != null && isFinite(p[metric]);
    });
  }

  /** Latest year in range (incl. open YTD) — KPI headline level. */
  function metricLatest(series, metric) {
    var rows = metricActiveRows(series, metric);
    if (!rows.length) return { year: null, value: null, partial: false };
    var end = rows[rows.length - 1];
    return { year: end.year, value: end[metric], partial: !!end.partial };
  }

  function tipNoteFromPoint(pt) {
    if (!pt || !pt.meta) return null;
    var info = pt.meta.meta || pt.meta;
    if (info.tipNote) return String(info.tipNote);
    if (info.flags && info.flags.length) {
      return info.flags.map(function (f) {
        return f.label + (f.detail ? " (" + f.detail + ")" : "");
      }).join(" · ");
    }
    if (info.tier != null && info.tier !== "") {
      return "Tier " + info.tier;
    }
    return null;
  }

  function chartTipYears(model, years, fmt) {
    return (years || []).map(function (y, i) {
      var partial = false;
      var rows = model.lines.map(function (line) {
        var pt = line.byYear && line.byYear[String(y)];
        var value = pt ? pt.v : null;
        if (pt && pt.partial) partial = true;
        // Absent point (null / missing / zero-as-absent) — omit from tip.
        if (value == null || !isFinite(value)) return null;
        var yoyAbs = null;
        var yoyPct = null;
        var yoyVs = null;
        if (i > 0) {
          var prev = line.byYear && line.byYear[String(years[i - 1])];
          if (prev && prev.v != null && isFinite(prev.v)) {
            yoyAbs = value - prev.v;
            yoyPct = prev.v ? yoyAbs / prev.v : null;
            yoyVs = years[i - 1];
          }
        }
        return {
          key: line.key,
          label: line.label,
          color: line.color,
          value: value,
          yoyAbs: yoyAbs,
          yoyPct: yoyPct,
          yoyVs: yoyVs,
          note: tipNoteFromPoint(pt)
        };
      }).filter(Boolean);
      return {
        year: y,
        partial: partial,
        x: model.xAt(i),
        fmt: fmt || "n",
        rows: rows
      };
    });
  }

  function metricCardYearLabel(latest) {
    if (!latest || latest.year == null) return "";
    return String(latest.year) + (latest.partial ? " YTD" : "");
  }

  /**
   * Compare mode: short final values only (no names), colored like the lines.
   * YoY / detail stays in the chart tooltip. Caps at COMPARE_MAX.
   */
  function compareValuePillsHtml(seriesList, metricId, fmt) {
    var pills = (seriesList || []).filter(Boolean).slice(0, COMPARE_MAX).map(function (s) {
      var latest = metricLatest(s.points || [], metricId);
      var label = s.label || s.key || "";
      // Numbers only — YTD is already on the period line; tip has the rest.
      return '<span class="dyn-metric-card__pill" style="color:' + esc(s.color || "#0b1221") + '"' +
        ' data-dyn-tip="' + esc(label) + '">' +
        esc(fmtMetric(fmt, latest.value)) +
        "</span>";
    }).join("");
    return '<div class="dyn-metric-card__vals" role="group" aria-label="Latest values">' +
      pills + "</div>";
  }

  function metricCard(host, bd, years, meta, seriesList, scopeName, compare, opts) {
    opts = opts || {};
    var EG = root.EGDynamics;
    // Single-series KPI must use the same series for line, avg, and big number.
    var primary = !compare && seriesList && seriesList.length === 1
      ? seriesList[0]
      : null;
    var row = primary && primary.key !== "__total__"
      ? findRow(bd, primary.key)
      : (focusKeyOf(host) ? findRow(bd, focusKeyOf(host)) : null);
    var series = primary
      ? (primary.points || [])
      : (row ? row.series : bd.total);
    var avgs = row
      ? (row.averages || EG.periodAverages(series))
      : EG.periodAverages(series || bd.total);
    var latest = metricLatest(series, meta.id);
    var chartH = opts.compact ? 96 : 150;
    var model = EG.lineChartModel(seriesList, {
      metric: meta.id,
      years: years,
      width: 300,
      height: chartH,
      padL: opts.compact ? 22 : 28,
      // Room for avg tick only; end value is the card big number / compare pills.
      padR: compare ? 10 : (opts.compact ? 18 : 28),
      padT: opts.compact ? 10 : 14,
      padB: opts.compact ? 18 : 22
    });
    var tipYears = chartTipYears(model, years, meta.fmt);
    var tipJson = JSON.stringify(tipYears).replace(/</g, "\\u003c");
    var cardScope = primary && primary.key !== "__total__"
      ? (primary.label || scopeName)
      : scopeName;
    // Headline is the latest year level; chart still shows the selected window.
    // Period line is omitted when the view title already carries scope/window.
    var periodLine = compare
      ? (scopeName + " · " + periodLabel(host))
      : (cardScope + " · " + metricCardYearLabel(latest));
    var cls = "dyn-metric-card" +
      (opts.primary ? " is-primary" : "") +
      (opts.compact ? " is-compact" : "");
    var head =
      '<div class="' + cls + '" data-metric="' + esc(meta.id) + '">' +
      (opts.hidePeriod
        ? ""
        : ('<div class="dyn-metric-card__period">' + esc(periodLine) + "</div>")) +
      '<div class="dyn-metric-card__name">' + esc(meta.label) + "</div>";
    var body;
    if (compare) {
      body = compareValuePillsHtml(seriesList, meta.id, meta.fmt) +
        '<div class="dyn-chart">' +
        renderLineSvg(model, null) +
        '<script type="application/json" class="dyn-chart-tipdata">' +
        tipJson + "</script></div>";
    } else {
      body =
        '<div class="dyn-metric-card__val">' +
        esc(fmtMetric(meta.fmt, latest.value)) +
        (latest.partial ? ' <span class="dyn-metric-card__ytd">YTD</span>' : "") +
        "</div>" +
        '<div class="dyn-chart">' +
        enrichChartSvg(model, meta.id, avgs, null, false) +
        '<script type="application/json" class="dyn-chart-tipdata">' +
        tipJson + "</script></div>";
    }
    return head + body + "</div>";
  }

  function chipsHtml(host, bd) {
    var focus = focusKeyOf(host);
    var cmp = compareKeysOf(host);
    // Always reserve the chips slot so focus/compare does not jump the table.
    if (!focus && !cmp.length) {
      return '<div class="dyn-chips dyn-chips--empty" aria-hidden="true"></div>';
    }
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

  function seriesYearPoint(series, year) {
    if (year == null) return null;
    var rows = series || [];
    for (var i = 0; i < rows.length; i++) {
      var p = rows[i];
      if (p && !p.missing && Number(p.year) === Number(year)) return p;
    }
    return null;
  }

  function fmtPctDelta(net, start) {
    if (start == null || !isFinite(start) || start === 0) return null;
    if (net == null || !isFinite(net)) return null;
    var pct = Math.round((net / Math.abs(start)) * 100);
    if (!pct) return "0%";
    return (pct > 0 ? "+" : "−") + Math.abs(pct) + "%";
  }

  /** Absolute + relative vs period start, e.g. "+142 (+88%)". */
  function fmtAbsPctDelta(net, start) {
    if (net == null || !isFinite(net)) return null;
    var absTxt = fmtSigned(net);
    var pctTxt = fmtPctDelta(net, start);
    return pctTxt ? absTxt + " (" + pctTxt + ")" : absTxt;
  }

  function periodEndpointTipHtml(opts) {
    var html = '<div class="dyn-float-tip__y">' + esc(String(opts.yearLabel || "")) + "</div>";
    if (opts.deltaLabel) {
      html += '<div class="dyn-float-tip__delta">' + esc(opts.deltaLabel) + "</div>";
    } else if (opts.deltaPct) {
      html += '<div class="dyn-float-tip__delta">' + esc(opts.deltaPct) + "</div>";
    }
    html += '<div class="dyn-float-tip__row dyn-float-tip__row--plain">' +
      "<span>Entries</span><strong>" + esc(fmtN(opts.entries)) + "</strong></div>";
    html += '<div class="dyn-float-tip__row dyn-float-tip__row--plain">' +
      "<span>Events</span><strong>" + esc(fmtN(opts.events)) + "</strong></div>";
    html += '<div class="dyn-float-tip__row dyn-float-tip__row--plain">' +
      "<span>Entries / event</span><strong>" + esc(fmt1(opts.entriesPerEvent)) +
      "</strong></div>";
    return html;
  }

  /** Driver keys with a non-zero segment on the current What-changed viz. */
  function driverKeysOnViz(view, period, yearly) {
    var present = Object.create(null);
    if (view === "period") {
      var parts = (period && period.parts) || {};
      ["ex", "nw", "rt", "gn"].forEach(function (k) {
        if (parts[k]) present[k] = true;
      });
    } else {
      (yearly || []).forEach(function (y) {
        ["ex", "nw", "rt", "gn"].forEach(function (k) {
          if ((y.parts && y.parts[k]) || 0) present[k] = true;
        });
      });
    }
    return ["ex", "nw", "rt", "gn"].filter(function (k) { return present[k]; });
  }

  function driversChartTitle(view) {
    // Chart titles only — scope is already clear from selection / chips.
    return view === "period"
      ? "How entries moved from start to end"
      : "What drove entry change each year";
  }

  function driversChartInfoHtml() {
    return '<button type="button" class="wsdc-info-btn dyn-drivers__info" id="dynDriversChartInfoBtn"' +
      ' aria-label="How to read What changed" aria-expanded="false"' +
      ' aria-controls="dynDriversChartTip">i</button>' +
      '<div class="dyn-drivers__tip" id="dynDriversChartTip" role="tooltip" hidden>' +
      '<p class="dyn-drivers__tip-lead">Did entries grow because events got bigger, or because events appeared and disappeared? This chart splits the change into four parts. Pick a row in the table to see it for one place.</p>' +
      "<ul>" +
      "<li><strong>Existing</strong> — events held in both years. Shows whether they gained or lost dancers.</li>" +
      "<li><strong>New</strong> — first edition of the series in full WSDC history (from 1991), not the first year loaded in this dashboard.</li>" +
      "<li><strong>Returning</strong> — events that skipped a year and came back.</li>" +
      "<li><strong>Absent</strong> — events that were held before but not this time. Always negative.</li>" +
      "<li><strong>Year by year</strong> — one column per year compared with the year before. The number on each column is the net change.</li>" +
      "<li><strong>Whole period</strong> — from the first year straight to the last year, one step per part.</li>" +
      "<li><strong>Open year</strong> — available from September, as year-to-date. Earlier months stay on KPI / event / edition views.</li>" +
      "</ul></div>";
  }

  function driversColInfoBtnHtml() {
    return '<button type="button" class="wsdc-info-btn dyn-drivers-col-info" id="dynDriversColInfoBtn"' +
      ' aria-label="How to read What drove it" aria-expanded="false"' +
      ' aria-controls="dynDriversColTip">i</button>';
  }

  function driversColTipHtml() {
    return '<div class="dyn-drivers-col-tip" id="dynDriversColTip" role="tooltip" hidden>' +
      '<p class="dyn-drivers__tip-lead">The bar has two separate halves. They answer different questions, so don’t compare their lengths with each other.</p>' +
      "<ul>" +
      "<li><strong>Left, short half — how much was lost.</strong> Lost entries as a share of the starting year. The longest red bar in the table is the row that lost the biggest share, and the others are scaled to it.</li>" +
      "<li><strong>Right, long half — where the growth came from.</strong> It is always full width. The colors show the split between existing, new and returning events, but not how big the growth was.</li>" +
      "<li>Hover the bar to see the actual numbers.</li>" +
      "<li>For an open To year this column appears from September (same rule as Δ and What changed).</li>" +
      "</ul></div>";
  }

  function driversBlockHtml(host, drivers, scopeName, series) {
    if (!drivers || !drivers.period) return "";
    var view = host.state.dynDriverView === "period" ? "period" : "years";
    var period = drivers.period;
    var yearly = drivers.yearly || [];
    var chart = view === "period"
      ? periodWaterfallSvg(period, series)
      : yearlyDriversSvg(yearly);
    // Legend only for colors that actually appear on the chart.
    var onViz = driverKeysOnViz(view, period, yearly);
    var keys = onViz.map(function (k) {
      return '<span class="dyn-drivers__key" style="color:' + DRIVER_COLORS[k] + '">' +
        esc(DRIVER_LABELS[k]) + "</span>";
    }).join('<span class="dyn-drivers__key-sep" aria-hidden="true">·</span>');
    var keysHtml = onViz.length
      ? ('<div class="dyn-drivers__keys" aria-label="Driver colors">' + keys + "</div>")
      : "";
    return '<div class="dyn-drivers">' +
      '<div class="dyn-drivers__title-row">' +
      '<div class="dyn-drivers__title-wrap">' +
      '<div class="dyn-drivers__title">' + esc(driversChartTitle(view)) + "</div>" +
      driversChartInfoHtml() +
      "</div>" +
      '<div class="dyn-seg" role="group" aria-label="Drivers view">' +
      '<button type="button" data-dyn-dview="years" aria-pressed="' +
      (view === "years" ? "true" : "false") + '">Year by year</button>' +
      '<button type="button" data-dyn-dview="period" aria-pressed="' +
      (view === "period" ? "true" : "false") + '">Whole period</button>' +
      "</div></div>" +
      (keysHtml ? ('<div class="dyn-drivers__head">' + keysHtml + "</div>") : "") +
      chart +
      "</div>";
  }

  function driverPartsTip(parts, net, yearLabel) {
    var title = String(yearLabel || "");
    if (net != null && isFinite(net)) {
      title += " (" + fmtSigned(net) + ")";
    }
    var rows = ["ex", "nw", "rt", "gn"].map(function (k) {
      var v = (parts && parts[k]) || 0;
      if (!v) return "";
      return '<div class="dyn-float-tip__series">' +
        '<div class="dyn-float-tip__name" style="color:' + DRIVER_COLORS[k] + '">' +
        esc(DRIVER_LABELS[k]) + "</div>" +
        '<div class="dyn-float-tip__main">' + esc(fmtSigned(v)) + "</div></div>";
    }).join("");
    return '<div class="dyn-float-tip__y">' + esc(title) + "</div>" + rows;
  }

  function yearlyDriversSvg(yearly) {
    var W = 760;
    var H = 176;
    var left = 52;
    var right = 12;
    // Extra room so net labels and ±axis ticks stay inside the SVG frame.
    var top = 18;
    var bottom = 26;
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
    var lim = Math.ceil((ext * 1.22) / 100) * 100 || 100;
    function yAt(v) {
      return top + ((lim - v) / (2 * lim)) * (H - top - bottom);
    }
    function clampLabelY(y, forNeg) {
      var minY = 12;
      var maxY = H - bottom - (forNeg ? 2 : 14);
      return Math.max(minY, Math.min(maxY, y));
    }
    var band = (W - left - right) / Math.max(yearly.length, 1);
    var bw = Math.min(band * 0.5, 32);
    var parts = [
      '<svg class="dyn-drivers-svg" viewBox="0 0 ' + W + " " + H +
      '" overflow="visible" role="img" aria-label="Year-over-year entries change by driver">'
    ];
    [-lim, 0, lim].forEach(function (v) {
      var yy = yAt(v);
      var ty = v === lim ? yy + 10 : (v === -lim ? yy - 2 : yy + 3);
      parts.push(
        '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + yy.toFixed(1) +
        '" y2="' + yy.toFixed(1) + '" stroke="' + (v === 0 ? "#94a3b8" : "#eef2f7") + '"/>' +
        '<text x="' + (left - 6) + '" y="' + ty.toFixed(1) +
        '" text-anchor="end" font-size="9" fill="#94a3b8">' +
        esc(v === 0 ? "0" : fmtSigned(v)) + "</text>"
      );
    });
    yearly.forEach(function (y, i) {
      var cx = left + band * i + (band - bw) / 2;
      var pos = 0;
      var neg = 0;
      var net = y.net || 0;
      var yearLbl = String(y.year) + (y.partial ? " YTD" : "");
      var yearTip = driverPartsTip(y.parts, net, yearLbl);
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
        // Same full-year tip on every segment (net lives in the title).
        parts.push(
          '<rect class="dyn-driver-hit" data-tip-enc="' +
          encodeURIComponent(yearTip) + '" x="' + cx.toFixed(1) + '" width="' +
          bw.toFixed(1) + '" y="' + Math.min(yAt(a), yAt(b)).toFixed(1) +
          '" height="' + Math.max(1, Math.abs(yAt(a) - yAt(b))).toFixed(1) +
          '" fill="' + DRIVER_COLORS[k] + '"/>'
        );
      });
      // Net change label only (no thick marker bar).
      if (Object.keys(y.parts || {}).length) {
        var stackTop = Math.max(pos, 0);
        var stackBot = Math.min(neg, 0);
        var labelY = net >= 0
          ? clampLabelY(yAt(stackTop) - 6, false)
          : clampLabelY(yAt(stackBot) + 12, true);
        parts.push(
          '<text x="' + (cx + bw / 2).toFixed(1) + '" y="' + labelY.toFixed(1) +
          '" text-anchor="middle" font-size="10" font-weight="600" fill="#0b1221">' +
          esc(fmtSigned(net)) + "</text>"
        );
      }
      var lbl = String(y.year) + (y.partial ? " YTD" : "");
      parts.push(
        '<text x="' + (cx + bw / 2).toFixed(1) + '" y="' + (H - 10) +
        '" text-anchor="middle" font-size="9" fill="#64748b">' + esc(lbl) + "</text>"
      );
    });
    parts.push("</svg>");
    return parts.join("");
  }

  function periodWaterfallSvg(period, series) {
    var startPt = seriesYearPoint(series, period.startYear);
    var endPt = seriesYearPoint(series, period.endYear);
    var startEntries = startPt && startPt.entries != null ? startPt.entries : period.start;
    var endEntries = endPt && endPt.entries != null ? endPt.entries : period.end;
    var net = period.net != null
      ? period.net
      : (startEntries != null && endEntries != null ? endEntries - startEntries : null);
    var steps = [
      { label: String(period.startYear), total: period.start, end: "start" },
      { label: DRIVER_LABELS.ex, d: (period.parts && period.parts.ex) || 0, k: "ex" },
      { label: DRIVER_LABELS.nw, d: (period.parts && period.parts.nw) || 0, k: "nw" },
      { label: DRIVER_LABELS.rt, d: (period.parts && period.parts.rt) || 0, k: "rt" },
      { label: DRIVER_LABELS.gn, d: (period.parts && period.parts.gn) || 0, k: "gn" },
      {
        label: String(period.endYear) + (period.partial ? " YTD" : ""),
        total: period.end,
        end: "end"
      }
    ].filter(function (s) {
      return s.total != null || (s.d != null && s.d !== 0);
    });
    var W = 760;
    var H = 168;
    var left = 44;
    var right = 12;
    var top = 18;
    var bottom = 26;
    var run = 0;
    var peak = 0;
    steps.forEach(function (s) {
      run = s.total != null ? s.total : run + s.d;
      if (run > peak) peak = run;
    });
    var max = peak * 1.2 || 100;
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
      if (b.s.end === "start") {
        tip = periodEndpointTipHtml({
          yearLabel: b.s.label,
          entries: startEntries,
          events: startPt && startPt.events,
          entriesPerEvent: startPt && startPt.entriesPerEvent
        });
      } else if (b.s.end === "end") {
        tip = periodEndpointTipHtml({
          yearLabel: b.s.label,
          entries: endEntries,
          events: endPt && endPt.events,
          entriesPerEvent: endPt && endPt.entriesPerEvent,
          deltaLabel: fmtAbsPctDelta(net, startEntries)
        });
      } else {
        tip = periodWaterfallDriverTipHtml(period, b.s.k, b.s.d);
      }
      parts.push(
        '<rect class="dyn-driver-hit" data-tip-enc="' + encodeURIComponent(tip) +
        '" x="' + b.cx.toFixed(1) + '" width="' + bw.toFixed(1) +
        '" y="' + b.top.toFixed(1) + '" height="' +
        Math.max(1, b.bot - b.top).toFixed(1) + '" rx="2" fill="' + color + '"/>' +
        '<text x="' + (b.cx + bw / 2).toFixed(1) + '" y="' + (b.top - 6).toFixed(1) +
        '" text-anchor="middle" font-size="10" font-weight="600" fill="#0b1221">' +
        esc(lab) + "</text>" +
        '<text x="' + (b.cx + bw / 2).toFixed(1) + '" y="' + (H - 8) +
        '" text-anchor="middle" font-size="9" font-weight="650" fill="' +
        (b.s.k && DRIVER_COLORS[b.s.k] ? DRIVER_COLORS[b.s.k] : "#64748b") +
        '">' + esc(b.s.label) + "</text>"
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
    // One event row ≈ 1 event/yr — Events and Entries/event sparks are meaningless.
    if (host.state.dynGrain === "event") return "entries";
    var id = host.state.dynSparkMetric || "entries";
    if (id !== "entries" && id !== "events" && id !== "entriesPerEvent") id = "entries";
    return id;
  }

  function sparkMetricLabel(id) {
    if (id === "events") return "Events";
    if (id === "entriesPerEvent") return "Entries / event";
    return "Entries";
  }

  function sparkMarkTipHtml(mk, metricId) {
    var metric = sparkMetricLabel(metricId);
    var mode = mk.kind === "max"
      ? ("Maximum " + metric)
      : (mk.kind === "min"
        ? ("Minimum " + metric)
        : metric);
    var val = metricId === "entriesPerEvent" ? fmt1(mk.v) : fmtN(mk.v);
    return '<div class="dyn-float-tip__y">' + esc(String(mk.year)) + "</div>" +
      '<div class="dyn-float-tip__mode">' + esc(mode) + "</div>" +
      '<div class="dyn-float-tip__main">' + esc(val) + "</div>";
  }

  function sparkSvgHtml(pts, metricId) {
    var EG = root.EGDynamics;
    var metric = metricId || "entries";
    var m = EG.sparklineModel(pts, 72, 22, 3);
    if (!m.path) return '<span class="dyn-muted">—</span>';
    var marks = (m.marks || []).map(function (mk) {
      var fill = mk.kind === "min" ? "#c04848"
        : (mk.kind === "max" ? "#1f8a65" : "#64748b");
      var tip = sparkMarkTipHtml(mk, metric);
      return '<circle class="dyn-spark-mark" data-tip-enc="' +
        encodeURIComponent(tip) +
        '" cx="' + mk.x.toFixed(1) + '" cy="' + mk.y.toFixed(1) +
        '" r="2.6" fill="' + fill + '"/>';
    }).join("");
    return '<span class="dyn-spark-wrap">' +
      '<svg class="dyn-spark" viewBox="0 0 72 22" aria-hidden="true">' +
      '<path d="' + m.path +
      '" fill="none" stroke="#94a3b8" stroke-width="1.4"' +
      ' stroke-linecap="round" stroke-linejoin="round"/>' +
      marks + "</svg></span>";
  }

  function sparkSelectHtml(host) {
    var cur = sparkMetricOf(host);
    if (host.state.dynGrain === "event") {
      return '<span class="dyn-th-static">Entries</span>';
    }
    var opts = [
      { id: "entries", label: "Entries" },
      { id: "events", label: "Events" },
      { id: "entriesPerEvent", label: "Entries / event" }
    ];
    return '<select id="dynSparkMetric" class="wsdc-select eg-metric-select" aria-label="Metric">' +
      opts.map(function (o) {
        return '<option value="' + o.id + '"' +
          (o.id === cur ? " selected" : "") + ">" + esc(o.label) + "</option>";
      }).join("") +
      "</select>";
  }

  function pctLabel(part, base) {
    if (base == null || !isFinite(base) || base === 0) return null;
    if (part == null || !isFinite(part) || !part) return null;
    return Math.round((Math.abs(part) / Math.abs(base)) * 100) + "%";
  }

  /** Whole-period waterfall tip for one driver bar (entries + event count). */
  function periodWaterfallDriverTipHtml(period, key, delta) {
    var label = DRIVER_LABELS[key] || key;
    var nMap = {
      ex: period && period.nExisting,
      nw: period && period.nNew,
      rt: period && period.nReturning,
      gn: period && period.nGone
    };
    var nLbl = {
      ex: "Events still running",
      nw: "New events",
      rt: "Returning events",
      gn: "Absent events"
    };
    var html = '<div class="dyn-float-tip__y">' + esc(label) + "</div>";
    html += '<div class="dyn-float-tip__row dyn-float-tip__row--plain">' +
      "<span>Entries</span><strong>" + esc(fmtSigned(delta)) + "</strong></div>";
    var n = nMap[key];
    if (n != null && isFinite(n)) {
      html += '<div class="dyn-float-tip__row dyn-float-tip__row--plain">' +
        "<span>" + esc(nLbl[key] || "Events") + "</span><strong>" +
        esc(fmtN(n)) + "</strong></div>";
    }
    // Existing only: growth of the same events vs their start-year entries
    // (not share of total period growth — that mixed +/− buckets).
    if (key === "ex" && period && period.existingStart) {
      var organic = fmtPctDelta(delta, period.existingStart);
      if (organic) {
        html += '<div class="dyn-float-tip__row dyn-float-tip__row--plain">' +
          "<span>Vs their start</span><strong>" + esc(organic) + "</strong></div>";
      }
    }
    return html;
  }

  function driverPartsRowsHtml(parts) {
    return ["ex", "nw", "rt", "gn"].map(function (k) {
      var v = (parts && parts[k]) || 0;
      if (!v) return "";
      return '<div class="dyn-float-tip__series">' +
        '<div class="dyn-float-tip__name" style="color:' + DRIVER_COLORS[k] + '">' +
        esc(DRIVER_LABELS[k]) + "</div>" +
        '<div class="dyn-float-tip__main">' + esc(fmtSigned(v)) + "</div>" +
        "</div>";
    }).join("");
  }

  /** Tip for Δ / What drove it: selected From→To window + signed drivers. */
  function periodDriversTipHtml(period, change, meta) {
    period = period || {};
    meta = meta || {};
    var parts = period.parts || {};
    var sides = driverBarSides(parts);
    var title;
    if (period.startYear != null && period.endYear != null) {
      title = String(period.startYear) + " → " + String(period.endYear) +
        (period.partial ? " YTD" : "");
    } else if (change && change.startYear != null && change.endYear != null) {
      title = String(change.startYear) + " → " + String(change.endYear);
    } else {
      title = "Selected period";
    }
    var net = period.net != null
      ? period.net
      : (change && change.abs != null
        ? change.abs
        : (parts.ex || 0) + (parts.nw || 0) + (parts.rt || 0) + (parts.gn || 0));
    var extra = "";
    if (meta.lossRate > 0) {
      extra += '<div class="dyn-float-tip__row dyn-float-tip__row--plain">' +
        "<span>Loss vs start</span><strong>" +
        esc(Math.round(meta.lossRate * 100) + "%") + "</strong></div>";
    }
    if (sides.sumPos > 0) {
      sides.pos.forEach(function (s) {
        var share = Math.round((Math.abs(s.v) / sides.sumPos) * 100);
        extra += '<div class="dyn-float-tip__row dyn-float-tip__row--plain">' +
          "<span>" + esc(DRIVER_LABELS[s.k]) + " of gains</span><strong>" +
          esc(share + "%") + "</strong></div>";
      });
    }
    return '<div class="dyn-float-tip__y">' + esc(title) + "</div>" +
      '<div class="dyn-float-tip__mode">Selected period</div>' +
      '<div class="dyn-float-tip__delta">' + esc(fmtSigned(net)) + "</div>" +
      driverPartsRowsHtml(parts) +
      extra;
  }

  /** Split driver parts into signed sides. */
  function driverBarSides(parts) {
    var neg = [];
    var pos = [];
    var sumNeg = 0;
    var sumPos = 0;
    ["ex", "nw", "rt", "gn"].forEach(function (k) {
      var v = (parts && parts[k]) || 0;
      if (!v) return;
      if (v < 0) {
        neg.push({ k: k, v: v });
        sumNeg += -v;
      } else {
        pos.push({ k: k, v: v });
        sumPos += v;
      }
    });
    return { neg: neg, pos: pos, sumNeg: sumNeg, sumPos: sumPos };
  }

  /** Loss as a fraction of period-start entries (0 if no start / no loss). */
  function driverBarLossRate(parts, period) {
    var sides = driverBarSides(parts);
    var start = period && period.start != null ? Number(period.start) : null;
    if (!sides.sumNeg || start == null || !isFinite(start) || start <= 0) return 0;
    return sides.sumNeg / start;
  }

  /** Max loss-of-start rate across table rows (shared left-track scale). */
  function driverBarMaxLossRate(periodList) {
    var max = 0;
    (periodList || []).forEach(function (period) {
      if (!period) return;
      var rate = driverBarLossRate(period.parts, period);
      if (rate > max) max = rate;
    });
    return max;
  }

  /**
   * Split driver bar:
   *  - Right (~80%): always 100% of gains — share of Σ(positive drivers).
   *  - Left (~20%): loss as % of period-start entries; fill scaled to the
   *    grain’s max loss-rate so rows are comparable. Gap between sides.
   */
  function driverBarHtml(parts, period, maxLossRate) {
    parts = parts || {};
    period = period || { parts: parts };
    var sides = driverBarSides(parts);
    if (!sides.neg.length && !sides.pos.length) {
      return '<span class="dyn-muted">—</span>';
    }
    // Debut / only-new in the window: a full green bar adds no information.
    var start = period.start != null ? Number(period.start) : null;
    var onlyNew = !sides.neg.length && sides.pos.length === 1 &&
      sides.pos[0].k === "nw";
    if (onlyNew && (!start || start <= 0 || period.nExisting === 0)) {
      return '<span class="dyn-driver-debut" title="First appearance in this period">New</span>';
    }
    var tip = periodDriversTipHtml(period, null, {
      lossRate: driverBarLossRate(parts, period),
      maxLossRate: maxLossRate || 0
    });
    var aria = ["ex", "nw", "rt", "gn"].filter(function (k) {
      return parts[k];
    }).map(function (k) {
      return DRIVER_LABELS[k] + " " + fmtSigned(parts[k]);
    }).join(", ");

    function gainSegs() {
      if (!sides.sumPos) return "";
      return sides.pos.map(function (s) {
        return '<i style="flex:' + Math.abs(s.v).toFixed(4) +
          ' 0 0;background:' + DRIVER_COLORS[s.k] + '"></i>';
      }).join("");
    }

    function lossFill() {
      if (!sides.sumNeg) return "";
      var rate = driverBarLossRate(parts, period);
      var maxR = maxLossRate > 0 ? maxLossRate : rate || 1;
      var pct = Math.max(0, Math.min(100, (rate / maxR) * 100));
      var segs = sides.neg.map(function (s) {
        return '<i style="flex:' + Math.abs(s.v).toFixed(4) +
          ' 0 0;background:' + DRIVER_COLORS[s.k] + '"></i>';
      }).join("");
      return '<span class="dyn-driver-bar__loss-fill" style="width:' +
        pct.toFixed(1) + '%">' + segs + "</span>";
    }

    return '<span class="dyn-driver-bar dyn-driver-bar--split" data-tip-enc="' +
      encodeURIComponent(tip) + '" aria-label="' + esc(aria) + '">' +
      '<span class="dyn-driver-bar__loss">' + lossFill() + "</span>" +
      '<span class="dyn-driver-bar__gap" aria-hidden="true"></span>' +
      '<span class="dyn-driver-bar__gain">' +
      (sides.sumPos ? gainSegs() : '<i class="dyn-driver-bar__pad" style="flex:1 0 0"></i>') +
      "</span></span>";
  }

  // Interactive Δ column — delta metrics only (Monitor-style switch + sort dir).
  var DELTA_METRIC_OPTS_GEO = [
    { id: "change", label: "Δ entries" },
    { id: "changePct", label: "Δ entries %" },
    { id: "dEvents", label: "Δ events" },
    { id: "dEventsPct", label: "Δ events %" },
    { id: "dEpe", label: "Δ entries / event" },
    { id: "dEpePct", label: "Δ entries / event %" }
  ];
  var DELTA_METRIC_OPTS_EVENT = [
    { id: "change", label: "Δ entries" },
    { id: "changePct", label: "Δ entries %" }
  ];

  function allowedDeltaMetrics(eventGrain) {
    return eventGrain ? DELTA_METRIC_OPTS_EVENT : DELTA_METRIC_OPTS_GEO;
  }

  function clampDynSort(host, eventGrain) {
    var allowed = allowedDeltaMetrics(eventGrain).map(function (o) { return o.id; });
    if (!host.state.dynSort || allowed.indexOf(host.state.dynSort) === -1) {
      host.state.dynSort = "change";
    }
    if (host.state.dynSortDir !== 1 && host.state.dynSortDir !== -1) {
      host.state.dynSortDir = -1;
    }
  }

  /** First→last active-year delta for a series metric (events / entriesPerEvent). */
  function seriesMetricDelta(series, metric) {
    var rows = (series || []).filter(function (p) {
      return p && !p.missing && p[metric] != null && isFinite(p[metric]);
    });
    if (!rows.length) {
      return {
        abs: null, pct: null,
        startYear: null, endYear: null, start: null, end: null
      };
    }
    var start = rows[0];
    var end = rows[rows.length - 1];
    var abs = end[metric] - start[metric];
    var pct = start[metric] ? abs / start[metric] : null;
    return {
      abs: abs,
      pct: pct,
      startYear: start.year,
      endYear: end.year,
      start: start[metric],
      end: end[metric]
    };
  }

  function rowDeltaBundle(r) {
    var series = (r && r.series) || [];
    return {
      change: (r && r.change) || {},
      dEvents: seriesMetricDelta(series, "events"),
      dEpe: seriesMetricDelta(series, "entriesPerEvent")
    };
  }

  function deltaMetricValue(bundle, metricId) {
    if (metricId === "change") {
      return bundle.change && bundle.change.abs != null ? bundle.change.abs : null;
    }
    if (metricId === "changePct") {
      return bundle.change && bundle.change.pct != null ? bundle.change.pct : null;
    }
    if (metricId === "dEvents") {
      return bundle.dEvents && bundle.dEvents.abs != null ? bundle.dEvents.abs : null;
    }
    if (metricId === "dEventsPct") {
      return bundle.dEvents && bundle.dEvents.pct != null ? bundle.dEvents.pct : null;
    }
    if (metricId === "dEpe") {
      return bundle.dEpe && bundle.dEpe.abs != null ? bundle.dEpe.abs : null;
    }
    if (metricId === "dEpePct") {
      return bundle.dEpe && bundle.dEpe.pct != null ? bundle.dEpe.pct : null;
    }
    return null;
  }

  function formatDeltaMetric(metricId, v) {
    if (v == null || !isFinite(v)) return "—";
    if (metricId === "changePct" || metricId === "dEventsPct" || metricId === "dEpePct") {
      return fmtPct(v);
    }
    if (metricId === "dEpe") return fmtSigned(Math.round(v * 10) / 10);
    return fmtSigned(v);
  }

  function deltaMetricTipHtml(metricId, bundle, period) {
    if (metricId === "change" || metricId === "changePct") {
      return periodDriversTipHtml(period, bundle.change || {});
    }
    var src = metricId.indexOf("dEpe") === 0 ? bundle.dEpe : bundle.dEvents;
    if (!src || src.startYear == null) return "";
    var title = String(src.startYear) + " → " + String(src.endYear);
    var main = metricId.indexOf("Pct") >= 0
      ? formatDeltaMetric(metricId, src.pct)
      : formatDeltaMetric(metricId, src.abs);
    return '<div class="dyn-float-tip__y">' + esc(title) + "</div>" +
      '<div class="dyn-float-tip__mode">Selected period</div>' +
      '<div class="dyn-float-tip__delta">' + esc(main) + "</div>";
  }

  function deltaMetricSelectHtml(host, eventGrain) {
    clampDynSort(host, eventGrain);
    var cur = host.state.dynSort || "change";
    return '<div class="dyn-delta-metric">' +
      '<select id="dynSortMetric" class="wsdc-select eg-metric-select" aria-label="Δ metric">' +
      allowedDeltaMetrics(eventGrain).map(function (o) {
        return '<option value="' + esc(o.id) + '"' +
          (o.id === cur ? " selected" : "") + ">" + esc(o.label) + "</option>";
      }).join("") +
      "</select></div>";
  }

  function sortDirButtonHtml(host) {
    var asc = Number(host.state.dynSortDir) === 1;
    var label = asc ? "Sort ascending" : "Sort descending";
    return '<button type="button" class="dyn-sort-dir" data-dyn-sort-dir="1" ' +
      'aria-label="' + esc(label) + '" data-dyn-tip="' + esc(label) + '">' +
      (asc ? "↑" : "↓") + "</button>";
  }

  function tableGuideBtnHtml() {
    return '<button type="button" class="wsdc-info-btn dyn-table-info" id="dynTableInfoBtn"' +
      ' aria-label="How to use this table" aria-expanded="false"' +
      ' aria-controls="dynTableTip">i</button>';
  }

  function tableGuideTipHtml() {
    return '<div class="dyn-table-tip" id="dynTableTip" role="tooltip" hidden>' +
      '<p class="dyn-table-tip__lead">Each row is one place (or one event) over the From → To years.</p>' +
      "<ul>" +
      "<li><strong>Δ / What drove it</strong> — change from the first to the last year in From → To. If To is still open, that end year is year-to-date (incomplete). Period compare for an open To unlocks from September; before that use KPI charts and event / edition drill-downs.</li>" +
      "<li><strong>Click a name</strong> to show it in the charts. <strong>+</strong> compares, <strong>✓</strong> clears.</li>" +
      "<li><strong>First year</strong> — first edition year of this series in full WSDC history, including years before the dashboard window. <strong>Editions</strong> counts editions with results in From → To.</li>" +
      "<li><strong>→</strong> goes one level down: country → city → event. Event and edition pages include the open year as soon as editions are published.</li>" +
      "</ul></div>";
  }

  function tableHtml(host, bd, grain) {
    var EG = root.EGDynamics;
    var focus = focusKeyOf(host);
    var cmp = compareKeysOf(host);
    var keys = selectedKeys(host);
    var singleSelect = host.state.dynTopMode === "drivers";
    var eventGrain = grain === "event";
    var compareReady = periodCompareReady(host);
    clampDynSort(host, eventGrain);
    var sortKey = host.state.dynSort || "change";
    var sortDir = host.state.dynSortDir == null ? -1 : Number(host.state.dynSortDir);

    var rows = (bd.rows || []).slice().sort(function (a, b) {
      // Before period-compare unlock, Δ is hidden — rank by entries instead.
      if (!compareReady) {
        var ae = (a.averages && a.averages.entries) || 0;
        var be = (b.averages && b.averages.entries) || 0;
        return be - ae || String(a.label).localeCompare(String(b.label));
      }
      var av = deltaMetricValue(rowDeltaBundle(a), sortKey);
      var bv = deltaMetricValue(rowDeltaBundle(b), sortKey);
      var aNull = av == null || !isFinite(av);
      var bNull = bv == null || !isFinite(bv);
      if (aNull !== bNull) return aNull ? 1 : -1;
      if (aNull && bNull) {
        return String(a.label).localeCompare(String(b.label));
      }
      return sortDir * (av - bv) || String(a.label).localeCompare(String(b.label));
    });

    // Grain switch + interactive Δ column (metric select + dir); spark stays its own switch.
    var head =
      "<thead><tr>" +
      '<th class="dyn-col-btn dyn-th-table-info">' + tableGuideBtnHtml() + "</th>" +
      '<th class="dyn-th-switch dyn-th-grain">' + grainSelectInline(host) + "</th>" +
      '<th class="num dyn-th-abs">Entries / yr</th>' +
      (eventGrain
        ? ('<th class="num dyn-th-abs">Editions</th><th class="num dyn-th-abs">First year</th>')
        : ('<th class="num dyn-th-abs">Events / yr</th>' +
          '<th class="num dyn-th-abs">Entries / event</th>')) +
      '<th class="dyn-th-switch dyn-th-delta" data-dyn-tip="' +
      esc(!compareReady
        ? periodCompareLockedMsg()
        : (root.EGDynamics.isPartialYear(host.state.dynTo, host.dataThrough())
          ? "Change from the first to the last year. To is year-to-date (incomplete)."
          : "Change from the first to the last year in the period")) + '">' +
      '<div class="dyn-delta-cluster">' +
      (compareReady
        ? (deltaMetricSelectHtml(host, eventGrain) + sortDirButtonHtml(host))
        : '<span class="dyn-th-static">Δ</span>') +
      "</div></th>" +
      '<th class="dyn-th-drivers">' +
      '<span class="dyn-th-drivers__inner">' +
      '<span class="dyn-th-drivers__lbl">What drove it</span>' +
      driversColInfoBtnHtml() +
      "</span></th>" +
      '<th class="dyn-th-switch dyn-th-metric">' + sparkSelectHtml(host) + "</th>" +
      '<th class="dyn-col-btn"></th></tr></thead>';

    var sparkMetric = sparkMetricOf(host);
    var totalAv = EG.periodAverages(bd.total || []);
    var tableGeo = geoFilterFromHost(host);
    var tableThrough = host.dataThrough();
    var totalDrivers = EG.driverBreakdown(
      host.editions(), tableGeo,
      { from: host.state.dynFrom, to: host.state.dynTo }, tableThrough
    );
    var totalChange = EG.periodChange(bd.total || []);
    function seriesSparkPts(series) {
      // Keep missing years as null slots so the spark path breaks (no false bridges).
      return (series || []).map(function (p) {
        if (!p) return { year: null, v: null, missing: true };
        if (p.missing) return { year: p.year, v: null, missing: true };
        var v = p[sparkMetric];
        if (v == null || !isFinite(v)) {
          return { year: p.year, v: null, missing: true };
        }
        return { year: p.year, v: v };
      });
    }
    var totalSpark = seriesSparkPts(bd.total || []);
    // Left track: shared max(loss / start) across visible grain rows.
    var driverPeriodList = [totalDrivers.period];
    rows.forEach(function (r) {
      driverPeriodList.push(r.drivers && r.drivers.period);
    });
    var driverMaxLossRate = driverBarMaxLossRate(driverPeriodList);

    function rowHtml(r, isTotal) {
      var key = isTotal ? null : String(r.key);
      var isFocus = !isTotal && focus === key;
      var ci = !isTotal ? keys.indexOf(key) : -1;
      var color = ci >= 0 ? EG.colorForIndex(ci) : null;
      var a = isTotal ? totalAv : (r.averages || {});
      var ch = isTotal ? totalChange : (r.change || {});
      var series = isTotal ? (bd.total || []) : (r.series || []);
      var bundle = rowDeltaBundle({ change: ch, series: series });
      var deltaVal = deltaMetricValue(bundle, sortKey);
      var period = isTotal
        ? totalDrivers.period
        : (r.drivers && r.drivers.period);
      var parts = period && period.parts;
      var sparkPts = isTotal ? totalSpark : seriesSparkPts(series);
      var nameStyle = color ? (' style="color:' + esc(color) + ';font-weight:600"') : (isFocus ? ' style="font-weight:600;text-decoration:underline"' : "");
      var name = isTotal
        ? "<strong>Total</strong>"
        : ('<button type="button" class="dyn-row-name" data-dyn-focus="' + esc(key) + '"' +
          nameStyle + ">" + esc(r.label) + "</button>");
      var cmpOn = singleSelect ? isFocus : (cmp.indexOf(key) >= 0 || isFocus);
      var cmpTitle = singleSelect
        ? (isFocus ? "Clear selection" : "Select")
        : (isFocus ? "Clear focus" : (cmp.indexOf(key) >= 0 ? "Remove compare" : "Compare"));
      var cmpBtn = isTotal ? "" :
        ('<button type="button" class="dyn-icon-btn' +
          (cmpOn ? " is-on" : "") +
          '" data-dyn-cmp="' + esc(key) + '" data-dyn-tip="' + esc(cmpTitle) +
          '" aria-label="' + esc(cmpTitle + " " + (r.label || "")) + '">' +
          (cmpOn ? "✓" : (singleSelect ? "○" : "+")) + "</button>");
      var drillBtn = isTotal ? "" :
        ('<button type="button" class="dyn-icon-btn" data-dyn-drill="' + esc(key) +
          '" data-dyn-tip="Drill down" aria-label="Drill down ' + esc(r.label) + '">→</button>');
      var mid = eventGrain
        ? ('<td class="num">' + esc(fmtN(r.nEditions)) + "</td>" +
          '<td class="num">' + esc(r.firstYear != null ? String(r.firstYear) : "—") + "</td>")
        : ('<td class="num">' + esc(fmtN(a.events)) + "</td>" +
          '<td class="num">' + esc(fmt1(a.entriesPerEvent)) + "</td>");
      if (isTotal && eventGrain) {
        mid = '<td class="num">—</td><td class="num">—</td>';
      }
      var tipHtml = deltaMetricTipHtml(sortKey, bundle, period);
      return '<tr class="' +
        (isTotal ? "is-total" : "") +
        (isFocus ? " is-focus" : "") +
        (ci >= 0 ? " is-compare" : "") + '"' +
        (key ? ' data-dyn-row="' + esc(key) + '"' : ' data-dyn-total-row="1"') + ">" +
        '<td class="dyn-col-btn">' + cmpBtn + "</td>" +
        "<td>" + name + "</td>" +
        '<td class="num">' + esc(fmtN(a.entries)) + "</td>" +
        mid +
        '<td class="dyn-td-delta num"' +
        (compareReady
          ? (' data-tip-enc="' + encodeURIComponent(tipHtml) + '">' +
            esc(formatDeltaMetric(sortKey, deltaVal)))
          : (' data-tip-enc="' + encodeURIComponent(
              '<div class="dyn-float-tip__plain">' + esc(periodCompareLockedMsg()) + "</div>"
            ) + '"><span class="dyn-muted">—</span>')) +
        "</td>" +
        '<td class="dyn-td-drivers">' +
        (compareReady
          ? driverBarHtml(parts, period, driverMaxLossRate)
          : '<span class="dyn-muted">—</span>') +
        "</td>" +
        '<td class="dyn-td-spark">' + sparkSvgHtml(sparkPts, sparkMetricOf(host)) + "</td>" +
        '<td class="dyn-col-btn">' + drillBtn + "</td></tr>";
    }

    var body = rowHtml({ averages: totalAv, change: totalChange, series: bd.total || [] }, true) +
      rows.map(function (r) { return rowHtml(r, false); }).join("");

    var hint = singleSelect
      ? "Pick one row with ○ to see it in the chart. ✓ clears it, → goes one level down."
      : ("Click a name to show it in the charts. + compares up to " + COMPARE_MAX +
        " places, → goes one level down.");
    var cols =
      "<colgroup>" +
      '<col class="dyn-col-btn"/>' +
      '<col class="dyn-col-name"/>' +
      '<col class="dyn-col-num"/>' +
      '<col class="dyn-col-num"/>' +
      '<col class="dyn-col-num"/>' +
      '<col class="dyn-col-delta"/>' +
      '<col class="dyn-col-drivers"/>' +
      '<col class="dyn-col-spark"/>' +
      '<col class="dyn-col-btn"/>' +
      "</colgroup>";
    return '<div class="dyn-table-pane">' +
      tableGuideTipHtml() +
      driversColTipHtml() +
      '<div class="dyn-table-scroll"><table class="dyn-table">' + cols + head +
      "<tbody>" + body + "</tbody></table></div>" +
      '<p class="dyn-muted dyn-compare-hint">' + esc(hint) + "</p>" +
      "</div>";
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
        esc(GRAIN_SELECT_LABELS[allowed[0] || "event"] || "Event") + "</div>";
    }
    return '<div class="region-list-head__grain">' +
      '<select id="dynGrain" class="wsdc-select eg-grain-select" aria-label="List grain">' +
      allowed.map(function (g) {
        return '<option value="' + g + '"' +
          (g === grain ? " selected" : "") + ">" +
          esc(GRAIN_SELECT_LABELS[g] || g) + "</option>";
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
    promoteLoneCompare(host);

    var years = EG.yearsInRange(s.dynFrom, s.dynTo);
    var seriesList = buildSeriesList(bd, host);
    var scopeName = scopeLabel(host, bd);
    var compare = compareMode(host);
    var focus = focusKeyOf(host);
    var focusRow = focus ? findRow(bd, focus) : null;
    var focusSeries = focusRow ? focusRow.series : bd.total;
    var eventGrain = grain === "event";
    // Selected event row(s): Events ≈ 1 and Entries/event ≡ Entries — keep Entries only.
    var eventSelected = eventGrain && selectedKeys(host).length > 0;
    var topMode = host.state.dynTopMode === "drivers" ? "drivers" : "kpi";
    var topHtml;
    var singleYear = Number(s.dynFrom) === Number(s.dynTo);
    var compareReady = periodCompareReady(host);
    if (topMode === "drivers" && !compareReady) {
      topHtml = '<p class="dyn-muted dyn-drivers-hidden">' +
        esc(periodCompareLockedMsg()) + "</p>";
    } else if (topMode === "drivers" && singleYear) {
      topHtml = '<p class="dyn-muted dyn-drivers-hidden">From and To are the same year. ' +
        "Pick at least two years to see what changed.</p>";
    } else if (topMode === "drivers") {
      if (compare) {
        topHtml = '<p class="dyn-muted dyn-drivers-hidden">What changed shows one place at a time. Clear the comparison to continue.</p>';
      } else {
        var driverGeo = focusRow
          ? geoForBreakdownRow(grain, focusRow, geo)
          : geo;
        var d = EG.driverBreakdown(host.editions(), driverGeo, range, through);
        topHtml = driversBlockHtml(host, d, scopeName, focusSeries);
      }
    } else if (eventSelected) {
      topHtml = '<div class="dyn-charts is-geo is-one">' +
        metricCard(host, bd, years, metricMeta("entries"), seriesList, scopeName, compare) +
        "</div>";
    } else {
      // Always show the Events line chart (dots per year), including sparse
      // 0–2 events/year scopes — no text-list fallback.
      topHtml = '<div class="dyn-charts is-geo">' +
        metricCard(host, bd, years, metricMeta("entries"), seriesList, scopeName, compare) +
        metricCard(host, bd, years, metricMeta("events"), seriesList, scopeName, compare) +
        metricCard(host, bd, years, metricMeta("entriesPerEvent"), seriesList, scopeName, compare) +
        "</div>";
    }

    return chipsHtml(host, bd) +
      '<div class="dyn-top' + (topMode === "drivers" ? " is-drivers" : "") + '">' +
      topHtml + "</div>" +
      tableHtml(host, bd, grain);
  }

  function eventKpiCard(host, series, scopeName, flagMap) {
    var EG = root.EGDynamics;
    var eds = series.editions || [];
    // Unique axis keys (month label when two editions share a year).
    var labels = editionChartAxisKeys(EG, eds);
    var modelPts = eds.map(function (e, i) {
      var key = EG.editionKey(e.year, e.month);
      return {
        year: labels[i],
        entries: e.entries,
        partial: false,
        meta: {
          editionKey: key,
          flags: (flagMap && flagMap[key]) || [],
          edition: e
        }
      };
    });
    var model = EG.lineChartModel([{
      key: "__event__",
      label: "Entries",
      color: EG.TOTAL_COLOR,
      points: modelPts,
      avg: series.average
    }], {
      metric: "entries",
      years: labels,
      width: 300,
      height: 150,
      padL: 28,
      padR: 28,
      padT: 14,
      padB: 22
    });
    var latestVal = null;
    var latestLabel = "";
    if (eds.length) {
      var end = eds[eds.length - 1];
      latestVal = end.entries;
      latestLabel = String(end.year);
    }
    var avgs = { entries: series.average };
    var tipYears = chartTipYears(model, labels, "n");
    return '<div class="dyn-metric-card" data-metric="entries">' +
      '<div class="dyn-metric-card__period">' +
      esc(scopeName + " · " + (latestLabel || periodLabel(host))) + "</div>" +
      '<div class="dyn-metric-card__name">Entries</div>' +
      '<div class="dyn-metric-card__val">' +
      esc(fmtN(latestVal)) +
      "</div>" +
      '<div class="dyn-chart">' +
      enrichChartSvg(model, "entries", avgs, null, false) +
      '<script type="application/json" class="dyn-chart-tipdata">' +
      JSON.stringify(tipYears).replace(/</g, "\\u003c") +
      "</script></div></div>";
  }

  function flagsCellHtml(flags) {
    if (!flags || !flags.length) {
      return '<span class="dyn-muted">—</span>';
    }
    // One round indicator per cause kind; detail lives in the float tip.
    var seen = {};
    var dots = [];
    flags.forEach(function (f) {
      var m = causeMark(f);
      if (!m || seen[m.label]) return;
      seen[m.label] = true;
      var tip = String(f.label || m.label) +
        (f.detail ? " · " + f.detail : "");
      dots.push(
        '<span class="dyn-note-dot" tabindex="0" style="background:' +
        esc(m.color) + '" data-dyn-tip="' + esc(tip) +
        '" aria-label="' + esc(tip) + '"></span>'
      );
    });
    if (!dots.length) return '<span class="dyn-muted">—</span>';
    return '<div class="dyn-note-dots">' + dots.join("") + "</div>";
  }

  /**
   * Parse "Name (+N) [divTotal] #dancerId 🟡" → { name, award, dancerId }.
   * Buckets by dancerId when present (same display name, different WSDC #).
   */
  function parseAwardedPerson(raw) {
    var s = String(raw || "")
      .replace(/\uD83D\uDFE1/g, "")
      .replace(/\uD83D\uDFE2/g, "")
      .trim();
    var dancerId = null;
    var idM = s.match(/#(\d+)\s*$/);
    if (idM) {
      dancerId = idM[1];
      s = s.slice(0, idM.index).trim();
    }
    var m = s.match(/^(.+?)\s*\(\+(\d+(?:\.\d+)?)\)/);
    if (!m) return null;
    return {
      name: m[1].trim(),
      award: Number(m[2]),
      dancerId: dancerId
    };
  }

  function highlightPersonKey(parsed) {
    if (parsed && parsed.dancerId) return "#" + String(parsed.dancerId);
    return String((parsed && parsed.name) || "");
  }

  function ensureHighlightBucket(map, key, name, dancerId) {
    var k = String(key || "");
    if (!Object.prototype.hasOwnProperty.call(map, k)) {
      map[k] = {
        value: 0,
        rows: [],
        name: name || k,
        dancerId: dancerId || null
      };
    }
    return map[k];
  }

  function topNFromBuckets(map, n) {
    return Object.keys(map).map(function (key) {
      var b = map[key];
      return {
        key: key,
        name: b.name,
        dancerId: b.dancerId || null,
        value: b.value,
        items: b.rows || []
      };
    }).sort(function (a, b) {
      return b.value - a.value ||
        String(a.name).localeCompare(String(b.name)) ||
        String(a.dancerId || "").localeCompare(String(b.dancerId || ""));
    }).slice(0, n || 5);
  }

  function isSkillLevelDivision(name) {
    var k = normDivisionKey(name);
    return k === "newcomer" || k === "novice" || k === "intermediate" ||
      k === "advanced" || k === "allstar" || k === "champion";
  }

  function placeOrdinalLabel(place) {
    var p = String(place == null ? "" : place).toUpperCase();
    if (p === "F" || p === "FINAL") return "Final";
    var n = Number(place);
    if (!isFinite(n) || n <= 0) return String(place || "");
    var abs = Math.abs(Math.round(n)) % 100;
    var suf = "th";
    if (abs < 11 || abs > 13) {
      switch (abs % 10) {
        case 1: suf = "st"; break;
        case 2: suf = "nd"; break;
        case 3: suf = "rd"; break;
      }
    }
    return Math.round(n) + suf + " place";
  }

  function roleLabel(role) {
    var r = String(role || "").toLowerCase();
    if (r === "leader") return "Leader";
    if (r === "follower") return "Follower";
    return String(role || "");
  }

  function highlightLineMeta(it) {
    var parts = [
      String(it.edition || ""),
      String(it.division || ""),
      roleLabel(it.role),
      placeOrdinalLabel(it.place)
    ].filter(Boolean);
    return parts.join(" · ");
  }

  /**
   * Aggregate dancer highlights across period editions (skill-level only).
   * Includes ranked 1–5 and Finalist pools. Keeps rows for hover tips.
   */
  function aggregateEventHighlights(eventEditions, pointsData) {
    var byPoints = Object.create(null);
    var byFinals = Object.create(null);
    var byPodium = Object.create(null);
    var byWins = Object.create(null);
    var covered = 0;

    function addResult(parsed, award, row, opts) {
      opts = opts || {};
      if (!parsed || !parsed.name) return;
      var key = highlightPersonKey(parsed);
      if (!key) return;
      var name = parsed.name;
      var dancerId = parsed.dancerId || null;
      var pb = ensureHighlightBucket(byPoints, key, name, dancerId);
      pb.value += award;
      pb.rows.push(row);
      var fb = ensureHighlightBucket(byFinals, key, name, dancerId);
      fb.value += 1;
      fb.rows.push(row);
      if (opts.podium) {
        var pod = ensureHighlightBucket(byPodium, key, name, dancerId);
        pod.value += 1;
        pod.rows.push(row);
      }
      if (opts.win) {
        var wb = ensureHighlightBucket(byWins, key, name, dancerId);
        wb.value += 1;
        wb.rows.push(row);
      }
    }

    var EG = root.EGDynamics;
    (eventEditions || []).forEach(function (e) {
      var block = findEditionPoints(e, pointsData);
      if (!block) return;
      var skillDivs = (block.divisions || []).filter(function (div) {
        return isSkillLevelDivision(div && div.division);
      });
      if (!skillDivs.length) return;
      covered += 1;
      // Same calendar year can have 2 editions — disambiguate like the edition select.
      var edLabel = editionLabelForSelect(EG, e, eventEditions);
      skillDivs.forEach(function (div) {
        var divName = div.division || "";
        (div.places || []).forEach(function (pl) {
          var place = String(pl.place == null ? "" : pl.place);
          var pUp = place.toUpperCase();
          var isFinalPool = !!(pl.leaders || pl.followers ||
            pUp === "F" || pUp === "FINAL");
          if (isFinalPool) {
            [
              ["leader", pl.leaders || []],
              ["follower", pl.followers || []]
            ].forEach(function (pair) {
              var role = pair[0];
              (pair[1] || []).forEach(function (raw) {
                var parsed = parseAwardedPerson(raw);
                if (!parsed || !parsed.name) return;
                var award = isFinite(parsed.award) ? parsed.award : 0;
                addResult(parsed, award, {
                  year: Number(e.year) || 0,
                  month: Number(e.month) || 0,
                  edition: edLabel,
                  division: divName,
                  place: "F",
                  award: award,
                  role: role,
                  dancerId: parsed.dancerId || null
                }, { podium: false, win: false });
              });
            });
            return;
          }
          var placeN = Number(place);
          ["leader", "follower"].forEach(function (role) {
            var parsed = parseAwardedPerson(pl[role]);
            if (!parsed || !parsed.name) return;
            var award = isFinite(parsed.award) ? parsed.award : 0;
            addResult(parsed, award, {
              year: Number(e.year) || 0,
              month: Number(e.month) || 0,
              edition: edLabel,
              division: divName,
              place: place,
              award: award,
              role: role,
              dancerId: parsed.dancerId || null
            }, {
              podium: isFinite(placeN) && placeN >= 1 && placeN <= 3,
              win: place === "1"
            });
          });
        });
      });
    });
    return {
      covered: covered,
      topPoints: topNFromBuckets(byPoints, 5),
      topFinals: topNFromBuckets(byFinals, 5),
      topPodium: topNFromBuckets(byPodium, 5),
      topWins: topNFromBuckets(byWins, 5)
    };
  }

  function sortHighlightItems(items) {
    return (items || []).slice().sort(function (a, b) {
      return a.year - b.year || a.month - b.month ||
        String(a.division).localeCompare(String(b.division)) ||
        String(a.role).localeCompare(String(b.role));
    });
  }

  function highlightPersonTitle(person) {
    var name = (person && person.name) || "";
    var id = person && person.dancerId;
    if (id) return name + " · #" + String(id);
    return name;
  }

  function highlightBreakdownTipHtml(kind, person) {
    if (!person) return "";
    var items = sortHighlightItems(person.items);
    var title = highlightPersonTitle(person);
    var summary = "";
    var lines = "";
    if (kind === "points") {
      summary = fmtN(person.value) + " points";
      lines = items.map(function (it) {
        return '<div class="dyn-float-tip__row dyn-float-tip__row--plain">' +
          "<span>" + esc(highlightLineMeta(it)) + "</span>" +
          "<strong>+" + esc(fmtN(it.award)) + "</strong></div>";
      }).join("");
    } else if (kind === "finals") {
      summary = fmtN(person.value) + " finals";
      lines = items.map(function (it) {
        return '<div class="dyn-float-tip__plain dyn-float-tip__plain--line">' +
          esc(highlightLineMeta(it)) + "</div>";
      }).join("");
    } else if (kind === "wins") {
      summary = fmtN(person.value) + " first places";
      lines = items.map(function (it) {
        return '<div class="dyn-float-tip__plain dyn-float-tip__plain--line">' +
          esc(highlightLineMeta(it)) + "</div>";
      }).join("");
    } else {
      summary = fmtN(person.value) + " podiums";
      lines = items.map(function (it) {
        return '<div class="dyn-float-tip__plain dyn-float-tip__plain--line">' +
          esc(highlightLineMeta(it)) + "</div>";
      }).join("");
    }
    return '<div class="dyn-float-tip__y">' + esc(title) + "</div>" +
      '<div class="dyn-float-tip__delta">' + esc(summary) + "</div>" +
      lines;
  }

  function eventHighlightListHtml(items, kind) {
    if (!items || !items.length) {
      return '<p class="dyn-muted dyn-event-facts__empty">No data yet.</p>';
    }
    var max = 0;
    items.forEach(function (it) {
      var v = Number(it.value) || 0;
      if (v > max) max = v;
    });
    if (max <= 0) max = 1;
    return '<ol class="dyn-hl-bars">' +
      items.map(function (it, i) {
        var tipHtml = highlightBreakdownTipHtml(kind, it);
        var pct = Math.max(8, Math.round(((Number(it.value) || 0) / max) * 100));
        return '<li class="dyn-hl-bar"' +
          (tipHtml
            ? ' data-tip-enc="' + encodeURIComponent(tipHtml) + '"'
            : "") + ">" +
          '<span class="dyn-hl-bar__rank">' + (i + 1) + "</span>" +
          '<div class="dyn-hl-bar__body">' +
          '<span class="dyn-hl-bar__bg" style="width:' + pct + '%" aria-hidden="true"></span>' +
          '<span class="dyn-hl-bar__name">' + esc(it.name) + "</span>" +
          '<span class="dyn-hl-bar__sep" aria-hidden="true"></span>' +
          '<span class="dyn-hl-bar__val">' + esc(fmtN(it.value)) + "</span>" +
          "</div></li>";
      }).join("") +
      "</ol>";
  }

  function eventHighlightsHtml(host, eventEditions) {
    if (!editionPointsCache) {
      return '<div class="dyn-event-facts" id="dynEventFacts" data-status="loading">' +
        '<div class="dyn-event-facts__head">' +
        '<div class="dyn-table-head__title">Highlights</div></div>' +
        '<p class="dyn-muted">Loading…</p></div>';
    }
    if (editionPointsCache._loadError) {
      return '<div class="dyn-event-facts" id="dynEventFacts" data-status="error">' +
        '<div class="dyn-event-facts__head">' +
        '<div class="dyn-table-head__title">Highlights</div></div>' +
        '<p class="dyn-muted">Could not load awarded points.</p></div>';
    }
    var agg = aggregateEventHighlights(eventEditions, editionPointsCache);
    var period = String(host.state.dynFrom) + "–" + String(host.state.dynTo);
    if (!agg.covered) {
      return '<div class="dyn-event-facts" id="dynEventFacts" data-status="empty">' +
        '<div class="dyn-event-facts__head">' +
        '<div class="dyn-table-head__title">Highlights</div>' +
        '<span class="dyn-muted">' + esc(period) + "</span></div>" +
        '<p class="dyn-muted">No awarded-points records for this period.</p></div>';
    }
    return '<div class="dyn-event-facts" id="dynEventFacts" data-status="ready">' +
      '<div class="dyn-event-facts__head">' +
      '<div class="dyn-table-head__title">Highlights</div>' +
      '<span class="dyn-muted">' + esc(period) + " · skill divisions</span></div>" +
      '<div class="dyn-event-facts__grid">' +
      '<div class="dyn-event-facts__block">' +
      '<div class="dyn-event-facts__lbl">Most finals</div>' +
      eventHighlightListHtml(agg.topFinals, "finals") +
      "</div>" +
      '<div class="dyn-event-facts__block">' +
      '<div class="dyn-event-facts__lbl">Most points</div>' +
      eventHighlightListHtml(agg.topPoints, "points") +
      "</div>" +
      '<div class="dyn-event-facts__block">' +
      '<div class="dyn-event-facts__lbl">Most 1st places</div>' +
      eventHighlightListHtml(agg.topWins, "wins") +
      "</div>" +
      '<div class="dyn-event-facts__block">' +
      '<div class="dyn-event-facts__lbl">Most podiums</div>' +
      eventHighlightListHtml(agg.topPodium, "podium") +
      "</div>" +
      "</div></div>";
  }

  function noteLegendItemHtml(id) {
    var m = CAUSE_MARK[id];
    if (!m) return "";
    return "<li>" +
      '<span class="dyn-note-dot dyn-note-dot--legend" style="background:' +
      esc(m.color) + '" aria-hidden="true"></span>' +
      "<strong>" + esc(m.label) + "</strong> — " +
      (id === "venue_move" ? "venue or hotel changed vs prior edition." :
        id === "date_shift" ? "event dates shifted vs the usual slot." :
        id === "concurrent" ? "other events on the same weekend (this continent)." :
        id === "gap" ? "longer gap since the previous edition." :
        "entries dropped sharply in one or more divisions.") +
      "</li>";
  }

  function editionsTableInfoHtml() {
    return '<button type="button" class="wsdc-info-btn dyn-editions__info" id="dynEditionsInfoBtn"' +
      ' aria-label="How to read editions" aria-expanded="false"' +
      ' aria-controls="dynEditionsTip">i</button>' +
      '<div class="dyn-editions__tip" id="dynEditionsTip" role="tooltip" hidden>' +
      "<ul>" +
      "<li><strong>Edition</strong> — #N across full WSDC history from 1991, then the year (month + year when the event ran twice that year). Click a row for the full edition card.</li>" +
      "<li><strong>Entries</strong> — competitors that weekend.</li>" +
      "<li><strong>Δ vs prior</strong> — change in entries vs the previous edition.</li>" +
      "<li><strong>Notes</strong> — colored dots for what stood out. Hover a dot for the detail:</li>" +
      "</ul>" +
      '<ul class="dyn-editions__tip-legend">' +
      noteLegendItemHtml("venue_move") +
      noteLegendItemHtml("date_shift") +
      noteLegendItemHtml("concurrent") +
      noteLegendItemHtml("gap") +
      noteLegendItemHtml("div_drop") +
      "</ul></div>";
  }

  function divisionSeriesForRole(host, eventEditions, years, role) {
    var EG = root.EGDynamics;
    var tiers = host.tiersEditions();
    // Only divisions that ever had entries for this role (no flat-zero Champions etc.).
    // Zero count = nomination absent that edition — break the line / omit from tip.
    return EG.DYNAMICS_RULES.divisions.map(function (div, i) {
      var points = eventEditions.map(function (e, idx) {
        var row = EG.findTiersRow(tiers, e.event_id, e.year, e.month);
        var counts = (row && row.counts && row.counts[div]) || {};
        var raw = counts[role];
        var n = raw == null || raw === "" ? 0 : Number(raw);
        var present = isFinite(n) && n > 0;
        var tier = present && row && row.tiers && row.tiers[div]
          ? row.tiers[div][role]
          : null;
        return {
          year: years[idx],
          entries: present ? n : null,
          missing: !present,
          partial: false,
          meta: { div: div, tier: tier, role: role, edition: e }
        };
      });
      var ever = points.some(function (p) {
        return p.entries != null && isFinite(p.entries) && p.entries > 0;
      });
      if (!ever) return null;
      return {
        key: div,
        label: div,
        color: EG.colorForDivision(div, i),
        points: points,
        avg: null
      };
    }).filter(Boolean);
  }

  function seriesListYMax(seriesLists) {
    var max = 0;
    (seriesLists || []).forEach(function (list) {
      (list || []).forEach(function (s) {
        (s.points || []).forEach(function (p) {
          var v = p.entries;
          if (v != null && isFinite(v) && v > max) max = v;
        });
      });
    });
    if (max <= 0) max = 1;
    return max + max * 0.08;
  }

  function roleTotalAtEdition(host, edition, role) {
    if (!edition) return null;
    var EG = root.EGDynamics;
    var row = EG.findTiersRow(
      host.tiersEditions(), edition.event_id, edition.year, edition.month
    );
    if (!row || !row.counts) return 0;
    var total = 0;
    EG.DYNAMICS_RULES.divisions.forEach(function (div) {
      var counts = row.counts[div] || {};
      total += Number(counts[role]) || 0;
    });
    return total;
  }

  function roleTierCard(host, eventEditions, role, yMax) {
    var EG = root.EGDynamics;
    var years = editionChartAxisKeys(EG, eventEditions);
    var seriesList = divisionSeriesForRole(host, eventEditions, years, role);
    var model = EG.lineChartModel(seriesList, {
      metric: "entries",
      years: years,
      width: 300,
      height: 150,
      padL: 28,
      padR: 10,
      padT: 14,
      padB: 22,
      yMax: yMax
    });
    var tipYears = chartTipYears(model, years, "n");
    var latest = eventEditions.length ? eventEditions[eventEditions.length - 1] : null;
    var latestVal = roleTotalAtEdition(host, latest, role);
    var latestLabel = latest ? String(latest.year) : "";
    return '<div class="dyn-metric-card" data-metric="role-' + esc(role) + '">' +
      '<div class="dyn-metric-card__period">' + esc(latestLabel) + "</div>" +
      '<div class="dyn-metric-card__name">' + esc(role) + "s</div>" +
      '<div class="dyn-metric-card__val">' +
      esc(fmtN(latestVal)) +
      "</div>" +
      '<div class="dyn-chart">' +
      renderLineSvg(model, null) +
      '<script type="application/json" class="dyn-chart-tipdata">' +
      JSON.stringify(tipYears).replace(/</g, "\\u003c") +
      "</script></div></div>";
  }

  /** Yearly entries series for one event (waterfall / periodChange). */
  function eventYearSeries(editions) {
    var byYear = {};
    (editions || []).forEach(function (e) {
      var y = Number(e.year);
      if (!isFinite(y)) return;
      if (!byYear[y]) {
        byYear[y] = {
          year: y,
          entries: 0,
          events: 1,
          partial: !!e.partial
        };
      }
      byYear[y].entries += Number(e.entries) || 0;
      if (e.partial) byYear[y].partial = true;
    });
    return Object.keys(byYear).map(Number).sort(function (a, b) {
      return a - b;
    }).map(function (y) {
      var row = byYear[y];
      row.entriesPerEvent = row.entries;
      return row;
    });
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

    var periodEds = series.editions || [];
    var nEditions = periodEds.length;
    var table =
      '<div class="dyn-table-wrap dyn-event-editions__wrap"><table class="dyn-table dyn-event-editions__table"><thead><tr>' +
      "<th>Edition</th><th class=\"num\">Entries</th>" +
      '<th class="num" data-dyn-tip="Entries vs previous edition">Δ vs prior</th>' +
      '<th class="dyn-event-editions__notes">Notes</th></tr></thead><tbody>' +
      // Newest → oldest in the table; charts keep chronological series.
      periodEds.slice().reverse().map(function (e) {
        var key = EG.editionKey(e.year, e.month);
        var dlt = e.deltaFromPrev;
        var dltCls = dlt == null ? ""
          : (dlt > 0 ? " is-up" : (dlt < 0 ? " is-down" : ""));
        return '<tr class="dyn-edition-row" data-dyn-edition="' + esc(key) + '">' +
          "<td>" + esc(editionLabelForSelect(EG, e, periodEds)) + "</td>" +
          '<td class="num">' + esc(fmtN(e.entries)) + "</td>" +
          '<td class="num' + dltCls + '">' +
          esc(dlt == null ? "—" : fmtSigned(dlt)) + "</td>" +
          '<td class="dyn-event-editions__notes">' +
          flagsCellHtml(flagMap[key]) + "</td></tr>";
      }).join("") +
      "</tbody></table></div>";

    // Event card always shows KPI charts (mode toggle is geo-only).
    var years = editionChartAxisKeys(root.EGDynamics, periodEds);
    var leaderSeries = divisionSeriesForRole(host, periodEds, years, "Leader");
    var followerSeries = divisionSeriesForRole(host, periodEds, years, "Follower");
    var sharedYMax = seriesListYMax([leaderSeries, followerSeries]);
    var topHtml = '<div class="dyn-charts is-geo">' +
      eventKpiCard(host, series, scopeName, flagMap) +
      roleTierCard(host, periodEds, "Leader", sharedYMax) +
      roleTierCard(host, periodEds, "Follower", sharedYMax) +
      "</div>";

    var editionsCountLbl = nEditions === 1
      ? "1 edition with results"
      : (fmtN(nEditions) + " editions with results");
    var editionsPane =
      '<div class="dyn-event-split__pane dyn-event-editions">' +
      '<div class="dyn-table-head dyn-event-editions__head">' +
      '<div class="dyn-table-head__title">' + esc(editionsCountLbl) + "</div>" +
      editionsTableInfoHtml() +
      "</div>" +
      table +
      "</div>";

    var factsPane =
      '<div class="dyn-event-split__pane">' +
      eventHighlightsHtml(host, series.editions) +
      "</div>";

    return topHtml +
      '<div class="dyn-event-split">' + editionsPane + factsPane + "</div>";
  }

  function fmtDeltaInt(n) {
    if (n == null || !isFinite(n)) return "—";
    return (n > 0 ? "+" : "") + Math.round(n);
  }

  function editionFlagTipText(f) {
    if (!f) return "";
    return String(f.label || "") + (f.detail ? " · " + f.detail : "");
  }

  /** Multi-line tip: title, then each "; "-separated detail on its own row. */
  function editionFlagTipHtml(f) {
    if (!f) return "";
    var title = String(f.label || f.id || "");
    var detail = String(f.detail || "").trim();
    var html = '<div class="dyn-float-tip__y">' + esc(title) + "</div>";
    if (!detail) return html;
    detail.split(/\s*;\s*/).filter(Boolean).forEach(function (line) {
      html += '<div class="dyn-float-tip__plain dyn-float-tip__plain--line">' +
        esc(line) + "</div>";
    });
    return html;
  }

  function editionFlagPillHtml(f) {
    var tipHtml = editionFlagTipHtml(f);
    return '<span class="dyn-flag dyn-flag--inline" tabindex="0" data-tip-enc="' +
      encodeURIComponent(tipHtml) + '">' + esc(f.label || f.id) + "</span>";
  }

  function editionPanelTitleHtml(titleHtml, flags) {
    var pills = (flags && flags.length)
      ? '<div class="dyn-flags dyn-flags--inline">' +
        flags.map(editionFlagPillHtml).join("") + "</div>"
      : "";
    return '<div class="dyn-edition__title-row">' +
      '<div class="dyn-edition__role-title">' + titleHtml + "</div>" +
      pills + "</div>";
  }

  /**
   * Divisions that tripped the drop threshold for a role
   * (null role = Leader + Follower combined, same as editionFlags).
   */
  function roleDroppedDivisions(EG, tRow, tPrev, role) {
    var out = [];
    if (!tRow || !tPrev) return out;
    var rules = EG.DYNAMICS_RULES;
    var cur = EG.divisionCounts(tRow, role || null);
    var prev = EG.divisionCounts(tPrev, role || null);
    rules.divisions.forEach(function (div) {
      var c = cur[div] || 0;
      var p = prev[div] || 0;
      if (p < rules.divisionMinCount) return;
      if (c <= p * (1 - rules.divisionDropPct)) out.push(div);
    });
    return out;
  }

  /** Per-role division drops (same thresholds as editionFlags). */
  function roleDivisionDropFlag(EG, tRow, tPrev, role) {
    var dropped = roleDroppedDivisions(EG, tRow, tPrev, role);
    if (!dropped.length) return null;
    var rules = EG.DYNAMICS_RULES;
    var cur = EG.divisionCounts(tRow, role || null);
    var prev = EG.divisionCounts(tPrev, role || null);
    var parts = dropped.map(function (div) {
      var c = cur[div] || 0;
      var p = prev[div] || 0;
      var pct = p ? Math.round((1 - c / p) * 100) : 0;
      return div + " " + c + " vs " + p + " (−" + pct + "%)";
    });
    return {
      id: "div_drop",
      label: "Division drop",
      detail: parts.join("; ")
    };
  }

  function isMarkedDivision(markSet, div) {
    return !!(markSet && markSet[normDivisionKey(div)]);
  }

  function divNameSet(list) {
    var set = Object.create(null);
    (list || []).forEach(function (div) {
      set[normDivisionKey(div)] = true;
    });
    return set;
  }

  /** Divisions where |L share − F share| ≥ roleImbalancePct. */
  function roleImbalancedDivisions(EG, tRow) {
    var out = [];
    if (!tRow) return out;
    var rules = EG.DYNAMICS_RULES;
    rules.divisions.forEach(function (div) {
      var cell = (tRow.counts && tRow.counts[div]) || {};
      var L = Number(cell.Leader) || 0;
      var F = Number(cell.Follower) || 0;
      var tot = L + F;
      if (tot < rules.divisionMinCount) return;
      if (Math.abs(L / tot - F / tot) >= rules.roleImbalancePct) out.push(div);
    });
    return out;
  }

  function roleImbalanceFlag(EG, tRow) {
    var imbalanced = roleImbalancedDivisions(EG, tRow);
    if (!imbalanced.length) return null;
    var parts = imbalanced.map(function (div) {
      var cell = (tRow.counts && tRow.counts[div]) || {};
      var L = Number(cell.Leader) || 0;
      var F = Number(cell.Follower) || 0;
      return div + " L " + L + " / F " + F;
    });
    return {
      id: "role_imbalance",
      label: "Role imbalance",
      detail: parts.join("; ")
    };
  }

  function editionDivRowHtml(div, cellsHtml, selectedDiv, droppedSet, imbalanceSet) {
    var selectedKey = normDivisionKey(selectedDiv);
    var active = selectedKey && normDivisionKey(div) === selectedKey;
    var drop = isMarkedDivision(droppedSet, div);
    var imb = isMarkedDivision(imbalanceSet, div);
    return '<tr class="dyn-edition-div-row' +
      (active ? " is-active" : "") +
      (drop ? " is-drop" : "") +
      (imb ? " is-imbalance" : "") +
      '" data-dyn-ed-div="' + esc(div) +
      '" data-dyn-tip="Show points recipients">' +
      "<td><button type=\"button\" class=\"dyn-ed-div-btn\" data-dyn-ed-div=\"" +
      esc(div) + '">' + esc(div) + "</button></td>" +
      cellsHtml +
      "</tr>";
  }

  /** Combined L+F entries / Δ — left of the role tables. */
  function editionTotalTable(EG, tRow, tPrev, hasPrev, selectedDiv, titleFlags, droppedSet, imbalanceSet) {
    var totalEntries = 0;
    var totalDelta = 0;
    var hasDelta = false;
    var body = EG.DYNAMICS_RULES.divisions.map(function (div) {
      var cur = (tRow && tRow.counts && tRow.counts[div]) || {};
      var prv = (tPrev && tPrev.counts && tPrev.counts[div]) || {};
      var c = (Number(cur.Leader) || 0) + (Number(cur.Follower) || 0);
      var p = (Number(prv.Leader) || 0) + (Number(prv.Follower) || 0);
      if (c <= 0 && p <= 0) return "";
      var dlt = hasPrev ? c - p : null;
      totalEntries += c;
      if (dlt != null) {
        totalDelta += dlt;
        hasDelta = true;
      }
      return editionDivRowHtml(
        div,
        '<td class="num">' + esc(fmtN(c)) + "</td>" +
          '<td class="num">' + esc(fmtDeltaInt(dlt)) + "</td>",
        selectedDiv,
        droppedSet,
        imbalanceSet
      );
    }).join("");
    return '<div class="dyn-edition__role dyn-edition__role--total">' +
      editionPanelTitleHtml("Total", titleFlags) +
      '<table class="dyn-table dyn-edition__table"><thead><tr>' +
      "<th>Division</th><th class=\"num\">Entries</th>" +
      '<th class="num" data-dyn-tip="Entries vs previous edition">Δ vs prior</th>' +
      "</tr></thead><tbody>" +
      body +
      "</tbody><tfoot><tr>" +
      "<td>Total</td>" +
      '<td class="num">' + esc(fmtN(totalEntries)) + "</td>" +
      '<td class="num">' + esc(hasDelta ? fmtDeltaInt(totalDelta) : "—") + "</td>" +
      "</tr></tfoot></table></div>";
  }

  function editionRoleTable(EG, role, tRow, tPrev, hasPrev, selectedDiv, titleFlags, droppedSet) {
    var totalEntries = 0;
    var totalDelta = 0;
    var hasDelta = false;
    var body = EG.DYNAMICS_RULES.divisions.map(function (div) {
      var cur = (tRow && tRow.counts && tRow.counts[div]) || {};
      var prv = (tPrev && tPrev.counts && tPrev.counts[div]) || {};
      var tiersCur = (tRow && tRow.tiers && tRow.tiers[div]) || {};
      var c = Number(cur[role]) || 0;
      var p = Number(prv[role]) || 0;
      // Skip divisions that never appear for this edition pair.
      if (c <= 0 && p <= 0) return "";
      var dlt = hasPrev ? c - p : null;
      totalEntries += c;
      if (dlt != null) {
        totalDelta += dlt;
        hasDelta = true;
      }
      return editionDivRowHtml(
        div,
        '<td class="num">' + esc(fmtN(c)) + "</td>" +
          '<td class="num">' + esc(fmtDeltaInt(dlt)) + "</td>" +
          '<td class="num">' +
          esc(String(tiersCur[role] != null ? tiersCur[role] : "—")) +
          "</td>",
        selectedDiv,
        droppedSet,
        null
      );
    }).join("");
    return '<div class="dyn-edition__role">' +
      editionPanelTitleHtml(esc(role) + "s", titleFlags) +
      '<table class="dyn-table dyn-edition__table"><thead><tr>' +
      "<th>Division</th><th class=\"num\">Entries</th>" +
      '<th class="num" data-dyn-tip="Entries vs previous edition">Δ vs prior</th>' +
      "<th class=\"num\">Tier</th></tr></thead><tbody>" +
      body +
      "</tbody><tfoot><tr>" +
      "<td>Total</td>" +
      '<td class="num">' + esc(fmtN(totalEntries)) + "</td>" +
      '<td class="num">' + esc(hasDelta ? fmtDeltaInt(totalDelta) : "—") + "</td>" +
      '<td class="num">—</td>' +
      "</tr></tfoot></table></div>";
  }

  // --- Edition points recipients (lazy edition_points.json from registry) ---
  var editionPointsCache = null;
  var editionPointsLoading = null;

  function editionPointsLoadFailed(data) {
    return !!(data && data._loadError);
  }

  function ensureEditionPoints() {
    if (editionPointsCache) return Promise.resolve(editionPointsCache);
    if (editionPointsLoading) return editionPointsLoading;
    editionPointsLoading = fetch("static/data/edition_points.json?v=20261222-sync")
      .then(function (r) {
        if (!r.ok) throw new Error("edition_points " + r.status);
        return r.json();
      })
      .then(function (data) {
        if (!data || typeof data !== "object" || !data.editions ||
            typeof data.editions !== "object") {
          editionPointsCache = { editions: {}, _loadError: true };
        } else {
          editionPointsCache = data;
        }
        editionPointsLoading = null;
        return editionPointsCache;
      })
      .catch(function () {
        // Settle the cache so a failed fetch is not retried as a loading loop,
        // and do not treat the failure as an empty registry.
        editionPointsCache = { editions: {}, _loadError: true };
        editionPointsLoading = null;
        return editionPointsCache;
      });
    return editionPointsLoading;
  }

  function normDivisionKey(name) {
    return String(name || "")
      .toLowerCase()
      .replace(/stars?\b/g, "star")
      .replace(/champions?\b/g, "champion")
      .replace(/novices?\b/g, "novice")
      .replace(/newcomers?\b/g, "newcomer")
      .replace(/masters?\b/g, "master")
      .replace(/[^a-z]/g, "");
  }

  function findEditionPoints(edition, data) {
    if (!edition || !data || !data.editions) return null;
    var eid = Number(edition.event_id);
    var y = Number(edition.year);
    var m = Number(edition.month);
    if (!isFinite(eid) || !isFinite(y) || !isFinite(m)) return null;
    return data.editions[String(eid) + "|" + String(y) + "|" + String(m)] || null;
  }

  function skillLevelDivisions(pointsEvent) {
    return ((pointsEvent && pointsEvent.divisions) || []).filter(function (d) {
      return isSkillLevelDivision(d && d.division);
    });
  }

  function resolvePointsDivision(pointsEvent, wanted) {
    var divs = skillLevelDivisions(pointsEvent);
    if (!divs.length) return null;
    if (!wanted) return divs[0];
    var key = normDivisionKey(wanted);
    for (var i = 0; i < divs.length; i++) {
      if (normDivisionKey(divs[i].division) === key) return divs[i];
    }
    // A requested division with no points must stay selected. Falling back
    // would show another division's recipients under the clicked row.
    return null;
  }

  /** Default or canonicalize the edition division before role tables paint. */
  function syncEditionPointsDivision(host, edition) {
    if (!editionPointsCache || editionPointsLoadFailed(editionPointsCache)) return;
    var pointsEvent = findEditionPoints(edition, editionPointsCache);
    var divs = skillLevelDivisions(pointsEvent);
    if (!divs.length) return;
    var selected = host.state.dynEditionDivision || null;
    if (!selected) {
      host.state.dynEditionDivision = divs[0].division;
      host._edDivUrlSync = true;
      return;
    }
    var matched = resolvePointsDivision(pointsEvent, selected);
    if (matched && matched.division && host.state.dynEditionDivision !== matched.division) {
      host.state.dynEditionDivision = matched.division;
      host._edDivUrlSync = true;
    }
  }

  /** Hide #dancer_id in the compact awarded-points UI (tip still has it). */
  function stripDancerIdFromLabel(raw) {
    return String(raw || "")
      .replace(/\s*#\d+/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function awardedPersonTipHtml(raw) {
    var parsed = parseAwardedPerson(raw);
    var withoutId = stripDancerIdFromLabel(raw);
    if (!withoutId) return "";
    // Tip: "Name (+N) [total]" then #id on the next line.
    var html = '<div class="dyn-float-tip__y">' + esc(withoutId) + "</div>";
    if (parsed && parsed.dancerId) {
      html += '<div class="dyn-float-tip__delta">#' +
        esc(String(parsed.dancerId)) + "</div>";
    }
    return html;
  }

  function awardFromLabel(raw) {
    var m = String(raw || "").match(/\(\+(\d+(?:\.\d+)?)\)/);
    return m ? m[1] : null;
  }

  /** Finalist column header already shows (+N); keep name + [total] in the list. */
  function stripAwardFromLabel(raw) {
    return String(raw || "")
      .replace(/\s*\(\+\d+(?:\.\d+)?\)/, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function pointsPersonCell(text, opts) {
    if (text == null || text === "") return '<span class="dyn-muted">—</span>';
    var raw = String(text);
    var display = stripDancerIdFromLabel(raw);
    // Tooltip keeps the raw "(+N)" from `raw`.
    if (opts && opts.hideAward) display = stripAwardFromLabel(display);
    var tip = awardedPersonTipHtml(raw);
    if (!display) return '<span class="dyn-muted">—</span>';
    if (!tip) return esc(display);
    return '<span class="dyn-ed-points__person" tabindex="0" data-tip-enc="' +
      encodeURIComponent(tip) + '">' + esc(display) + "</span>";
  }

  /** Append (+N) like Point Summary when the name string lacks it. */
  function withAwardPoints(name, pts) {
    if (name == null || name === "") return null;
    var s = String(name);
    if (pts == null || pts === "") return s;
    if (/\(\+\d+(?:\.\d+)?\)/.test(s)) return s;
    return s + " (+" + String(pts) + ")";
  }

  function shortPlaceLabel(pl) {
    var p = String((pl && pl.place) || "").toUpperCase();
    if (p === "F" || p === "FINAL") return "Final";
    if (/^\d+$/.test(p)) return p;
    var raw = String((pl && pl.place_label) || pl.place || "—");
    return raw.replace(/[🥇🥈🥉]/g, "").replace(/\s*place\s*/i, "").trim() || "—";
  }

  function splitPointsPlaces(divBlock) {
    var ranked = [];
    var finalists = null;
    ((divBlock && divBlock.places) || []).forEach(function (pl) {
      var p = String(pl.place || "").toUpperCase();
      if (pl.leaders || pl.followers || p === "F" || p === "FINAL") {
        finalists = pl;
        return;
      }
      ranked.push(pl);
    });
    return { ranked: ranked, finalists: finalists };
  }

  function pointsFinalistPoolListHtml(list, pts) {
    if (!list || !list.length) {
      return '<div class="dyn-ed-points__pool-list" data-count="0">' +
        '<span class="dyn-muted">—</span></div>';
    }
    var names = list.map(function (n) {
      var labeled = withAwardPoints(n, pts);
      var award = awardFromLabel(labeled);
      // Hide the repeated header award. Keep "(+N)" when this name differs.
      var hideAward = pts != null && pts !== "" && award != null &&
        String(award) === String(pts);
      return '<div class="dyn-ed-points__name">' +
        pointsPersonCell(labeled, { hideAward: hideAward }) + "</div>";
    }).join("");
    return '<div class="dyn-ed-points__pool-list" data-count="' +
      list.length + '">' + names + "</div>";
  }

  function pointsRankedRowsHtml(ranked) {
    if (!ranked.length) {
      return '<p class="dyn-muted dyn-ed-points__empty">No placed results.</p>';
    }
    var rows = ranked.map(function (pl) {
      return "<tr><td>" + esc(shortPlaceLabel(pl)) + "</td>" +
        "<td>" + pointsPersonCell(pl.leader) + "</td>" +
        "<td>" + pointsPersonCell(pl.follower) + "</td></tr>";
    }).join("");
    // Header band is shared with finalists — table is body-only.
    return '<table class="dyn-table dyn-ed-points__table">' +
      "<tbody>" + rows + "</tbody></table>";
  }

  function pointsSplitBodyHtml(divBlock) {
    var parts = splitPointsPlaces(divBlock);
    var finalists = parts.finalists;
    var ptsL = finalists && finalists.points_leader;
    var ptsF = finalists && finalists.points_follower;
    var leads = (finalists && finalists.leaders) || [];
    var follows = (finalists && finalists.followers) || [];
    var finalsHead;
    var finalsData;
    if (!finalists || (!leads.length && !follows.length)) {
      finalsHead =
        '<div class="dyn-ed-points__head-finals">' +
        '<span class="dyn-ed-points__head-cell">Finalist leaders</span>' +
        '<span class="dyn-ed-points__head-cell">Finalist followers</span></div>';
      finalsData = '<p class="dyn-muted dyn-ed-points__empty">No finalist list.</p>';
    } else {
      finalsHead =
        '<div class="dyn-ed-points__head-finals">' +
        '<span class="dyn-ed-points__head-cell">Finalist leaders' +
        (ptsL != null && ptsL !== "" ? " (+" + esc(String(ptsL)) + ")" : "") +
        "</span>" +
        '<span class="dyn-ed-points__head-cell">Finalist followers' +
        (ptsF != null && ptsF !== "" ? " (+" + esc(String(ptsF)) + ")" : "") +
        "</span></div>";
      finalsData =
        '<div class="dyn-ed-points__pools">' +
        '<div class="dyn-ed-points__pool">' +
        pointsFinalistPoolListHtml(leads, ptsL) + "</div>" +
        '<div class="dyn-ed-points__pool">' +
        pointsFinalistPoolListHtml(follows, ptsF) + "</div></div>";
    }
    // Shared head row → one rule under Place/Leader/Follower and Finalist labels;
    // data row starts both columns on the same baseline as place 1.
    return '<div class="dyn-edition__results-body">' +
      '<div class="dyn-ed-points__heads">' +
      '<div class="dyn-ed-points__head-places">' +
      '<span class="dyn-ed-points__head-cell dyn-ed-points__head-cell--place">Place</span>' +
      '<span class="dyn-ed-points__head-cell">Leader</span>' +
      '<span class="dyn-ed-points__head-cell">Follower</span></div>' +
      finalsHead +
      "</div>" +
      '<div class="dyn-ed-points__data">' +
      '<div class="dyn-ed-points__col dyn-ed-points__col--places">' +
      pointsRankedRowsHtml(parts.ranked) +
      "</div>" +
      '<div class="dyn-ed-points__col dyn-ed-points__col--finalists">' +
      finalsData +
      "</div></div></div>";
  }

  var DIVISION_MENU_RANK = {
    champion: 0,
    allstar: 1,
    advanced: 2,
    intermediate: 3,
    novice: 4,
    newcomer: 5,
    master: 6,
    sophisticated: 7
  };

  function divisionMenuRank(name) {
    var k = normDivisionKey(name);
    return DIVISION_MENU_RANK[k] != null ? DIVISION_MENU_RANK[k] : 50;
  }

  function editionDivisionSwitchHtml(pointsEvent, selected) {
    var divs = skillLevelDivisions(pointsEvent).slice().sort(function (a, b) {
      var ra = divisionMenuRank(a.division);
      var rb = divisionMenuRank(b.division);
      if (ra !== rb) return ra - rb;
      return String(a.division || "").localeCompare(String(b.division || ""));
    });
    var selectedKey = normDivisionKey(selected);
    var hasSelected = divs.some(function (d) {
      return normDivisionKey(d.division) === selectedKey;
    });
    var opts = "";
    // Keep a missing requested division visible. Otherwise the native select
    // falls back to the first points division and disagrees with the empty state.
    if (selected && !hasSelected) {
      opts += '<option value="' + esc(selected) + '" selected>' +
        esc(selected) + "</option>";
    }
    opts += divs.map(function (d) {
      var name = d.division || "";
      return '<option value="' + esc(name) + '"' +
        (normDivisionKey(name) === selectedKey ? " selected" : "") +
        ">" + esc(name) + "</option>";
    }).join("");
    // Section label + division select + info (Point Summary–style legend).
    return '<div class="dyn-edition__div-switch-wrap">' +
      '<span class="dyn-edition__div-label">Awarded points</span>' +
      '<span class="dyn-edition__div-sep" aria-hidden="true">·</span>' +
      '<div class="dyn-edition__div-switch dyn-th-switch">' +
      '<select id="dynEdDivision" class="wsdc-select eg-grain-select" aria-label="Division">' +
      opts +
      "</select></div>" +
      '<button type="button" class="wsdc-info-btn dyn-ed-points__info" id="dynEdPointsInfoBtn"' +
      ' aria-label="How to read awarded points" aria-expanded="false"' +
      ' aria-controls="dynEdPointsTip">i</button>' +
      '<div class="dyn-ed-points__tip" id="dynEdPointsTip" role="tooltip" hidden>' +
      "<ul>" +
      "<li><strong>(+N)</strong> — points earned for this placement.</li>" +
      "<li><strong>[N]</strong> — the dancer’s points total in this division after the event.</li>" +
      "<li><strong>Hover a name</strong> — shows the WSDC dancer number (#) when names collide.</li>" +
      '<li><span class="dyn-ed-points__pill dyn-ed-points__pill--yellow" aria-hidden="true"></span>' +
      " — this result made them <strong>allowed</strong> to move up a division.</li>" +
      '<li><span class="dyn-ed-points__pill dyn-ed-points__pill--green" aria-hidden="true"></span>' +
      " — this result made moving up <strong>required</strong>, or gave their first points in " +
      "Intermediate, Advanced, All-Star or Champion.</li>" +
      "<li>Most results have no dot. Newcomer and Novice rows often have none.</li>" +
      "</ul></div></div>";
  }

  function editionResultsPanelHtml(host, edition) {
    var selected = host.state.dynEditionDivision || null;
    if (!editionPointsCache) {
      return '<div class="dyn-edition__results" id="dynEditionResults" data-status="loading">' +
        '<div class="dyn-edition__results-head">' +
        '<div class="dyn-edition__role-title">Awarded points</div></div>' +
        '<p class="dyn-muted">Loading points…</p></div>';
    }
    if (editionPointsLoadFailed(editionPointsCache)) {
      return '<div class="dyn-edition__results" id="dynEditionResults" data-status="error">' +
        '<div class="dyn-edition__results-head">' +
        '<div class="dyn-edition__role-title">Awarded points</div></div>' +
        '<p class="dyn-muted">Could not load awarded points.</p></div>';
    }
    var pointsEvent = findEditionPoints(edition, editionPointsCache);
    if (!pointsEvent || !skillLevelDivisions(pointsEvent).length) {
      return '<div class="dyn-edition__results" id="dynEditionResults" data-status="empty">' +
        '<div class="dyn-edition__results-head">' +
        '<div class="dyn-edition__role-title">Awarded points</div></div>' +
        '<p class="dyn-muted">No registry points for this edition.</p></div>';
    }
    var divBlock = resolvePointsDivision(pointsEvent, selected);
    if (divBlock && divBlock.division) selected = divBlock.division;
    if (!divBlock) {
      return '<div class="dyn-edition__results" id="dynEditionResults" data-status="empty">' +
        '<div class="dyn-edition__results-head">' +
        editionDivisionSwitchHtml(pointsEvent, selected) +
        "</div>" +
        '<p class="dyn-muted">No registry points for this division.</p></div>';
    }
    return '<div class="dyn-edition__results" id="dynEditionResults" data-status="ready">' +
      '<div class="dyn-edition__results-head">' +
      editionDivisionSwitchHtml(pointsEvent, selected) +
      "</div>" +
      pointsSplitBodyHtml(divBlock) +
      "</div>";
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

    // Pin cause pills to the panel they explain (not a top strip).
    var venueFlags = [];
    var weekendFlags = [];
    var otherFlags = [];
    flags.forEach(function (f) {
      var id = String(f.id || "");
      if (id === "venue_move" || id === "date_shift" || id === "gap") {
        venueFlags.push(f);
      } else if (id === "concurrent") {
        weekendFlags.push(f);
      } else if (id === "div_drop" || id.indexOf("div_drop_") === 0) {
        // Role-specific chips built below.
      } else if (id === "role_imbalance") {
        // Rebuilt per-division below (ignore edition-wide total share).
      } else {
        otherFlags.push(f);
      }
    });
    otherFlags.forEach(function (f) {
      venueFlags.push(f);
    });
    var totalFlags = [];
    var leaderFlags = [];
    var followerFlags = [];
    var droppedTotal = roleDroppedDivisions(EG, tRow, tPrev, null);
    var droppedL = roleDroppedDivisions(EG, tRow, tPrev, "Leader");
    var droppedF = roleDroppedDivisions(EG, tRow, tPrev, "Follower");
    var imbalanced = roleImbalancedDivisions(EG, tRow);
    var dropTotal = roleDivisionDropFlag(EG, tRow, tPrev, null);
    var dropL = roleDivisionDropFlag(EG, tRow, tPrev, "Leader");
    var dropF = roleDivisionDropFlag(EG, tRow, tPrev, "Follower");
    var imbFlag = roleImbalanceFlag(EG, tRow);
    if (dropTotal) totalFlags.push(dropTotal);
    if (imbFlag) totalFlags.push(imbFlag);
    if (dropL) leaderFlags.push(dropL);
    if (dropF) followerFlags.push(dropF);

    syncEditionPointsDivision(host, edition);
    var selectedDiv = host.state.dynEditionDivision || null;
    var rolesHtml =
      '<div class="dyn-edition__roles">' +
      editionTotalTable(
        EG, tRow, tPrev, !!prev, selectedDiv, totalFlags,
        divNameSet(droppedTotal), divNameSet(imbalanced)
      ) +
      editionRoleTable(
        EG, "Leader", tRow, tPrev, !!prev, selectedDiv, leaderFlags, divNameSet(droppedL)
      ) +
      editionRoleTable(
        EG, "Follower", tRow, tPrev, !!prev, selectedDiv, followerFlags, divNameSet(droppedF)
      ) +
      "</div>";

    var place = [edition.city, edition.country].filter(Boolean).join(", ");
    var dates = esc(String(edition.start || "")) +
      (edition.end ? " – " + esc(String(edition.end)) : "");
    var editionNo = editionOrdinalText(edition);
    var venueHtml =
      '<dl class="dyn-edition__facts">' +
      (editionNo
        ? "<div><dt>Edition</dt><dd title=\"Edition number across full WSDC history (from 1991)\">" +
          esc(editionNo) + "</dd></div>"
        : "") +
      "<div><dt>Entries</dt><dd>" + esc(fmtN(edition.competitors)) + "</dd></div>" +
      "<div><dt>Dates</dt><dd>" + dates + "</dd></div>" +
      "<div><dt>Venue</dt><dd>" +
      esc(edition.hotel || "—") +
      (place ? " · " + esc(place) : "") +
      "</dd></div>" +
      (prev
        ? "<div><dt>Prior</dt><dd>" + esc(prev.hotel || "—") +
          " · " + esc(String(prev.year)) + "</dd></div>"
        : "") +
      "</dl>";

    var concHtml = concurrent.length
      ? '<table class="dyn-table dyn-edition__table"><thead><tr>' +
        "<th>Same weekend</th><th class=\"num\">Entries</th>" +
        "<th class=\"num\">km</th></tr></thead><tbody>" +
        concurrent.map(function (c) {
          var tipHtml = concurrentEventTipHtml(c);
          return "<tr><td" +
            (tipHtml
              ? ' class="dyn-conc-name" data-tip-enc="' +
                encodeURIComponent(tipHtml) + '"'
              : "") + ">" +
            esc(c.name) + "</td>" +
            '<td class="num">' + esc(fmtN(c.competitors)) + "</td>" +
            '<td class="num">' + (c.km == null ? "—" : esc(String(Math.round(c.km)))) +
            "</td></tr>";
        }).join("") +
        "</tbody></table>"
      : '<p class="dyn-muted">No same-weekend events on this continent.</p>';

    return '<div class="dyn-edition">' +
      '<div class="dyn-edition__meta">' +
      '<div class="dyn-edition__panel">' +
      editionPanelTitleHtml("Venue &amp; dates", venueFlags) +
      venueHtml + "</div>" +
      '<div class="dyn-edition__panel">' +
      editionPanelTitleHtml("Same weekend", weekendFlags) +
      concHtml + "</div>" +
      "</div>" +
      rolesHtml +
      editionResultsPanelHtml(host, edition) +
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

  function showFloatTip(body, html, clientX, clientY, opts) {
    opts = opts || {};
    var tip = ensureFloatTip(body);
    var rect = body.getBoundingClientRect();
    var wasOpen = tip.classList.contains("is-open");
    tip.innerHTML = html;
    tip.classList.toggle("is-instant", wasOpen);
    tip.classList.toggle("dyn-float-tip--compact", !!opts.compact);
    tip.classList.add("is-open");
    var pad = 8;
    var gap = 12;
    // Cursor in #dynBody content coordinates (includes scroll).
    var cursorX = clientX - rect.left + body.scrollLeft;
    var cursorY = clientY - rect.top + body.scrollTop;
    // Prefer right/below the cursor; flip left/above when near the edge so
    // the tip does not park against the wall and hide the chart under the pointer
    // (especially the rightmost Followers card).
    var tipW = tip.offsetWidth || 160;
    var tipH = tip.offsetHeight || 80;
    var viewL = body.scrollLeft;
    var viewT = body.scrollTop;
    var viewR = viewL + body.clientWidth;
    var viewB = viewT + body.clientHeight;
    var maxX = viewR - tipW - pad;
    var maxY = viewB - tipH - pad;
    var minX = viewL + pad;
    var minY = viewT + pad;

    var x = cursorX + gap;
    if (x + tipW > viewR - pad) {
      x = cursorX - tipW - gap;
    }
    if (x < minX) x = minX;
    if (x > maxX) x = maxX;

    var y = cursorY + gap;
    if (y + tipH > viewB - pad) {
      y = cursorY - tipH - gap;
    }
    if (y < minY) y = minY;
    if (y > maxY) y = maxY;

    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }

  function hideFloatTip(body) {
    var tip = body.querySelector(".dyn-float-tip");
    if (!tip) return;
    tip.classList.remove("is-open", "is-instant");
  }

  function clearDynInfoTipPlace(tip) {
    if (!tip) return;
    tip.style.position = "";
    tip.style.left = "";
    tip.style.top = "";
    tip.style.right = "";
    tip.style.bottom = "";
    tip.style.transform = "";
    tip.style.zIndex = "";
    var home = tip._dynInfoHome;
    if (home && tip.parentElement === document.body) {
      home.appendChild(tip);
    }
    tip._dynInfoHome = null;
  }

  /** Port tip to body + fixed coords — island transform breaks nested position:fixed. */
  function placeDynInfoTip(btn, tip) {
    if (!btn || !tip) return;
    if (tip.parentElement !== document.body) {
      tip._dynInfoHome = tip.parentElement;
      document.body.appendChild(tip);
    }
    tip.style.position = "fixed";
    tip.style.right = "auto";
    tip.style.bottom = "auto";
    tip.style.transform = "none";
    tip.style.left = "0px";
    tip.style.top = "0px";
    tip.style.zIndex = "10050";
    var br = btn.getBoundingClientRect();
    var tr = tip.getBoundingClientRect();
    var pad = 8;
    var island = btn.closest(".dyn-island");
    var ir = island ? island.getBoundingClientRect() : null;
    var minL = ir ? ir.left + pad : pad;
    var maxL = (ir ? ir.right : window.innerWidth) - tr.width - pad;
    var left = Math.min(
      Math.max(minL, br.left + br.width / 2 - tr.width / 2),
      Math.max(minL, maxL)
    );
    var top = br.top - tr.height - 6;
    if (top < pad) top = br.bottom + 6;
    if (top + tr.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - tr.height - pad);
    }
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
  }

  var DYN_INFO_TIP_SEL = [
    ".dyn-table-tip",
    ".dyn-drivers-col-tip",
    ".dyn-drivers__tip",
    ".dyn-top-mode-tip",
    ".dyn-editions__tip",
    ".dyn-ed-points__tip"
  ].join(", ");

  function closeDynInfoTips(rootEl) {
    if (rootEl) {
      rootEl.querySelectorAll(".wsdc-info-btn[aria-controls]").forEach(function (btn) {
        btn.setAttribute("aria-expanded", "false");
      });
    }
    document.querySelectorAll(DYN_INFO_TIP_SEL).forEach(function (tip) {
      tip.setAttribute("hidden", "");
      clearDynInfoTipPlace(tip);
    });
  }

  function purgeDynInfoTipsOnBody() {
    document.querySelectorAll("body > " + DYN_INFO_TIP_SEL.replace(/, /g, ", body > ")).forEach(function (tip) {
      // Header tip lives outside #dynBody and is not recreated on render.
      if (tip.id === "dynTopModeTip" || tip.classList.contains("dyn-top-mode-tip")) {
        tip.setAttribute("hidden", "");
        clearDynInfoTipPlace(tip);
        return;
      }
      tip.remove();
    });
  }

  /** Wire once per layer: stacked per-render listeners were toggling tips open→closed. */
  function ensureDynInfoTipsWired(rootEl) {
    if (rootEl.getAttribute("data-dyn-info-wired") === "1") return;
    rootEl.setAttribute("data-dyn-info-wired", "1");
    rootEl.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest("[role='tooltip']")) {
        ev.stopPropagation();
        return;
      }
      var btn = t.closest(".wsdc-info-btn[aria-controls]");
      if (btn && rootEl.contains(btn)) {
        ev.preventDefault();
        ev.stopPropagation();
        var tipId = btn.getAttribute("aria-controls");
        var tip = tipId ? document.getElementById(tipId) : null;
        if (!tip) return;
        var willOpen = tip.hasAttribute("hidden");
        closeDynInfoTips(rootEl);
        if (willOpen) {
          tip.removeAttribute("hidden");
          btn.setAttribute("aria-expanded", "true");
          placeDynInfoTip(btn, tip);
        }
        return;
      }
      closeDynInfoTips(rootEl);
    });
  }

  /** One-time jump wiring — #dynBackBtn is persistent across renders. */
  function ensureDynJumpWired(host, rootEl) {
    if (rootEl.getAttribute("data-dyn-jump-wired") === "1") return;
    rootEl.setAttribute("data-dyn-jump-wired", "1");
    rootEl.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var btn = t.closest("[data-dyn-jump]");
      if (!btn || !rootEl.contains(btn)) return;
      var action = btn.getAttribute("data-dyn-jump");
      if (!action) return;
      host.jump(action);
    });
  }

  /** Float tips for persistent header controls (Back) — once per layer. */
  function ensureDynHeaderTipWired(host, rootEl) {
    if (rootEl.getAttribute("data-dyn-header-tip-wired") === "1") return;
    rootEl.setAttribute("data-dyn-header-tip-wired", "1");
    var body = function () {
      return rootEl.querySelector("#dynBody") || rootEl;
    };
    rootEl.addEventListener("mousemove", function (ev) {
      var el = ev.target && ev.target.closest && ev.target.closest("#dynBackBtn[data-dyn-tip]");
      if (!el || !rootEl.contains(el)) return;
      var t = el.getAttribute("data-dyn-tip");
      if (!t) return;
      showFloatTip(
        body(),
        '<div class="dyn-float-tip__plain">' + esc(t) + "</div>",
        ev.clientX,
        ev.clientY,
        { compact: true }
      );
    });
    rootEl.addEventListener("mouseleave", function (ev) {
      var el = ev.target && ev.target.closest && ev.target.closest("#dynBackBtn");
      if (el) hideFloatTip(body());
    }, true);
    var back = document.getElementById("dynBackBtn");
    if (back) {
      back.addEventListener("focus", function () {
        var t = back.getAttribute("data-dyn-tip");
        if (!t) return;
        var r = back.getBoundingClientRect();
        showFloatTip(
          body(),
          '<div class="dyn-float-tip__plain">' + esc(t) + "</div>",
          r.left + r.width / 2,
          r.bottom,
          { compact: true }
        );
      });
      back.addEventListener("blur", function () {
        hideFloatTip(body());
      });
    }
  }

  function wire(host, rootEl) {
    var body = rootEl.querySelector("#dynBody") || rootEl;
    // Guideline float tips on freshly rendered body nodes only (not #dynBackBtn).
    body.querySelectorAll("[data-dyn-tip]").forEach(function (el) {
      el.addEventListener("mousemove", function (ev) {
        var t = el.getAttribute("data-dyn-tip");
        if (!t) return;
        showFloatTip(
          body,
          '<div class="dyn-float-tip__plain">' + esc(t) + "</div>",
          ev.clientX,
          ev.clientY,
          { compact: true }
        );
      });
      el.addEventListener("mouseleave", function () {
        hideFloatTip(body);
      });
      el.addEventListener("focus", function () {
        var t = el.getAttribute("data-dyn-tip");
        if (!t) return;
        var r = el.getBoundingClientRect();
        showFloatTip(
          body,
          '<div class="dyn-float-tip__plain">' + esc(t) + "</div>",
          r.left + r.width / 2,
          r.bottom,
          { compact: true }
        );
      });
      el.addEventListener("blur", function () {
        hideFloatTip(body);
      });
    });
    ensureDynJumpWired(host, rootEl);
    ensureDynHeaderTipWired(host, rootEl);
    var from = rootEl.querySelector("#dynFrom");
    var to = rootEl.querySelector("#dynTo");
    if (from) {
      from.addEventListener("change", function () {
        var c = ensureTwoYearPeriod(
          Number(from.value), host.state.dynTo, host.years(), true
        );
        host.state.dynFrom = c.from;
        host.state.dynTo = c.to;
        host.writeUrl();
        host.render();
      });
    }
    if (to) {
      to.addEventListener("change", function () {
        var c = ensureTwoYearPeriod(
          host.state.dynFrom, Number(to.value), host.years(), false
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
    rootEl.querySelectorAll("[data-dyn-focus]").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var key = btn.getAttribute("data-dyn-focus");
        if (String(host.state.dynFocusKey) === String(key)) {
          var rest = compareKeysOf(host).slice();
          if (rest.length) {
            host.state.dynFocusKey = rest[0];
            host.state.dynCompareKeys = rest.slice(1);
          } else {
            host.state.dynFocusKey = null;
          }
        } else {
          host.state.dynFocusKey = key;
        }
        if (host.state.dynTopMode === "drivers") host.state.dynCompareKeys = [];
        host.writeUrl();
        host.render();
      });
    });
    rootEl.querySelectorAll("[data-dyn-cmp]").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var key = String(btn.getAttribute("data-dyn-cmp"));
        var EG = root.EGDynamics;
        // What changed: single selection only (no multi-compare).
        if (host.state.dynTopMode === "drivers") {
          host.state.dynCompareKeys = [];
          host.state.dynFocusKey =
            String(focusKeyOf(host)) === key ? null : key;
          host.writeUrl();
          host.render();
          return;
        }
        // First "+" with no focus → focus that row (keeps KPI/charts aligned).
        if (!focusKeyOf(host)) {
          host.state.dynFocusKey = key;
          host.state.dynCompareKeys = [];
          host.writeUrl();
          host.render();
          return;
        }
        var focus = focusKeyOf(host);
        var keys = compareKeysOf(host).slice();
        var i = keys.indexOf(key);
        if (String(key) === String(focus)) {
          // Clear focus; promote remaining compare so KPI stays aligned.
          var rest = keys.slice();
          if (rest.length) {
            host.state.dynFocusKey = rest[0];
            host.state.dynCompareKeys = rest.slice(1);
          } else {
            host.state.dynFocusKey = null;
          }
          host.writeUrl();
          host.render();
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
        var rest = compareKeysOf(host).slice();
        if (rest.length) {
          host.state.dynFocusKey = rest[0];
          host.state.dynCompareKeys = rest.slice(1);
        } else {
          host.state.dynFocusKey = null;
        }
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
        promoteLoneCompare(host);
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
        if (host.state.dynTopMode === "drivers") {
          host.state.dynCompareKeys = [];
        }
        host.writeUrl();
        host.render();
      });
    }
    rootEl.querySelectorAll("[data-tip-enc]").forEach(function (el) {
      function tipHtmlFromEnc() {
        var enc = el.getAttribute("data-tip-enc") || "";
        try { return decodeURIComponent(enc); } catch (err) { return ""; }
      }
      el.addEventListener("mousemove", function (ev) {
        var html = tipHtmlFromEnc();
        if (!html) return;
        showFloatTip(body, html, ev.clientX, ev.clientY);
      });
      el.addEventListener("mouseleave", function () {
        hideFloatTip(body);
      });
      // Flag pills (and other tabindex tips) need keyboard parity with data-dyn-tip.
      if (el.getAttribute("tabindex") != null) {
        el.addEventListener("focus", function () {
          var html = tipHtmlFromEnc();
          if (!html) return;
          var r = el.getBoundingClientRect();
          showFloatTip(body, html, r.left + r.width / 2, r.bottom);
        });
        el.addEventListener("blur", function () {
          hideFloatTip(body);
        });
      }
    });
    var sortMetricSel = rootEl.querySelector("#dynSortMetric");
    if (sortMetricSel) {
      sortMetricSel.addEventListener("change", function () {
        host.state.dynSort = sortMetricSel.value || "change";
        host.state.dynSortDir = -1;
        host.writeUrl();
        host.render();
      });
    }
    var sortDirBtn = rootEl.querySelector("[data-dyn-sort-dir]");
    if (sortDirBtn) {
      sortDirBtn.addEventListener("click", function () {
        host.state.dynSortDir = Number(host.state.dynSortDir) === 1 ? -1 : 1;
        host.writeUrl();
        host.render();
      });
    }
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
        host.state.dynEditionDivision = null;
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
    function setEditionDivision(div) {
      if (!div) return;
      host.state.dynEditionDivision = div;
      host.writeUrl();
      host.render();
    }
    var edYearSel = rootEl.querySelector("#dynEditionSelect");
    if (edYearSel) {
      edYearSel.addEventListener("change", function () {
        var key = edYearSel.value;
        if (!key || key === String(host.state.dynEditionKey || "")) return;
        host.state.dynEditionKey = key;
        // Keep division if the new edition has it; resolve on next render.
        host.writeUrl();
        host.render();
      });
    }
    var edDivSel = rootEl.querySelector("#dynEdDivision");
    if (edDivSel) {
      edDivSel.addEventListener("change", function () {
        setEditionDivision(edDivSel.value);
      });
    }
    // One delegated wiring for all Dynamics info tips (re-render must not stack listeners).
    ensureDynInfoTipsWired(rootEl);
    rootEl.querySelectorAll("[data-dyn-ed-div]").forEach(function (el) {
      el.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        setEditionDivision(el.getAttribute("data-dyn-ed-div"));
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
        var yTitle = String(row.year) + (row.partial ? " YTD" : "");
        var html = '<div class="dyn-float-tip__y">' + esc(yTitle) + "</div>";
        var fmt = row.fmt || "n";
        row.rows.forEach(function (r) {
          if (r.value == null || !isFinite(r.value)) return;
          var val = fmtMetric(fmt, r.value);
          var yoy = "";
          if (r.yoyAbs != null && isFinite(r.yoyAbs)) {
            var yoyPct = r.yoyPct == null ? "" :
              (" · " + (r.yoyPct >= 0 ? "+" : "−") +
                Math.round(Math.abs(r.yoyPct) * 100) + "%");
            yoy = '<div class="dyn-float-tip__yoy">YoY ' +
              esc(fmtSigned(r.yoyAbs) + yoyPct) + "</div>";
          }
          var note = r.note
            ? ('<div class="dyn-float-tip__note">' + esc(r.note) + "</div>")
            : "";
          html += '<div class="dyn-float-tip__series">' +
            '<div class="dyn-float-tip__name" style="color:' + esc(r.color) + '">' +
            esc(r.label) + "</div>" +
            '<div class="dyn-float-tip__main">' + esc(val) + "</div>" +
            yoy + note + "</div>";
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
    var shell = document.getElementById("dynTopModeWrap") || document.getElementById("dynTopMode");
    var wrap = document.getElementById("dynTopMode");
    if (!shell || !wrap) return;
    // KPI / What changed only on geography views — odd on event & edition cards.
    // Also clear inline display: .dyn-seg { display:inline-flex } beats [hidden].
    var hide = host.state.dynEventId != null;
    shell.hidden = hide;
    shell.style.display = hide ? "none" : "";
    wrap.hidden = hide;
    wrap.style.display = hide ? "none" : "";
    wrap.querySelectorAll("[data-dyn-top]").forEach(function (btn) {
      btn.setAttribute(
        "aria-pressed",
        btn.getAttribute("data-dyn-top") === mode ? "true" : "false"
      );
    });
  }

  function captureDynScroll(body) {
    var out = { bodyTop: body.scrollTop || 0, tables: [] };
    body.querySelectorAll(".dyn-table-scroll, .dyn-table-wrap").forEach(function (el, i) {
      out.tables.push({
        i: i,
        cls: el.className,
        top: el.scrollTop || 0,
        left: el.scrollLeft || 0
      });
    });
    return out;
  }

  function restoreDynScroll(body, snap) {
    if (!snap) return;
    body.scrollTop = snap.bodyTop || 0;
    var nodes = body.querySelectorAll(".dyn-table-scroll, .dyn-table-wrap");
    (snap.tables || []).forEach(function (t) {
      var el = nodes[t.i];
      if (!el) return;
      el.scrollTop = t.top || 0;
      el.scrollLeft = t.left || 0;
    });
  }

  function render(host) {
    var layer = document.getElementById("dynLayer");
    var body = document.getElementById("dynBody");
    var crumb = document.getElementById("dynCrumb");
    var headControls = document.getElementById("dynHeadControls");
    if (!layer || !body || !host.state.dynOpen) return;
    // Ported selects/tips live on body — close before wiping island hosts.
    if (window.WsdcSelect && typeof WsdcSelect.closeAll === "function") {
      WsdcSelect.closeAll();
    }
    purgeDynInfoTipsOnBody();
    if (crumb) crumb.innerHTML = crumbHtml(host);
    syncDynEditionYearSlot(host);
    syncDynBackBtn(host);
    if (headControls) {
      headControls.innerHTML = headControlsHtml(host);
    }
    syncTopModeButtons(host);
    // Event list scrolls; edition card is a fixed no-scroll layout.
    var pageScroll = host.state.dynEventId != null && !host.state.dynEditionKey;
    body.classList.toggle("is-page-scroll", pageScroll);
    body.classList.toggle("is-edition", !!host.state.dynEditionKey);
    var scrollSnap = captureDynScroll(body);
    body.innerHTML = renderBody(host);
    if (window.WsdcSelect) WsdcSelect.enhanceAll(layer);
    wire(host, layer);
    restoreDynScroll(body, scrollSnap);
    if (host._edDivUrlSync) {
      host._edDivUrlSync = false;
      host.writeUrl();
    }
    // Lazy-load awarded-points JSON for edition card and event highlights.
    if (host.state.dynEventId != null) {
      var editionKey = host.state.dynEditionKey;
      var eventId = host.state.dynEventId;
      ensureEditionPoints().then(function () {
        if (!host.state.dynOpen) return;
        if (Number(host.state.dynEventId) !== Number(eventId)) return;
        if (String(host.state.dynEditionKey || "") !== String(editionKey || "")) return;
        var edSlot = document.getElementById("dynEditionResults");
        var factSlot = document.getElementById("dynEventFacts");
        var need =
          (edSlot && edSlot.getAttribute("data-status") === "loading") ||
          (factSlot && factSlot.getAttribute("data-status") === "loading");
        if (need) host.render();
      });
    }
  }

  function preferReducedMotion() {
    try {
      return !!(window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (e) {
      return false;
    }
  }

  function syncDynEntryPressed(pressed) {
    var btn = document.getElementById("dynAdvBtn");
    if (btn) {
      btn.setAttribute("aria-pressed", pressed ? "true" : "false");
      btn.classList.toggle("is-active", !!pressed);
    }
    document.body.classList.toggle("is-dyn-open", !!pressed);
    var main = document.querySelector("main") || document.querySelector(".content");
    if (main) {
      if (pressed) main.setAttribute("inert", "");
      else main.removeAttribute("inert");
    }
  }

  function finishClose(host, layer, focusBtn) {
    layer.classList.remove("is-open", "is-closing");
    layer.hidden = true;
    layer.setAttribute("aria-hidden", "true");
    syncDynEntryPressed(false);
    if (focusBtn) focusBtn.focus();
    host.writeUrl();
    // Refresh L1 once after close so the muted map matches current geo.
    if (typeof host.renderL1 === "function") host.renderL1();
  }

  /** Event trend (growing/declining/…) is L1-only — clear it when entering L2. */
  function clearL1StatusFilter(host) {
    if (!host || !host.state) return;
    if (host.state.status && host.state.status !== "all") {
      host.state.status = "all";
    }
  }

  /**
   * Keep From→To at least two distinct years when the catalog allows it.
   * Prefer expanding To after From changes; expand From after To changes.
   */
  function ensureTwoYearPeriod(fromY, toY, years, preferExpandTo) {
    var c = root.EGDynamics.clampPeriod(fromY, toY, years);
    if (c.from !== c.to) return c;
    var list = (years || []).map(Number).filter(isFinite).sort(function (a, b) {
      return a - b;
    });
    if (list.length < 2) return c;
    if (preferExpandTo !== false) {
      var hi = list[list.length - 1];
      if (c.to < hi) return { from: c.from, to: c.to + 1 };
      if (c.from > list[0]) return { from: c.from - 1, to: c.to };
    } else {
      if (c.from > list[0]) return { from: c.from - 1, to: c.to };
      if (c.to < list[list.length - 1]) return { from: c.from, to: c.to + 1 };
    }
    return c;
  }

  function open(host) {
    var layer = document.getElementById("dynLayer");
    if (!layer) return;
    host.state.dynOpen = true;
    clearL1StatusFilter(host);
    // First open follows the L1 year so 2023 on the map doesn't open on 2026.
    if (host.state.dynTo == null && host.state.year != null) {
      host.state.dynTo = Number(host.state.year);
    }
    var years = host.years();
    var clamped = ensureTwoYearPeriod(
      host.state.dynFrom,
      host.state.dynTo,
      years,
      false
    );
    host.state.dynFrom = clamped.from;
    host.state.dynTo = clamped.to;
    if (!host.state.dynGrain) {
      host.state.dynGrain = root.EGDynamics.naturalGrain(
        host.state.level, host.state.country, host.state.city
      );
    }
    if (layer._dynCloseTimer) {
      clearTimeout(layer._dynCloseTimer);
      layer._dynCloseTimer = null;
    }
    layer.hidden = false;
    layer.setAttribute("aria-hidden", "false");
    syncDynEntryPressed(true);
    host.writeUrl();
    render(host);
    var reduce = preferReducedMotion();
    if (reduce) {
      layer.classList.remove("is-closing");
      layer.classList.add("is-open");
    } else {
      layer.classList.add("is-open", "is-closing");
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (!host.state.dynOpen) return;
          layer.classList.remove("is-closing");
        });
      });
    }
    var closeBtn = document.getElementById("dynCloseBtn");
    if (closeBtn) closeBtn.focus();
  }

  function close(host) {
    var layer = document.getElementById("dynLayer");
    var focusBtn = document.getElementById("dynAdvBtn");
    if (!layer) return;
    host.state.dynOpen = false;
    host.state.dynHighlightKey = null;
    host.state.dynFocusKey = null;
    host.state.dynCompareKeys = [];
    host.state.dynEventId = null;
    host.state.dynEditionKey = null;
    host.state.dynEditionDivision = null;
    // Ported overlays must leave with the layer (Esc / resize / Close).
    if (window.WsdcSelect && typeof WsdcSelect.closeAll === "function") {
      WsdcSelect.closeAll();
    }
    closeDynInfoTips(layer);
    purgeDynInfoTipsOnBody();
    if (layer._dynCloseTimer) {
      clearTimeout(layer._dynCloseTimer);
      layer._dynCloseTimer = null;
    }
    if (!layer.classList.contains("is-open") || preferReducedMotion()) {
      finishClose(host, layer, focusBtn);
      return;
    }
    layer.classList.add("is-closing");
    layer._dynCloseTimer = setTimeout(function () {
      layer._dynCloseTimer = null;
      finishClose(host, layer, focusBtn);
    }, 160);
  }

  root.EGDynamicsPanel = {
    open: open,
    close: close,
    render: render
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
