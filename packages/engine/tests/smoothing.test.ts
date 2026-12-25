import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeWeightSlope,
  computeWeightTrend,
  detectWeightOutliers,
  filterSamplesInWindow,
  normalizeWeightSamples,
} from "../src/index";

describe("weight normalization and windowing", () => {
  it("drops invalid rows, sorts ascending, and averages duplicate dates", () => {
    const normalized = normalizeWeightSamples([
      { date: "2026-12-03", weightKg: 75 },
      { date: "2026-12-01", weightKg: 76 },
      { date: "2026-12-01", weightKg: 75.6 },
      { date: "not-a-date", weightKg: 70 },
      { date: "2026-12-02", weightKg: -5 },
    ]);
    assert.deepEqual(normalized, [
      { date: "2026-12-01", weightKg: 75.8 },
      { date: "2026-12-03", weightKg: 75 },
    ]);
  });

  it("filters samples to an inclusive UTC window", () => {
    const rows = [
      { date: "2026-12-07", weightKg: 76 },
      { date: "2026-12-08", weightKg: 75.8 },
      { date: "2026-12-14", weightKg: 75.1 },
      { date: "2026-12-15", weightKg: 75 },
    ];
    const window7 = filterSamplesInWindow(rows, "2026-12-14", 7);
    assert.deepEqual(
      window7.map((r) => r.date),
      ["2026-12-08", "2026-12-14"],
    );
  });
});

describe("gap-aware EWMA trend and outlier clamping", () => {
  it("keeps flat weights constant and scales alpha across missing days", () => {
    const flat = computeWeightTrend([
      { date: "2026-12-01", weightKg: 75 },
      { date: "2026-12-02", weightKg: 75 },
      { date: "2026-12-05", weightKg: 75 },
    ]);
    assert.ok(flat.every((p) => p.trendWeightKg === 75 && !p.isOutlier));

    const gapped = computeWeightTrend([
      { date: "2026-12-01", weightKg: 75 },
      { date: "2026-12-02", weightKg: 74 },
      { date: "2026-12-04", weightKg: 74 },
    ]);
    assert.equal(gapped.length, 3);
    assert.equal(gapped[0]?.daysSincePrev, null);
    assert.equal(gapped[1]?.daysSincePrev, 1);
    assert.equal(gapped[1]?.trendWeightKg, 74.9);
    // alpha_eff = 1 - 0.9^2 = 0.19 => 74.9 + 0.19 * (74 - 74.9) = 74.729
    assert.equal(gapped[2]?.daysSincePrev, 2);
    assert.equal(gapped[2]?.trendWeightKg, 74.73);
    assert.equal(gapped[2]?.deltaFromTrendKg, -0.73);
  });

  it("flags short-window spikes and clamps their pull on trend weight", () => {
    const samples = [
      { date: "2026-12-01", weightKg: 75 },
      { date: "2026-12-02", weightKg: 79.5 },
      { date: "2026-12-10", weightKg: 72 },
    ];
    const clamped = computeWeightTrend(samples);
    assert.equal(clamped[1]?.isOutlier, true);
    assert.equal(clamped[1]?.trendWeightKg, 75.2);
    // 8-day gap > default outlierMaxGapDays (3) => not flagged as outlier
    assert.equal(clamped[2]?.isOutlier, false);

    const unclamped = computeWeightTrend(samples, { clampOutliers: false });
    assert.equal(unclamped[1]?.isOutlier, true);
    assert.equal(unclamped[1]?.trendWeightKg, 75.45);

    const outliers = detectWeightOutliers(samples);
    assert.deepEqual(
      outliers.map((o) => o.date),
      ["2026-12-02"],
    );
  });
});

describe("linear regression weight slope", () => {
  it("recovers exact weekly rate across uneven day gaps", () => {
    const dailyRate = -0.5 / 7;
    const samples = [0, 2, 5, 7, 14].map((offset) => ({
      date: `2026-12-${String(1 + offset).padStart(2, "0")}`,
      weightKg: 80 + dailyRate * offset,
    }));
    const slope = computeWeightSlope(samples);
    assert.ok(slope !== null);
    assert.equal(slope.slopeKgPerWeek, -0.5);
    assert.equal(slope.interceptKg, 80);
    assert.equal(slope.rSquared, 1);
    assert.equal(slope.spanDays, 14);
    assert.equal(slope.sampleCount, 5);
  });

  it("handles flat weights and insufficient points cleanly", () => {
    const flat = computeWeightSlope([
      { date: "2026-12-01", weightKg: 75 },
      { date: "2026-12-08", weightKg: 75 },
    ]);
    assert.ok(flat !== null);
    assert.equal(flat.slopeKgPerWeek, 0);
    assert.equal(flat.rSquared, 1);

    assert.equal(computeWeightSlope([{ date: "2026-12-01", weightKg: 75 }]), null);
    assert.equal(
      computeWeightSlope([
        { date: "2026-12-01", weightKg: 75 },
        { date: "2026-12-01", weightKg: 75.5 },
      ]),
      null,
    );
  });
});
