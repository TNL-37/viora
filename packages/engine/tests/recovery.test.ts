import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeHydrationAdherence,
  computeReadinessScore,
  computeSleepDebt,
  normalizeSleepSamples,
  normalizeWaterSamples,
} from "../src/index";

describe("sleep and water normalization", () => {
  it("sums split sleep on same day, averages quality, and filters invalid entries", () => {
    const rows = normalizeSleepSamples([
      { date: "2026-12-20", hours: 6.5, quality: 4 },
      { date: "2026-12-20", hours: 1.0, quality: 2 },
      { date: "2026-12-19", hours: 7.5 },
      { date: "2026-12-21", hours: 0, quality: 3 },
      { date: "2026-12-22", hours: 25, quality: 5 },
      { date: "bad-date", hours: 7 },
    ]);
    assert.deepEqual(rows, [
      { date: "2026-12-19", hours: 7.5, quality: null },
      { date: "2026-12-20", hours: 7.5, quality: 3 },
    ]);
  });

  it("sums multiple hydration logs per day and filters invalid values", () => {
    const rows = normalizeWaterSamples([
      { date: "2026-12-20", ml: 500 },
      { date: "2026-12-20", ml: 750 },
      { date: "2026-12-19", ml: 2200 },
      { date: "2026-12-21", ml: -100 },
      { date: "2026-12-22", ml: 25000 },
    ]);
    assert.deepEqual(rows, [
      { date: "2026-12-19", ml: 2200 },
      { date: "2026-12-20", ml: 1250 },
    ]);
  });
});

describe("sleep debt and hydration adherence", () => {
  it("computes 7-day sleep debt and balance accurately", () => {
    const result = computeSleepDebt(
      [
        { date: "2026-12-19", hours: 6.5, quality: 3 },
        { date: "2026-12-20", hours: 7.0, quality: 4 },
        { date: "2026-12-21", hours: 6.0, quality: 2 },
        { date: "2026-12-22", hours: 8.5, quality: 5 },
        { date: "2026-12-23", hours: 7.5, quality: 4 },
        { date: "2026-12-24", hours: 5.5, quality: 2 },
        { date: "2026-12-25", hours: 7.0, quality: 4 },
      ],
      8,
    );
    assert.ok(result !== null);
    assert.equal(result.loggedDays, 7);
    assert.equal(result.daysMetTarget, 1);
    assert.equal(result.avgSleepHours, 6.86);
    assert.equal(result.sleepDebtHours, 8.5);
    assert.equal(result.netSleepBalanceHours, -8.0);
    assert.equal(result.windowStartDate, "2026-12-19");
    assert.equal(result.windowEndDate, "2026-12-25");
    assert.ok(result.avgSleepQuality !== null && Math.abs(result.avgSleepQuality - 3.43) < 0.01);

    assert.equal(computeSleepDebt([], 8), null);
    assert.equal(computeSleepDebt([{ date: "2026-12-25", hours: 7 }], 0), null);
  });

  it("computes hydration adherence over an inclusive UTC window", () => {
    const result = computeHydrationAdherence(
      [
        { date: "2026-12-10", ml: 1000 }, // outside 7-day window
        { date: "2026-12-23", ml: 1200 },
        { date: "2026-12-23", ml: 1800 }, // 3000 total
        { date: "2026-12-24", ml: 2000 },
        { date: "2026-12-25", ml: 2500 },
      ],
      2500,
    );
    assert.ok(result !== null);
    assert.equal(result.loggedDays, 3);
    assert.equal(result.daysMetTarget, 2);
    assert.equal(result.avgDailyMl, 2500);
    assert.equal(result.avgCompletionPct, 100);
    assert.equal(result.avgAdherenceRatio, 1);
    assert.equal(result.windowStartDate, "2026-12-19");
    assert.equal(result.windowEndDate, "2026-12-25");
  });
});

describe("readiness score", () => {
  it("maps peak, good, moderate, and low check-ins to training tiers", () => {
    const peak = computeReadinessScore({
      sleepHours: 8,
      sleepQuality: 5,
      soreness: 1,
      stress: 1,
      waterMl: 2500,
      energy: 5,
      sleepDebtHours: 0,
    });
    assert.ok(peak !== null);
    assert.equal(peak.score, 100);
    assert.equal(peak.tier, "PEAK");
    assert.equal(peak.recommendation, "PUSH");

    const good = computeReadinessScore({
      sleepHours: 7,
      sleepQuality: 4,
      soreness: 3,
      stress: 3,
      waterMl: 2250,
      energy: 4,
    });
    assert.ok(good !== null);
    assert.equal(good.score, 71);
    assert.equal(good.tier, "GOOD");
    assert.equal(good.recommendation, "NORMAL");

    const moderate = computeReadinessScore({
      sleepHours: 6.5,
      sleepQuality: 3,
      soreness: 3,
      stress: 3,
      waterMl: 2000,
      energy: 3,
    });
    assert.ok(moderate !== null);
    assert.equal(moderate.score, 60);
    assert.equal(moderate.tier, "MODERATE");
    assert.equal(moderate.recommendation, "REDUCE_VOLUME");

    const lowPartial = computeReadinessScore({
      sleepHours: 5,
      soreness: 4,
      stress: 5,
      sleepDebtHours: 6,
    });
    assert.ok(lowPartial !== null);
    assert.equal(lowPartial.sleepDebtPenalty, 12);
    assert.equal(lowPartial.score, 15);
    assert.equal(lowPartial.tier, "LOW");
    assert.equal(lowPartial.recommendation, "RECOVERY");
    assert.deepEqual(lowPartial.availableComponents, [
      "sleepDuration",
      "soreness",
      "stress",
    ]);

    assert.equal(computeReadinessScore({}), null);
  });
});
