import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MS_PER_DAY,
  estimateAdaptiveTdee,
  normalizeCalorieSamples,
  toIsoDateKey,
  type CalorieSample,
  type WeightSample,
} from "../src/index";

function makeSeries(
  startIso: string,
  days: number,
  fn: (dayOffset: number, dateIso: string) => { weightKg: number; calories: number },
): { weights: WeightSample[]; calories: CalorieSample[] } {
  const startMs = Date.parse(`${startIso}T00:00:00Z`);
  const weights: WeightSample[] = [];
  const calories: CalorieSample[] = [];
  for (let i = 0; i < days; i++) {
    const dateIso = toIsoDateKey(new Date(startMs + i * MS_PER_DAY));
    const entry = fn(i, dateIso);
    weights.push({ date: dateIso, weightKg: entry.weightKg });
    calories.push({ date: dateIso, calories: entry.calories });
  }
  return { weights, calories };
}

describe("calorie normalization", () => {
  it("drops invalid/partial days, averages duplicate dates, and sorts ascending", () => {
    const normalized = normalizeCalorieSamples([
      { date: "2026-12-03", calories: 2200 },
      { date: "2026-12-01", calories: 2000 },
      { date: "2026-12-01", calories: 2100 },
      { date: "2026-12-02", calories: 250 },
      { date: "2026-12-04", calories: 25000 },
      { date: "bad-date", calories: 2000 },
    ]);
    assert.deepEqual(normalized, [
      { date: "2026-12-01", calories: 2050 },
      { date: "2026-12-03", calories: 2200 },
    ]);
  });
});

