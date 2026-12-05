#!/usr/bin/env node
"use strict";

var path = require("path");
var fs = require("fs");
var assert = require("assert");
var EG = require("../static/js/eg_dynamics.js");

var root = path.join(__dirname, "..");
var growth = JSON.parse(
  fs.readFileSync(path.join(root, "static/data/event_growth.json"), "utf8")
);
var tiers = JSON.parse(
  fs.readFileSync(path.join(root, "static/data/event_tiers_by_year.json"), "utf8")
);

var editions = growth.editions;
var through = growth.data_through;
var range = { from: 2019, to: 2025 };

var world = EG.seriesByYear(editions, {}, range, through);
assert.strictEqual(world.length, 7, "world series years");
assert.ok(world.every(function (p) { return !p.partial; }), "full years only in range");

var avg = EG.periodAverages(world, { fullYearsOnly: true });
assert.ok(avg.entries > 0 && avg.events > 0 && avg.entriesPerEvent > 0);

var bd = EG.breakdown(editions, {}, "continent", range, through, 5);
var sumTop = bd.top.reduce(function (s, r) { return s + r.sumEntries; }, 0);
var sumOther = bd.other ? bd.other.sumEntries : 0;
var sumAll = bd.rows.reduce(function (s, r) { return s + r.sumEntries; }, 0);
assert.strictEqual(sumTop + sumOther, sumAll, "top+other == all");

var worldEntries = world.reduce(function (s, p) { return s + p.entries; }, 0);
assert.strictEqual(sumAll, worldEntries, "continent sum == world");

var partialRange = { from: 2024, to: 2026 };
var withPartial = EG.seriesByYear(editions, {}, partialRange, through);
assert.ok(withPartial.some(function (p) { return p.year === 2026 && p.partial; }));
var avgEx = EG.periodAverages(withPartial, { fullYearsOnly: true });
assert.strictEqual(avgEx.nYears, 2, "2026 excluded when fullYearsOnly");
var avgInc = EG.periodAverages(withPartial);
assert.strictEqual(avgInc.nYears, 3, "2026 YTD included in averages by default");

// y-axis always starts at zero
var chart = EG.lineChartModel([{
  key: "t",
  label: "Total",
  color: "#000",
  points: withPartial
}], { metric: "entries", years: withPartial.map(function (p) { return p.year; }) });
assert.strictEqual(chart.min, 0, "y-axis min is 0");
assert.ok(chart.lines[0].segs.every(function (s) {
  return s.pts && typeof s.partial === "boolean";
}), "segs are {pts, partial}");

var europe = EG.filterEditions(editions, { continent: "Europe" }, { from: 2024, to: 2024 });
assert.ok(europe.length > 0, "europe 2024");
var sample = europe[0];
var tiersSample = EG.findTiersRow(
  tiers.editions, sample.event_id, sample.year, sample.month
);
assert.ok(tiersSample, "tiers row for sample");
var conc = EG.concurrentEditions(
  Object.assign({}, sample, { end: tiersSample.end }),
  editions.map(function (e) {
    var tr = EG.findTiersRow(tiers.editions, e.event_id, e.year, e.month);
    return Object.assign({}, e, { end: tr ? tr.end : e.start });
  })
);
assert.ok(Array.isArray(conc), "concurrent returns array");

var seriesEvt = EG.eventEditionSeries(editions, sample.event_id, range, through);
assert.ok(seriesEvt.editions.length >= 1);

var prev = seriesEvt.editions.length > 1
  ? editions.find(function (e) {
      return Number(e.event_id) === Number(sample.event_id) &&
        Number(e.year) === Number(sample.prev && sample.prev.year);
    })
  : null;
var flags = EG.editionFlags(
  sample,
  prev,
  tiersSample,
  prev ? EG.findTiersRow(tiers.editions, prev.event_id, prev.year, prev.month) : null
);
assert.ok(Array.isArray(flags));

// clampPeriod: invert, out-of-range, nulls
var years = growth.years;
var c1 = EG.clampPeriod(2030, 2010, years);
assert.ok(c1.from <= c1.to, "clamp from<=to");
assert.ok(c1.from >= years[0] && c1.to <= years[years.length - 1], "clamp in years");
var c2 = EG.clampPeriod(null, null, years);
assert.deepStrictEqual(c2, { from: years[0], to: years[years.length - 1] });

