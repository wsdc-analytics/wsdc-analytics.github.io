/**
 * Division L/F tips for events_2026:
 * - Entries tables (year-cur): Skill JJ entries by division
 * - New tables (section title / New|Nuevos): new WSDC numbers by Newcomer/Novice × L/F
 * Header mirrors Event Trends; matrix: L ΔL F ΔF Σ Δ.
 */
(function () {
  "use strict";

  var ENTRIES_URL = "static/data/events_2026_entries_div_tips.json?v=20261221k";
  var NEW_URL = "static/data/events_2026_new_div_tips.json?v=20261221k";
  var tipEl = null;
  var entriesData = null;
  var newData = null;
  var hideTimer = null;
  var pinned = false;
  var pinnedTrend = null;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtDelta(n) {
    if (n == null || !isFinite(n)) return "—";
    if (n === 0) return "0";
    return (n > 0 ? "+" : "") + String(n);
  }

  function deltaClass(n) {
    if (n == null || !isFinite(n)) return "is-muted";
    if (n > 0) return "is-pos";
    if (n < 0) return "is-neg";
    return "is-muted";
  }

  function ensureTip() {
    if (tipEl) return tipEl;
    tipEl = document.createElement("div");
    tipEl.className = "ev-div-tip";
    tipEl.setAttribute("role", "tooltip");
    tipEl.hidden = true;
    document.body.appendChild(tipEl);
    return tipEl;
  }

  function shortDiv(d) {
    if (d === "Intermediate") return "Int";
    if (d === "Newcomer") return "New";
    if (d === "Champions" || d === "Champion") return "Champ";
    if (d === "All-Star") return "AllS";
    if (d === "Advanced") return "Adv";
    if (d === "Novice") return "Nov";
    return d;
  }

  function deltaCell(n) {
    return '<td class="' + deltaClass(n) + '">' + esc(fmtDelta(n)) + "</td>";
  }

  function deltaCellSum(n) {
    return (
      '<td class="is-sum ' +
      deltaClass(n) +
      '">' +
      esc(fmtDelta(n)) +
      "</td>"
    );
  }

  function rowHtml(label, r, isTotal) {
    return (
      "<tr" +
      (isTotal ? ' class="is-total"' : "") +
      '><th scope="row">' +
      esc(label) +
      "</th><td>" +
      esc(r.l) +
      "</td>" +
      deltaCell(r.dl) +
      "<td>" +
      esc(r.f) +
      "</td>" +
      deltaCell(r.df) +
      '<td class="is-sum">' +
      esc(r.n) +
      "</td>" +
      deltaCellSum(r.dn) +
      "</tr>"
    );
  }

  function tipHtml(ev, kind) {
    var title =
      '<div class="ev-div-tip__title">' +
      '<span class="ev-div-tip__name">' +
      esc(ev.name) +
      "</span>" +
      (ev.edition != null
        ? ' <span class="ev-div-tip__ed">#' + esc(ev.edition) + "</span>"
        : "") +
      "</div>";

    var placeParts = [ev.country, ev.city].filter(Boolean);
    var place =
      placeParts.length || ev.flag
        ? '<div class="ev-div-tip__place">' +
          (ev.flag
            ? '<span class="ev-div-tip__flag" aria-hidden="true">' +
              esc(ev.flag) +
              "</span>"
            : "") +
          "<span>" +
          esc(placeParts.join(" · ")) +
          "</span></div>"
        : "";

    var date = ev.date
      ? '<div class="ev-div-tip__date">' + esc(ev.date) + "</div>"
      : "";

    var rows = (ev.rows || [])
      .map(function (r) {
        return rowHtml(shortDiv(r.d), r, false);
      })
      .join("");

    var aria =
      kind === "new" ? "New WSDC numbers by division" : "Division entries";

    return (
      '<div class="ev-div-tip__head">' +
      title +
      place +
      date +
      "</div>" +
      '<table class="ev-div-tip__grid" aria-label="' +
      aria +
      '">' +
      "<thead><tr><th></th><th>L</th><th>ΔL</th><th>F</th><th>ΔF</th>" +
      '<th class="is-sum">Σ</th><th class="is-sum">Δ</th></tr></thead>' +
      "<tbody>" +
      rows +
      rowHtml("Σ", ev.total, true) +
      "</tbody></table>"
    );
  }

  function placeTip(anchor) {
    var tip = ensureTip();
    tip.style.position = "fixed";
    var rect = anchor.getBoundingClientRect();
    var pad = 10;
    var tw = tip.offsetWidth || 280;
    var th = tip.offsetHeight || 200;
    var left = rect.left + rect.width / 2 - tw / 2;
    var top = rect.top - th - pad;
    if (top < 8) top = rect.bottom + pad;
    left = Math.max(8, Math.min(left, window.innerWidth - tw - 8));
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
  }

  function showTip(anchor, kind) {
    var pack = kind === "new" ? newData : entriesData;
    if (!pack || !anchor) return;
    var eid = anchor.getAttribute("data-eid");
    if (!eid && anchor.querySelector) {
      var inner = anchor.querySelector("[data-eid]");
      if (inner) {
        eid = inner.getAttribute("data-eid");
        anchor = inner;
      }
    }
    var ev = pack.events && pack.events[String(eid)];
    if (!ev) return;
    clearTimeout(hideTimer);
    var tip = ensureTip();
    tip.innerHTML = tipHtml(ev, kind);
    tip.hidden = false;
    tip.classList.add("is-open");
    placeTip(anchor);
    requestAnimationFrame(function () {
      placeTip(anchor);
    });
  }

  function hideTipNow() {
    clearTimeout(hideTimer);
    pinned = false;
    pinnedTrend = null;
    if (!tipEl) return;
    tipEl.hidden = true;
    tipEl.classList.remove("is-open");
  }

  function hideTipSoon() {
    if (pinned) return;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      if (!tipEl || pinned) return;
      tipEl.hidden = true;
      tipEl.classList.remove("is-open");
    }, 160);
  }

  function wantsTap() {
    return (
      window.matchMedia("(hover: none), (pointer: coarse)").matches ||
      window.matchMedia("(max-width: 768px)").matches
    );
  }

  function trendFromEvent(node) {
    if (!node || !node.closest) return null;
    var host = node.closest(".has-div-tip");
    if (!host) return null;
    if (host.classList.contains("metric-trend")) return host;
    return host.querySelector(".metric-trend.has-div-tip");
  }

  document.addEventListener("click", function (e) {
    if (!wantsTap()) return;
    var trend = trendFromEvent(e.target);
    if (trend) {
      var kind = trend.getAttribute("data-tip-kind") || "entries";
      if (pinned && pinnedTrend === trend && tipEl && !tipEl.hidden) {
        hideTipNow();
      } else {
        pinned = true;
        pinnedTrend = trend;
        showTip(trend, kind);
      }
      return;
    }
    if (pinned) hideTipNow();
  });

  function resolveEid(label, aliases) {
    var key = String(label || "")
      .toLowerCase()
      .replace(/&amp;/g, "&")
      .replace(/[^a-z0-9]+/g, "");
    return aliases[key] || null;
  }

  function tableHeaders(table) {
    return Array.prototype.map.call(
      table.querySelectorAll("thead th"),
      function (th) {
        return (th.textContent || "").replace(/\s+/g, " ").trim();
      }
    );
  }

  function isEntriesTable(table) {
    return !!table.querySelector("th.year-cur");
  }

  function sectionTitle(table) {
    var sec = table.closest("section");
    if (!sec) return "";
    var h = sec.querySelector(".section-title");
    return h ? (h.textContent || "").replace(/\s+/g, " ").trim() : "";
  }

  function isNewTable(table) {
    // New tables now share Entries headers (2026/2025/Trend + year-cur).
    // Prefer section title so they keep the new-dancers tip, not entries.
    var title = sectionTitle(table).toLowerCase();
    if (
      /новые номера|появляются новые|первые поинты|новых танцоров|по new\b|new топ|new numbers|new wsdc numbers|new dancers|by new\b|where new |números nuevos|nuevos bailarines|por new\b|aparecen números/.test(
        title
      )
    ) {
      return true;
    }
    if (isEntriesTable(table)) return false;
    var ths = tableHeaders(table);
    if (ths.indexOf("2026") !== -1 || ths.indexOf("2025") !== -1) return false;
    return ths.indexOf("New") !== -1 || ths.indexOf("Nuevos") !== -1;
  }

  function bindTrend(trend, eid, kind) {
    trend.setAttribute("data-eid", String(eid));
    trend.setAttribute("data-tip-kind", kind);
    trend.setAttribute("tabindex", "0");
    trend.classList.add("has-div-tip");
    var td = trend.closest("td");
    if (td) {
      td.setAttribute("data-eid", String(eid));
      td.setAttribute("data-tip-kind", kind);
      td.classList.add("has-div-tip");
    }
    function onEnter() {
      showTip(trend, kind);
    }
    function onLeave() {
      hideTipSoon();
    }
    trend.addEventListener("mouseenter", onEnter);
    trend.addEventListener("mouseleave", onLeave);
    trend.addEventListener("focus", onEnter);
    trend.addEventListener("blur", onLeave);
    if (td) {
      td.addEventListener("mouseenter", onEnter);
      td.addEventListener("mouseleave", onLeave);
    }
  }

  function annotateTable(table, pack, kind) {
    if (!pack || !pack.events) return;
    var aliases = pack.aliases || {};
    table.querySelectorAll("tbody tr").forEach(function (tr) {
      var cell = tr.querySelector(".event-cell");
      var trend = tr.querySelector(".metric-trend");
      if (!cell || !trend) return;
      if (trend.classList.contains("has-div-tip")) return;
      var clone = cell.cloneNode(true);
      clone
        .querySelectorAll(".event-flag, .event-comment, img.emoji")
        .forEach(function (n) {
          n.remove();
        });
      var label = (clone.textContent || "").replace(/\s+/g, " ").trim();
      var eid = resolveEid(label, aliases);
      if (!eid) return;
      if (!pack.events[String(eid)]) return;
      bindTrend(trend, eid, kind);
    });
  }

  function annotateAll() {
    document.querySelectorAll("table.rank-table").forEach(function (table) {
      if (isNewTable(table)) annotateTable(table, newData, "new");
      else if (isEntriesTable(table)) annotateTable(table, entriesData, "entries");
    });
  }

  function parseEmbed(id) {
    var el = document.getElementById(id);
    if (!el || !el.textContent) return null;
    try {
      return JSON.parse(el.textContent);
    } catch (e) {
      return null;
    }
  }

  function fetchJson(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error("tip data " + r.status);
      return r.json();
    });
  }

  function loadData() {
    entriesData = parseEmbed("events-2026-div-tips-data");
    newData = parseEmbed("events-2026-new-div-tips-data");

    var pending = [];
    if (!entriesData) {
      pending.push(
        fetchJson(ENTRIES_URL)
          .then(function (j) {
            entriesData = j;
          })
          .catch(function () {})
      );
    }
    if (!newData) {
      pending.push(
        fetchJson(NEW_URL)
          .then(function (j) {
            newData = j;
          })
          .catch(function () {})
      );
    }

    if (!pending.length) {
      annotateAll();
      return;
    }
    Promise.all(pending).then(annotateAll);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", loadData);
  } else {
    loadData();
  }
})();
