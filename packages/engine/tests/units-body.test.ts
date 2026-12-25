import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateAgeYears,
  cmToFtIn,
  cmToIn,
  computeBmi,
  computeBodyComposition,
  computeFfmi,
  computeHealthyWeightRangeKg,
  computeNavyBodyFatPct,
  computeWaistToHeightRatio,
  computeWaistToHipRatio,
  daysBetweenIsoDates,
  ftInToCm,
  getBmiCategory,
  inToCm,
  kgToLb,
  lbToKg,
  mlToOz,
  ozToMl,
  parseIsoDateKey,
  toIsoDateKey,
} from "../src/index";

describe("units and date helpers", () => {
  it("round-trips weight, length, and volume conversions", () => {
    assert.ok(Math.abs(lbToKg(kgToLb(75)) - 75) < 1e-9);
    assert.ok(Math.abs(inToCm(cmToIn(180)) - 180) < 1e-9);
    assert.ok(Math.abs(ozToMl(mlToOz(2500)) - 2500) < 1e-9);
  });

  it("handles feet/inches rounding carry from 12 inches to next foot", () => {
    assert.deepEqual(cmToFtIn(182.8), { feet: 6, inches: 0 });
    assert.ok(Math.abs(ftInToCm(5, 10) - 177.8) < 1e-9);
  });

  it("validates ISO date keys and calculates UTC ages accurately", () => {
    const ref = new Date("2026-12-25T12:00:00Z");
    assert.equal(calculateAgeYears("2000-12-25", ref), 26);
    assert.equal(calculateAgeYears("2000-12-26", ref), 25);
    assert.equal(calculateAgeYears("2026-02-30", ref), null);
    assert.equal(parseIsoDateKey("2024-02-29") !== null, true);
    assert.equal(toIsoDateKey(ref), "2026-12-25");
    assert.equal(daysBetweenIsoDates("2026-12-01", "2026-12-15"), 14);
  });
});

describe("body composition helpers", () => {
  it("computes BMI, categories, and healthy weight range", () => {
    const bmi = computeBmi(75, 175);
    assert.equal(bmi, 24.5);
    assert.equal(getBmiCategory(24.5), "NORMAL");
    assert.equal(getBmiCategory(24.5, true), "GROWTH_ADJUSTED");
    assert.equal(getBmiCategory(17.9), "UNDERWEIGHT");
    assert.equal(getBmiCategory(27.0), "OVERWEIGHT");
    assert.equal(getBmiCategory(31.2), "OBESE");
    assert.deepEqual(computeHealthyWeightRangeKg(175), {
      minKg: 56.7,
      maxKg: 76.3,
    });
  });

  it("computes U.S. Navy body fat % and rejects invalid inputs", () => {
    assert.equal(
      computeNavyBodyFatPct({
        sex: "MALE",
        heightCm: 178,
        waistCm: 85,
        neckCm: 38,
      }),
      16.4,
    );
    assert.equal(
      computeNavyBodyFatPct({
        sex: "FEMALE",
        heightCm: 165,
        waistCm: 72,
        neckCm: 32,
        hipCm: 96,
      }),
      26.4,
    );
    assert.equal(
      computeNavyBodyFatPct({
        sex: "OTHER",
        heightCm: 175,
        waistCm: 82,
        neckCm: 36,
      }),
      null,
    );
    assert.equal(
      computeNavyBodyFatPct({
        sex: "MALE",
        heightCm: 178,
        waistCm: 38,
        neckCm: 38,
      }),
      null,
    );
    assert.equal(
      computeNavyBodyFatPct({
        sex: "FEMALE",
        heightCm: 165,
        waistCm: 72,
        neckCm: 32,
      }),
      null,
    );
  });

  it("computes fat/lean mass, ratios, and FFMI", () => {
    assert.deepEqual(computeBodyComposition(80, 20), {
      fatMassKg: 16,
      leanMassKg: 64,
    });
    assert.equal(computeWaistToHeightRatio(85, 178), 0.48);
    assert.equal(computeWaistToHipRatio(72, 96), 0.75);
    assert.deepEqual(computeFfmi(80, 180, 15), {
      ffmi: 21,
      normalizedFfmi: 21,
    });
  });
});
