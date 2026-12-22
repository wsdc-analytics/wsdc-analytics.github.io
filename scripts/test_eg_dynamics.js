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
assert.ok(
  seriesEvt.editions.every(function (e) { return e.edition != null && e.edition >= 1; }),
  "event edition series keeps full-history ordinals"
);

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

// Open-year period compare unlocks from September (KPI/event/edition stay live).
assert.strictEqual(EG.PERIOD_COMPARE_MIN_MONTH, 9, "unlock month");
assert.strictEqual(EG.periodCompareReady(2025, "2026-03"), true, "closed To always ready");
assert.strictEqual(EG.periodCompareReady(2026, "2026-03"), false, "Mar YTD locked");
assert.strictEqual(EG.periodCompareReady(2026, "2026-08"), false, "Aug YTD locked");
assert.strictEqual(EG.periodCompareReady(2026, "2026-09"), true, "Sep YTD ready");
assert.strictEqual(EG.periodCompareReady(2026, "2026-12"), true, "Dec YTD ready");

// lineChartModel keys by year string — duplicate years collapse (regression guard).
var collapsed = EG.lineChartModel([{
  key: "e", label: "E", color: "#000",
  points: [{ year: "2019", entries: 216 }, { year: "2019", entries: 220 }]
}], { metric: "entries", years: ["2019", "2019"] });
assert.strictEqual(collapsed.lines[0].points.length, 1, "same year key collapses");
var uniqueAxis = EG.lineChartModel([{
  key: "e", label: "E", color: "#000",
  points: [
    { year: "Jan 2019", entries: 216 },
    { year: "Dec 2019", entries: 220 }
  ]
}], { metric: "entries", years: ["Jan 2019", "Dec 2019"] });
assert.strictEqual(uniqueAxis.lines[0].points.length, 2, "month labels keep both points");
assert.strictEqual(uniqueAxis.lines[0].byYear["Jan 2019"].v, 216);
assert.strictEqual(uniqueAxis.lines[0].byYear["Dec 2019"].v, 220);

// Driver breakdown — Germany 2018–2026 YTD checkpoints
var deRange = { from: 2018, to: 2026 };
var de = EG.driverBreakdown(editions, { country: "Germany" }, deRange, through);
assert.strictEqual(de.period.net, de.period.end - de.period.start, "period net == end-start");
assert.strictEqual(
  de.period.parts.ex + de.period.parts.nw + de.period.parts.rt + de.period.parts.gn,
  de.period.net,
  "period parts sum to net"
);
// Checkpoint values follow the current event_growth.json cut (data_through).
assert.strictEqual(de.period.parts.ex, 682, "Germany period existing");
assert.strictEqual(de.period.parts.nw + de.period.parts.rt, 2725, "Germany period new+returning");
assert.strictEqual(de.period.parts.gn, -304, "Germany period gone");
var y2022 = de.yearly.find(function (y) { return y.year === 2022; });
assert.ok(y2022 && y2022.parts.rt === 1356, "Germany 2022 returning");
var y2025 = de.yearly.find(function (y) { return y.year === 2025; });
assert.ok(y2025 && y2025.parts.nw === 1299, "Germany 2025 new");
var y2026 = de.yearly.find(function (y) { return y.year === 2026; });
assert.ok(y2026, "Germany 2026 yearly");
assert.strictEqual(y2026.parts.ex, -108, "Germany 2026 existing");
assert.strictEqual(y2026.parts.nw, 1110, "Germany 2026 new");
assert.strictEqual(y2026.parts.gn, 0, "Germany 2026 gone");

var munichSeries = EG.seriesByYear(
  editions, { country: "Germany", city: "Munich" }, deRange, through
);
// eventsRelevant is legacy (UI always shows Events chart); keep shape checks.
assert.strictEqual(EG.eventsRelevant(munichSeries), false, "Munich max events/year ≤ 2");
var gerSeries = EG.seriesByYear(editions, { country: "Germany" }, deRange, through);
assert.strictEqual(EG.eventsRelevant(gerSeries), true, "Germany max events/year > 2");
var stockholmSeries = EG.seriesByYear(
  editions, { country: "Sweden", city: "Stockholm" }, deRange, through
);
assert.strictEqual(EG.eventsRelevant(stockholmSeries), true, "Stockholm max events/year > 2");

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
  !(bavFlags["2026-09"] || []).some(function (f) { return f.id === "venue_move"; }),
  "Bavarian Open 2026: Alte Kongresshalle ≡ Alte Kongresshalle, Munich"
);
// Division drops collapse to one cause flag (detail lists divisions).
var dropFlags = EG.editionFlags(
  { start: "2025-09-01" },
  { start: "2024-09-01" },
  {
    counts: {
      Newcomer: { Leader: 2, Follower: 2 },
      Novice: { Leader: 2, Follower: 2 },
      Intermediate: { Leader: 10, Follower: 10 }
    }
  },
  {
    counts: {
      Newcomer: { Leader: 20, Follower: 20 },
      Novice: { Leader: 18, Follower: 18 },
      Intermediate: { Leader: 10, Follower: 10 }
    }
  }
);
var drops = dropFlags.filter(function (f) {
  return f.id === "div_drop" || String(f.id).indexOf("div_drop_") === 0;
});
assert.strictEqual(drops.length, 1, "one Division drop flag for multi-div drops");
assert.ok(/Newcomer/.test(drops[0].detail) && /Novice/.test(drops[0].detail),
  "drop detail lists divisions");