// concurrent: known Europe weekend with overlaps
var allWithEnds = editions.map(function (e) {
  var tr = EG.findTiersRow(tiers.editions, e.event_id, e.year, e.month);
  return Object.assign({}, e, { end: tr ? tr.end : e.start });
});
var sea = allWithEnds.find(function (e) {
  return e.name && e.name.indexOf("Sea Sun and Swing") === 0 && e.year === 2024;
});
assert.ok(sea, "Sea Sun and Swing 2024 present");
var seaConc = EG.concurrentEditions(sea, allWithEnds);
assert.ok(seaConc.length >= 1, "Sea Sun has concurrent on continent");
assert.ok(seaConc.every(function (c) {
  return c.continent === sea.continent;
}), "concurrent same continent");

// editionFlags: synthetic venue move + hotel change
var fakePrev = {
  lat: 48.85, lon: 2.35, hotel: "Old Hotel", start: "2023-06-01"
};
var fakeCur = {
  lat: 45.46, lon: 9.19, hotel: "New Hotel", start: "2024-07-15",
  gap_flag: "after_1yr_break", continent: "Europe"
};
var synFlags = EG.editionFlags(fakeCur, fakePrev, null, null);
var ids = synFlags.map(function (f) { return f.id; });
assert.ok(ids.indexOf("venue_move") >= 0, "venue_move flag");
assert.ok(ids.indexOf("date_shift") >= 0, "date_shift flag");
assert.ok(ids.indexOf("gap") >= 0, "gap flag");

// Missing years gap: zero-event years are null, not 0.
var gapSeries = EG.seriesByYear(
  [
    { event_id: 1, year: 2020, competitors: 100, continent: "Asia", country: "Israel" },
    { event_id: 1, year: 2022, competitors: 80, continent: "Asia", country: "Israel" }
  ],
  { country: "Israel" },
  { from: 2020, to: 2022 },
  "2026-11"
);
assert.strictEqual(gapSeries[0].entries, 100);
assert.strictEqual(gapSeries[1].entries, null, "gap year is null");
assert.strictEqual(gapSeries[1].missing, true);
assert.strictEqual(gapSeries[2].entries, 80);
var gapModel = EG.lineChartModel([{
  key: "il",
  label: "Israel",
  color: "#000",
  points: gapSeries,
  avg: null
}], { metric: "entries", years: [2020, 2021, 2022] });
assert.strictEqual(gapModel.lines[0].segs.length, 2, "line breaks across missing year");

console.log("eg_dynamics smoke OK", {
  worldYears: world.length,
  continents: bd.rows.length,
  avgEntries: Math.round(avg.entries),
  concurrentSample: seaConc.length,
  clamp: c1,
  flagIds: ids,
  gapSegs: gapModel.lines[0].segs.length
});

// Driver breakdown — Germany 2018–2026 YTD checkpoints
var deRange = { from: 2018, to: 2026 };
var de = EG.driverBreakdown(editions, { country: "Germany" }, deRange, through);
assert.strictEqual(de.period.net, de.period.end - de.period.start, "period net == end-start");
assert.strictEqual(
  de.period.parts.ex + de.period.parts.nw + de.period.parts.rt + de.period.parts.gn,
  de.period.net,
  "period parts sum to net"
);
assert.strictEqual(de.period.parts.ex, 698, "Germany period existing");
assert.strictEqual(de.period.parts.nw + de.period.parts.rt, 2725, "Germany period new+returning");
assert.strictEqual(de.period.parts.gn, -492, "Germany period gone");
var y2022 = de.yearly.find(function (y) { return y.year === 2022; });
assert.ok(y2022 && y2022.parts.rt === 1356, "Germany 2022 returning");
var y2025 = de.yearly.find(function (y) { return y.year === 2025; });
assert.ok(y2025 && y2025.parts.nw === 1299, "Germany 2025 new");
var y2026 = de.yearly.find(function (y) { return y.year === 2026; });
assert.ok(y2026, "Germany 2026 yearly");
assert.strictEqual(y2026.parts.ex, -97, "Germany 2026 existing");
assert.strictEqual(y2026.parts.nw, 1110, "Germany 2026 new");
assert.strictEqual(y2026.parts.gn, -183, "Germany 2026 gone");

var munichSeries = EG.seriesByYear(
  editions, { country: "Germany", city: "Munich" }, deRange, through
);
assert.strictEqual(EG.eventsRelevant(munichSeries), false, "Munich events not relevant");
var gerSeries = EG.seriesByYear(editions, { country: "Germany" }, deRange, through);
assert.strictEqual(EG.eventsRelevant(gerSeries), true, "Germany events relevant");
var stockholmSeries = EG.seriesByYear(
  editions, { country: "Sweden", city: "Stockholm" }, deRange, through
);
assert.strictEqual(EG.eventsRelevant(stockholmSeries), true, "Stockholm events relevant");

