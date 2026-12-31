import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildCsv,
  buildDateAxis,
  computeE1rmFromSet,
  computeSimpleEmaTrend,
  escapeCsvCell,
  parseAnalyticsRange,
} from "../src/lib/analytics";

test("analytics range parsing, date axis, EMA smoothing, and e1RM math", () => {
  assert.equal(parseAnalyticsRange("90"), 90);
  assert.equal(parseAnalyticsRange("bad"), 30);

  const axis = buildDateAxis("2026-12-31", 5);
  assert.equal(axis.length, 5);
  assert.equal(axis[0], "2026-12-27");
  assert.equal(axis[4], "2026-12-31");

  const ema = computeSimpleEmaTrend(
    [
      { date: "2026-12-01", weightKg: 80 },
      { date: "2026-12-02", weightKg: 78 },
    ],
    0.25,
  );
  assert.equal(ema.get("2026-12-01"), 80);
  assert.equal(ema.get("2026-12-02"), 79.5);

  assert.equal(computeE1rmFromSet(100, 1, null), 100);
  assert.equal(computeE1rmFromSet(100, 6, null), 120);
  assert.equal(computeE1rmFromSet(80, 10, 112.4), 112.4);
});

test("CSV escaping neutralizes spreadsheet formulas without quoting numbers", () => {
  assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
  assert.equal(escapeCsvCell(-2.5), "-2.5");
  assert.equal(escapeCsvCell('a,"b"'), '"a,""b"""');

  const csv = buildCsv(["name", "delta"], [["=bad", -1.2], ["ok", 3]]);
  assert.ok(csv.includes("'=bad,-1.2"));
  assert.ok(csv.includes("ok,3"));
});