assert.ok(
  (bavFlags["2023-09"] || []).some(function (f) { return f.id === "concurrent"; }),
  "Bavarian Open 2023 concurrent"
);
// Same coords + cosmetic hotel suffix must not flag; far move still does.
var sameSpot = EG.editionFlags(
  { lat: 48.13, lon: 11.54, hotel: "Alte Kongresshalle, Munich", start: "2026-09-01" },
  { lat: 48.13, lon: 11.54, hotel: "Alte Kongresshalle", start: "2025-09-01" },
  null, null
);
assert.ok(
  !sameSpot.some(function (f) { return f.id === "venue_move"; }),
  "cosmetic hotel suffix is not a venue move"
);
var lastBav = bavSeries.editions[bavSeries.editions.length - 1];
var prevBav = bavSeries.editions[bavSeries.editions.length - 2];
assert.ok(lastBav && prevBav, "Bavarian has prior edition");
assert.strictEqual(
  lastBav.deltaFromPrev, lastBav.entries - prevBav.entries,
  "event Δ vs prior edition"
);
assert.strictEqual(lastBav.partial, false, "event editions are not YTD");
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
assert.strictEqual(EG.periodChange(newSeries).abs, 20, "Δ first→last active");
assert.strictEqual(EG.periodChange(newSeries).mode, "endpoints");
assert.strictEqual(EG.periodChange(newSeries).startYear, 2024);
assert.strictEqual(EG.periodChange(newSeries).endYear, 2025);
var oldSeries = [
  { year: 2018, entries: 50, missing: false },
  { year: 2025, entries: 80, missing: false }
];
assert.strictEqual(EG.periodChange(oldSeries).isNew, false, "present in start year not New");

// Δ uses first→last in selected window (including open YTD end).
var withYtd = [
  { year: 2023, entries: 100, missing: false, partial: false },
  { year: 2024, entries: 110, missing: false, partial: false },
  { year: 2025, entries: 130, missing: false, partial: false },
  { year: 2026, entries: 40, missing: false, partial: true }
];
var ytdPc = EG.periodChange(withYtd);
assert.strictEqual(ytdPc.mode, "endpoints");
assert.strictEqual(ytdPc.abs, -60, "2026YTD−2023");
assert.strictEqual(ytdPc.startYear, 2023);
assert.strictEqual(ytdPc.endYear, 2026);

// Geo grain: Δ and What drove it share the selected From→To window
var deBd = EG.breakdown(
  editions, { country: "Germany" }, "city",
  { from: 2018, to: 2026 }, through, 50
);
var dePc = EG.periodChange(deBd.total);
assert.strictEqual(dePc.mode, "endpoints");
assert.strictEqual(dePc.startYear, 2018);
assert.strictEqual(dePc.endYear, 2026);
var deDrv = EG.driverBreakdown(
  editions, { country: "Germany" }, { from: 2018, to: 2026 }, through
);
assert.strictEqual(deDrv.period.startYear, 2018);
assert.strictEqual(deDrv.period.endYear, 2026);
assert.strictEqual(deDrv.period.net, dePc.abs, "Germany drivers net matches Δ");

// Event grain: Δ is first→last *active*; drivers period still uses From→To
var bdEvt = EG.breakdown(
  editions, { continent: "Europe" }, "event",
  { from: 2018, to: 2026 }, through, 80
);
var swingside = bdEvt.rows.find(function (r) {
  return String(r.label).indexOf("Swingside Invitational") >= 0;
});
assert.ok(swingside, "Swingside Invitational in Europe event breakdown");
assert.strictEqual(swingside.change.mode, "endpoints");
assert.strictEqual(
  swingside.drivers.period.startYear, 2018,
  "event What drove it uses selected From"
);
assert.strictEqual(swingside.drivers.period.endYear, 2026);