var bdCity = EG.breakdown(
  editions, { country: "Germany" }, "city", deRange, through, 20
);
assert.ok(bdCity.rows[0].change, "breakdown rows have change");
assert.ok(
  bdCity.rows[0].change.abs >= bdCity.rows[bdCity.rows.length - 1].change.abs,
  "default sort by change desc"
);
console.log("eg_dynamics drivers OK");

// Event-view cause flags — Bavarian Open venue moves + Easter Swing date shift
var bavSeries = EG.eventEditionSeries(
  editions, 233, { from: 2018, to: 2026 }, through
);
assert.strictEqual(
  EG.editionMonthLabel(2025, 9),
  "Sep 2025",
  "edition month label"
);
var bavHistory = editions.filter(function (e) {
  return Number(e.event_id) === 233;
});
var bavFlags = EG.flagsByEditionKey(
  bavSeries.editions, bavHistory, editions, tiers.editions || tiers
);
assert.ok(
  (bavFlags["2023-09"] || []).some(function (f) { return f.id === "venue_move"; }),
  "Bavarian Open 2023 venue_move"
);
assert.ok(
  (bavFlags["2023-09"] || []).some(function (f) { return f.id === "concurrent"; }),
  "Bavarian Open 2023 concurrent"
);
var easterSeries = EG.eventEditionSeries(
  editions, 18, { from: 2018, to: 2026 }, through
);
var easterHistory = editions.filter(function (e) {
  return Number(e.event_id) === 18;
});
var easterFlags = EG.flagsByEditionKey(
  easterSeries.editions, easterHistory, editions, tiers.editions || tiers
);
assert.ok(
  (easterFlags["2019-04"] || []).some(function (f) { return f.id === "date_shift"; }),
  "Easter Swing 2019 date_shift"
);
console.log("eg_dynamics event flags OK");

// Selection helpers: focus + up to 4 compares
var sel = EG.normalizeCompareSelection("A", ["A", "B", "C", "D", "E", "F"], 4);
assert.strictEqual(sel.focus, "A");
assert.deepStrictEqual(sel.compare, ["B", "C", "D", "E"]);
assert.deepStrictEqual(sel.selected, ["A", "B", "C", "D", "E"]);
assert.strictEqual(sel.selected.length, 5, "focus + 4 compares");

// Yearly summary uses largest |driver|, not only New
var fakeYearly = [
  { year: 2020, partial: false, net: -100, parts: { ex: -20, nw: 0, rt: 0, gn: -80 } },
  { year: 2025, partial: false, net: 50, parts: { ex: 10, nw: 40, rt: 0, gn: 0 } }
];
var peak = EG.yearlyLargestDriver(fakeYearly);
assert.strictEqual(peak.year, 2020);
assert.strictEqual(peak.key, "gn");
assert.strictEqual(peak.value, -80);

// isNew = missing from range start year
var newSeries = [
  { year: 2018, entries: null, missing: true },
  { year: 2019, entries: null, missing: true },
  { year: 2024, entries: 100, missing: false },
  { year: 2025, entries: 120, missing: false }
];
assert.strictEqual(EG.periodChange(newSeries).isNew, true, "mid-period debut is New");
var oldSeries = [
  { year: 2018, entries: 50, missing: false },
  { year: 2025, entries: 80, missing: false }
];
assert.strictEqual(EG.periodChange(oldSeries).isNew, false, "present in start year not New");

// Open-year pause label for Events in period
var munichEvents = EG.eventsInPeriod(
  editions,
  { country: "Germany", city: "Munich" },
  { from: 2018, to: 2026 },
  through
);
var municorn = munichEvents.find(function (e) {
  return String(e.name).indexOf("Municorn") >= 0;
});
assert.ok(municorn, "Municorn in Munich events");
assert.strictEqual(municorn.status, "paused", "open year → paused not ended");

var worldParts = EG.driverBreakdown(editions, {}, { from: 2018, to: 2026 }, through);
assert.strictEqual(
  worldParts.period.parts.ex + worldParts.period.parts.nw +
    worldParts.period.parts.rt + worldParts.period.parts.gn,
  worldParts.period.net,
  "World period drivers sum to net"
);
console.log("eg_dynamics review fixes OK");
