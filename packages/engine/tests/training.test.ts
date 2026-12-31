import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeHardSetsCount,
  computeSessionVolumeKg,
  computeSetVolumeKg,
  computeWeeklyMuscleVolume,
  detectPersonalRecord,
  estimate1RmKg,
  recommendNextProgression,
  roundToIncrement,
} from "../src/training";

describe("1RM and volume math", () => {
  it("computes RIR-adjusted Epley 1RM and handles single/zero edges", () => {
    assert.equal(estimate1RmKg(100, 1, 0), 100);
    assert.equal(estimate1RmKg(0, 10, 0), 0);
    assert.equal(estimate1RmKg(100, 0, 2), 0);
    assert.equal(estimate1RmKg(60, 10, 0), 80);
    assert.equal(estimate1RmKg(60, 8, 2), 80);
  });

  it("excludes warmup and incomplete sets from volume and hard sets", () => {
    const sets = [
      { weightKg: 40, reps: 10, isWarmup: true, isCompleted: true },
      { weightKg: 60, reps: 8, isWarmup: false, isCompleted: true },
      { weightKg: 60, reps: 8, isWarmup: false, isCompleted: false },
      { weightKg: 60, reps: 10, isWarmup: false, isCompleted: true },
    ];
    assert.equal(computeSetVolumeKg(sets[0]!), 0);
    assert.equal(computeSetVolumeKg(sets[1]!), 480);
    assert.equal(computeSessionVolumeKg(sets), 1080);
    assert.equal(computeHardSetsCount(sets), 2);
  });

  it("rounds weights to equipment increment cleanly", () => {
    assert.equal(roundToIncrement(63, 2.5), 62.5);
    assert.equal(roundToIncrement(64, 2.5), 65);
    assert.equal(roundToIncrement(-5, 2.5), 0);
  });
});

describe("PR detection", () => {
  it("does not emit fake PRs on first-ever history and detects E1RM/WEIGHT/VOLUME later", () => {
    const baseline = detectPersonalRecord(
      { weightKg: 60, reps: 8, rir: 2 },
      { max1RmKg: 0, maxWeightKg: 0, maxVolumeKg: 0 },
    );
    assert.equal(baseline.isPr, false);
    assert.equal(baseline.estimated1RmKg, 80);

    const hit = detectPersonalRecord(
      { weightKg: 65, reps: 8, rir: 2 },
      { max1RmKg: 80, maxWeightKg: 60, maxVolumeKg: 480 },
    );
    assert.equal(hit.isPr, true);
    assert.deepEqual(hit.prTypes, ["E1RM", "WEIGHT", "VOLUME"]);

    const warmup = detectPersonalRecord(
      { weightKg: 80, reps: 10, isWarmup: true },
      { max1RmKg: 80, maxWeightKg: 60, maxVolumeKg: 480 },
    );
    assert.equal(warmup.isPr, false);
  });
});

describe("readiness-gated double progression", () => {
  it("handles baseline, weight jump, add reps, consolidate, and low-readiness deload", () => {
    const start = recommendNextProgression({
      lastWorkingSets: [],
      repMin: 8,
      repMax: 12,
      incrementKg: 2.5,
    });
    assert.equal(start.action, "START_BASELINE");

    const jump = recommendNextProgression({
      lastWorkingSets: [
        { weightKg: 60, reps: 12, rir: 2 },
        { weightKg: 60, reps: 12, rir: 1 },
      ],
      repMin: 8,
      repMax: 12,
      incrementKg: 2.5,
      readinessTier: "GOOD",
    });
    assert.equal(jump.action, "INCREASE_WEIGHT");
    assert.equal(jump.recommendedWeightKg, 62.5);
    assert.equal(jump.recommendedRepMin, 8);

    const addReps = recommendNextProgression({
      lastWorkingSets: [
        { weightKg: 60, reps: 10, rir: 2 },
        { weightKg: 60, reps: 9, rir: 2 },
      ],
      repMin: 8,
      repMax: 12,
      incrementKg: 2.5,
    });
    assert.equal(addReps.action, "ADD_REPS");
    assert.equal(addReps.recommendedWeightKg, 60);
    assert.equal(addReps.recommendedRepMin, 10);

    const consolidate = recommendNextProgression({
      lastWorkingSets: [
        { weightKg: 70, reps: 6, rir: 1 },
        { weightKg: 70, reps: 7, rir: 1 },
      ],
      repMin: 8,
      repMax: 12,
      incrementKg: 2.5,
    });
    assert.equal(consolidate.action, "CONSOLIDATE");

    const deload = recommendNextProgression({
      lastWorkingSets: [{ weightKg: 100, reps: 10, rir: 2 }],
      repMin: 8,
      repMax: 12,
      incrementKg: 2.5,
      readinessTier: "LOW",
    });
    assert.equal(deload.action, "DELOAD");
    assert.equal(deload.recommendedWeightKg, 90);
    assert.equal(deload.targetRir, 3);
  });

  it("progresses bodyweight reps beyond repMax without inventing load", () => {
    const bw = recommendNextProgression({
      lastWorkingSets: [{ weightKg: 0, reps: 12, rir: 2 }],
      repMin: 8,
      repMax: 12,
      incrementKg: 2.5,
      isBodyweight: true,
    });
    assert.equal(bw.action, "ADD_REPS");
    assert.equal(bw.recommendedRepMax, 13);
  });
});

describe("weekly muscle volume", () => {
  it("counts 1.0 primary and 0.5 secondary fractional sets", () => {
    const vol = computeWeeklyMuscleVolume([
      { primaryMuscle: "CHEST", secondaryMuscles: ["TRICEPS", "SHOULDERS"], hardSets: 4 },
      { primaryMuscle: "TRICEPS", secondaryMuscles: [], hardSets: 3 },
    ]);
    assert.equal(vol["CHEST"], 4);
    assert.equal(vol["TRICEPS"], 5);
    assert.equal(vol["SHOULDERS"], 2);
  });
});
