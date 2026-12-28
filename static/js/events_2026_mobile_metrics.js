/**
 * Mobile rank tables: one metric column.
 * First line is 2026 and 2025; the delta sits on the second line.
 */
(function () {
  "use strict";

  var mq = window.matchMedia("(max-width: 768px)");

  function headerCells(table) {
    return Array.prototype.slice.call(table.querySelectorAll("thead th"));
  }

  function metricCells(tr) {
    return Array.prototype.filter.call(tr.children, function (cell) {
      return cell.classList && cell.classList.contains("metric-cell");
    });
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function headerText(th, fallback) {
    var text = th ? (th.textContent || "").replace(/\s+/g, " ").trim() : "";
    return text || fallback;
  }

  function belowLabel(headers) {
    var last = headers[headers.length - 1];
    if (!last || last.classList.contains("trend-col")) return "";
    var trend = null;
    for (var i = 0; i < headers.length; i++) {
      if (headers[i].classList.contains("trend-col")) trend = headers[i];
    }
    if (trend) return headerText(trend, "");
    return headerText(last, "");
  }

  function packHeader(table) {
    var headers = headerCells(table);
    var cur = table.querySelector("thead th.year-cur");
    var prev = table.querySelector("thead th.year-prev");
    if (!cur || headers.length < 4) return;
    if (!cur.dataset.origHtml) cur.dataset.origHtml = cur.innerHTML;
    var below = belowLabel(headers);
    cur.innerHTML =
      '<span class="metric-head">' +
      '<span class="metric-head-row">' +
      '<span class="metric-head-cur">2026</span>' +
      '<span class="metric-head-prev">' + esc(headerText(prev, "2025")) + "</span>" +
      "</span>" +
      (below ? '<span class="metric-head-below">' + esc(below) + "</span>" : "") +
      "</span>";
    headers.forEach(function (th, i) {
      if (i >= 3) th.classList.add("is-merged-away");
    });
  }

  function unpackHeader(table) {
    var cur = table.querySelector("thead th.year-cur");
    if (cur && cur.dataset.origHtml) {
      cur.innerHTML = cur.dataset.origHtml;
    }
    headerCells(table).forEach(function (th) {
      th.classList.remove("is-merged-away");
    });
  }

  function bridgeTip(primary) {
    if (!primary || primary.dataset.tipBridge === "1") return;
    var trend = primary.querySelector(".metric-trend.has-div-tip");
    if (!trend) return;
    primary.dataset.tipBridge = "1";
    primary.classList.add("has-div-tip");
    primary._tipEnter = function () {
      trend.dispatchEvent(new Event("mouseenter"));
    };
    primary._tipLeave = function () {
      trend.dispatchEvent(new Event("mouseleave"));
    };
    primary.addEventListener("mouseenter", primary._tipEnter);
    primary.addEventListener("mouseleave", primary._tipLeave);
  }

  function unbridgeTip(primary) {
    if (!primary || primary.dataset.tipBridge !== "1") return;
    primary.removeEventListener("mouseenter", primary._tipEnter);
    primary.removeEventListener("mouseleave", primary._tipLeave);
    delete primary._tipEnter;
    delete primary._tipLeave;
    delete primary.dataset.tipBridge;
    if (!primary.querySelector(".metric-trend.has-div-tip")) {
      primary.classList.remove("has-div-tip");
    }
  }

  function takeNodes(from, to, home) {
    while (from.firstChild) {
      var node = from.firstChild;
      if (node.nodeType === 1 && home != null) node.dataset.metricHome = String(home);
      to.appendChild(node);
    }
  }

  function restoreNode(node, cells, primary) {
    var home = node.nodeType === 1 ? parseInt(node.dataset.metricHome || "0", 10) : 0;
    if (node.nodeType === 1) delete node.dataset.metricHome;
    if (!cells[home]) home = 0;
    (home === 0 ? primary : cells[home]).appendChild(node);
  }

  function packRow(tr) {
    if (tr.dataset.metricStacked === "1") {
      bridgeTip(tr.querySelector("td.metric-cell--primary"));
      return;
    }
    var cells = metricCells(tr);
    if (cells.length < 2) return;
    var primary = cells[0];
    var combo = document.createElement("span");
    combo.className = "metric-combo";
    var pair = document.createElement("span");
    pair.className = "metric-pair";
    takeNodes(primary, pair, null);
    takeNodes(cells[1], pair, 1);
    cells[1].classList.add("is-merged-away");
    combo.appendChild(pair);
    for (var i = 2; i < cells.length; i++) {
      takeNodes(cells[i], combo, i);
      cells[i].classList.add("is-merged-away");
    }
    primary.appendChild(combo);
    primary.classList.add("metric-cell--primary");
    tr.dataset.metricStacked = "1";
    bridgeTip(primary);
  }

  function unpackRow(tr) {
    if (tr.dataset.metricStacked !== "1") return;
    var cells = metricCells(tr);
    var primary = cells[0];
    var combo = primary.querySelector(".metric-combo");
    var pair = combo ? combo.querySelector(".metric-pair") : null;
    if (pair) {
      while (pair.firstChild) restoreNode(pair.firstChild, cells, primary);
    }
    if (combo) {
      while (combo.firstChild) {
        var node = combo.firstChild;
        if (node === pair) {
          combo.removeChild(pair);
          continue;
        }
        restoreNode(node, cells, primary);
      }
      combo.remove();
    }
    cells.forEach(function (cell) {
      cell.classList.remove("is-merged-away");
    });
    unbridgeTip(primary);
    primary.classList.remove("metric-cell--primary");
    delete tr.dataset.metricStacked;
  }

  function apply() {
    var mobile = mq.matches;
    document.querySelectorAll("table.rank-table").forEach(function (table) {
      if (mobile) {
        table.classList.add("is-metric-stack");
        packHeader(table);
        table.querySelectorAll("tbody tr").forEach(packRow);
      } else {
        table.querySelectorAll("tbody tr").forEach(unpackRow);
        unpackHeader(table);
        table.classList.remove("is-metric-stack");
      }
    });
  }

  if (mq.addEventListener) mq.addEventListener("change", apply);
  else if (mq.addListener) mq.addListener(apply);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", apply);
  } else {
    apply();
  }

  window.setTimeout(apply, 0);
})();