// Absent (not paused/ended): held in period, missing from end year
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
assert.strictEqual(municorn.status, "absent", "not held in end year → absent (not paused/ended)");

var worldParts = EG.driverBreakdown(editions, {}, { from: 2018, to: 2026 }, through);
assert.strictEqual(
  worldParts.period.parts.ex + worldParts.period.parts.nw +
    worldParts.period.parts.rt + worldParts.period.parts.gn,
  worldParts.period.net,
  "World period drivers sum to net"
);
// Rebranded series: Dynamics event grain uses the latest title in the period
var swedenEvt = EG.breakdown(
  editions, { country: "Sweden" }, "event",
  { from: 2018, to: 2026 }, through, 50
);
var uptown = swedenEvt.rows.find(function (r) {
  return String(r.key) === "264";
});
assert.ok(uptown, "event 264 in Sweden event breakdown");
assert.strictEqual(uptown.label, "UpTown Swing", "series label is latest name");
assert.strictEqual(uptown.firstYear, 2019, "UpTown first year is the reset series start");

var madjam = EG.breakdown(
  editions, {}, "event", { from: 2018, to: 2026 }, through, 500
).rows.find(function (r) { return String(r.key) === "92"; });
assert.ok(madjam, "MADjam in world event breakdown");
assert.strictEqual(madjam.firstYear, 2004, "MADjam first year uses full history, not 2018");
assert.strictEqual(madjam.nEditions, 7, "MADjam editions column counts results in the window");
var madjamSeries = EG.eventEditionSeries(editions, 92, { from: 2018, to: 2026 }, through);
var madjam2026 = madjamSeries.editions.find(function (e) { return Number(e.year) === 2026; });
assert.ok(madjam2026 && madjam2026.edition === 21, "MADjam 2026 keeps edition #21");
assert.strictEqual(madjam2026.series_first_year, 2004);

var worldHist = EG.driverBreakdown(editions, {}, { from: 2018, to: 2026 }, through);
assert.ok(
  worldHist.period.nReturning > 0,
  "2018–2026 returning events exist once pre-2018 history is counted"
);
var tulsa2019 = worldHist.yearly.find(function (y) { return y.year === 2019; });
assert.ok(tulsa2019, "world yearly drivers include 2019");
assert.ok(tulsa2019.parts.rt > 0, "2019 returning includes series that began before 2018");
var swingvester = EG.breakdown(
  editions, {}, "event", { from: 2018, to: 2026 }, through, 500
).rows.find(function (r) { return String(r.key) === "289"; });
assert.ok(swingvester, "SwingVester in world event breakdown");
assert.strictEqual(
  swingvester.firstYear, 2018,
  "New Year event first year follows event_year, not December start_date"
);
assert.ok(
  swedenEvt.rows.every(function (r) {
    return String(r.label).indexOf("Swedish Swing Summer Camp") < 0;
  }),
  "Swedish Swing Summer Camp must not appear as a 2018–2026 series label"
);

var sweden2018 = EG.breakdown(
  editions, { country: "Sweden" }, "event",
  { from: 2018, to: 2018 }, through, 50
);
var swedish2018 = sweden2018.rows.find(function (r) {
  return String(r.key) === "264";
});
assert.ok(swedish2018, "event 264 held in 2018");
assert.strictEqual(
  swedish2018.label, "Swedish Swing Summer Camp",
  "single-year 2018 keeps the historical edition title"
);

var swedenPeriod = EG.eventsInPeriod(
  editions, { country: "Sweden" }, { from: 2018, to: 2026 }, through
);
var uptownPeriod = swedenPeriod.find(function (e) {
  return String(e.key) === "264";
});
assert.ok(uptownPeriod, "event 264 in Sweden events-in-period");
assert.strictEqual(uptownPeriod.name, "UpTown Swing");
assert.strictEqual(
  EG.seriesDisplayName(
    editions.filter(function (e) { return Number(e.event_id) === 264; }),
    264
  ),
  "UpTown Swing"
);

// Latest-by-date must win even if the array is newest-first
var reversed264 = editions.filter(function (e) {
  return Number(e.event_id) === 264;
}).slice().reverse();
var revBd = EG.breakdown(
  reversed264, {}, "event", { from: 2018, to: 2026 }, through, 10
);
assert.strictEqual(revBd.rows[0].label, "UpTown Swing");
var revPeriod = EG.eventsInPeriod(
  reversed264, {}, { from: 2018, to: 2026 }, through
);
assert.strictEqual(revPeriod[0].name, "UpTown Swing");

console.log("eg_dynamics review fixes OK");