describe("estimateAdaptiveTdee", () => {
  it("falls back to baseline when logged data is insufficient", () => {
    const { weights, calories } = makeSeries("2026-12-01", 3, (i) => ({
      weightKg: 75 - i * 0.1,
      calories: 2000,
    }));
    const result = estimateAdaptiveTdee({
      weightSamples: weights,
      calorieSamples: calories,
      baselineTdee: 2500,
      sex: "MALE",
      goal: "CUT",
      weeklyRateKg: 0.5,
      isMinor: false,
    });
    assert.ok(result !== null);
    assert.equal(result.confidenceTier, "NONE");
    assert.equal(result.observedTdee, null);
    assert.equal(result.estimatedTdee, 2500);
    assert.equal(result.adaptiveWeight, 0);
    assert.equal(result.recommendedCalories, 1950);
    assert.ok(result.notes.length >= 2);
  });

  it("recovers true maintenance TDEE with HIGH confidence from steady data", () => {
    const { weights, calories } = makeSeries("2026-12-01", 28, () => ({
      weightKg: 75,
      calories: 2800,
    }));
    const result = estimateAdaptiveTdee({
      weightSamples: weights,
      calorieSamples: calories,
      baselineTdee: 2500,
      sex: "MALE",
      goal: "MAINTAIN",
      weeklyRateKg: 0,
      isMinor: false,
    });
    assert.ok(result !== null);
    assert.equal(result.confidenceTier, "HIGH");
    assert.equal(result.confidence, 1);
    assert.equal(result.adaptiveWeight, 1);
    assert.equal(result.observedTdee, 2800);
    assert.equal(result.estimatedTdee, 2800);
    assert.equal(result.slopeKgPerWeek, 0);
    assert.equal(result.recommendedCalories, 2800);
    assert.ok(result.macros !== null);
  });

  it("recovers true cut TDEE after EWMA warm-up settles on linear weight loss", () => {
    const dailyRateKg = -0.5 / 7;
    const { weights, calories } = makeSeries("2026-10-01", 80, (i) => ({
      weightKg: 82 + dailyRateKg * i,
      calories: 2150,
    }));
    const result = estimateAdaptiveTdee({
      weightSamples: weights,
      calorieSamples: calories,
      baselineTdee: 2500,
      sex: "MALE",
      goal: "CUT",
      weeklyRateKg: 0.5,
      isMinor: false,
      windowDays: 28,
    });
    assert.ok(result !== null);
    assert.equal(result.confidenceTier, "HIGH");
    // Tiny residual EWMA warm-up tail (0.9^52 ~= 0.004) yields ~-0.499 kg/week
    assert.ok(
      result.slopeKgPerWeek !== null &&
        Math.abs(result.slopeKgPerWeek + 0.5) <= 0.002,
    );
    assert.ok(
      result.observedTdee !== null && Math.abs(result.observedTdee - 2700) <= 5,
    );
    assert.ok(Math.abs(result.estimatedTdee - 2700) <= 5);
  });

  it("applies Bayesian shrinkage on short 1-week data (LOW confidence)", () => {
    const { weights, calories } = makeSeries("2026-12-01", 8, () => ({
      weightKg: 75,
      calories: 2900,
    }));
    const result = estimateAdaptiveTdee({
      weightSamples: weights,
      calorieSamples: calories,
      baselineTdee: 2500,
      sex: "MALE",
      goal: "MAINTAIN",
      weeklyRateKg: 0,
      isMinor: false,
    });
    assert.ok(result !== null);
    assert.equal(result.confidenceTier, "LOW");
    assert.equal(result.observedTdee, 2900);
    assert.ok(result.estimatedTdee > 2500 && result.estimatedTdee < 2900);
    assert.ok(result.adaptiveWeight > 0 && result.adaptiveWeight < 0.5);
  });

  it("clamps implausible observed TDEE and honors step clamp without breaking floors", () => {
    // Wild drop (0.8 kg/day): default EWMA outlier clamp already absorbs it below maxPlausible
    const crazy = makeSeries("2026-12-01", 21, (i) => ({
      weightKg: 80 - i * 0.8,
      calories: 2000,
    }));
    const outlierAbsorbed = estimateAdaptiveTdee({
      weightSamples: crazy.weights,
      calorieSamples: crazy.calories,
      baselineTdee: 2500,
      sex: "MALE",
      goal: "MAINTAIN",
      weeklyRateKg: 0,
      isMinor: false,
    });
    assert.ok(outlierAbsorbed !== null);
    assert.equal(outlierAbsorbed.wasObservedTdeeClamped, false);
    assert.ok(
      outlierAbsorbed.observedTdee !== null &&
        outlierAbsorbed.observedTdee < 4375,
    );

    // With a wider outlier threshold, the upper plausible TDEE clamp triggers
    const clampedHigh = estimateAdaptiveTdee({
      weightSamples: crazy.weights,
      calorieSamples: crazy.calories,
      baselineTdee: 2500,
      sex: "MALE",
      goal: "MAINTAIN",
      weeklyRateKg: 0,
      isMinor: false,
      outlierThresholdKg: 10,
    });
    assert.ok(clampedHigh !== null);
    assert.equal(clampedHigh.wasObservedTdeeClamped, true);
    assert.equal(clampedHigh.observedTdee, 4375);

    // Sustained ultra-low intake at flat weight triggers the lower plausible TDEE clamp
    const lowCal = makeSeries("2026-12-01", 21, () => ({
      weightKg: 75,
      calories: 600,
    }));
    const clampedLow = estimateAdaptiveTdee({
      weightSamples: lowCal.weights,
      calorieSamples: lowCal.calories,
      baselineTdee: 2500,
      sex: "MALE",
      goal: "MAINTAIN",
      weeklyRateKg: 0,
      isMinor: false,
    });
    assert.ok(clampedLow !== null);
    assert.equal(clampedLow.wasObservedTdeeClamped, true);
    assert.equal(clampedLow.observedTdee, 1250);

    const steady = makeSeries("2026-12-01", 28, () => ({
      weightKg: 75,
      calories: 2400,
    }));
    const stepClamped = estimateAdaptiveTdee({
      weightSamples: steady.weights,
      calorieSamples: steady.calories,
      baselineTdee: 2400,
      sex: "MALE",
      goal: "CUT",
      weeklyRateKg: 0.5,
      isMinor: false,
      currentTargetCalories: 2200,
      maxStepAdjustmentKcal: 150,
    });
    assert.ok(stepClamped !== null);
    assert.equal(stepClamped.wasStepClamped, true);
    assert.equal(stepClamped.recommendedCalories, 2050);

    const floorBeatsStep = estimateAdaptiveTdee({
      weightSamples: steady.weights,
      calorieSamples: steady.calories,
      baselineTdee: 1700,
      sex: "MALE",
      goal: "CUT",
      weeklyRateKg: 0.5,
      isMinor: false,
      currentTargetCalories: 1200,
      maxStepAdjustmentKcal: 150,
    });
    assert.ok(floorBeatsStep !== null);
    assert.equal(floorBeatsStep.wasClampedToFloor, true);
    assert.equal(floorBeatsStep.recommendedCalories, 1500);
  });

  it("keeps under-18 users at maintenance without automated deficit", () => {
    const { weights, calories } = makeSeries("2026-12-01", 28, () => ({
      weightKg: 58,
      calories: 1950,
    }));
    const minorResult = estimateAdaptiveTdee({
      weightSamples: weights,
      calorieSamples: calories,
      baselineTdee: 1900,
      sex: "FEMALE",
      goal: "CUT",
      weeklyRateKg: 0.5,
      isMinor: true,
      currentTargetCalories: 1950,
    });
    assert.ok(minorResult !== null);
    assert.equal(minorResult.recommendedCalories, 1950);
    assert.equal(minorResult.wasClampedToFloor, true);
    assert.match(minorResult.safetyNote ?? "", /Under 18/);
  });
});
