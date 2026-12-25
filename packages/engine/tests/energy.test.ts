import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeCalorieTarget,
  computeEnergyPlan,
  computeKatchMcArdleBmr,
  computeMacroTargets,
  computeMifflinStJeorBmr,
  computeSuggestedWaterMl,
  computeTdee,
  projectTargetTimeline,
} from "../src/index";

describe("BMR, TDEE, and hydration", () => {
  it("computes Mifflin-St Jeor and Katch-McArdle BMR accurately", () => {
    const maleBmr = computeMifflinStJeorBmr({
      weightKg: 75,
      heightCm: 175,
      ageYears: 26,
      sex: "MALE",
    });
    assert.equal(maleBmr, 1718.75);
    assert.equal(computeTdee(maleBmr!, "MODERATE"), 2664);

    const katchBmr = computeKatchMcArdleBmr(64);
    assert.ok(katchBmr !== null && Math.abs(katchBmr - 1752.4) < 1e-9);
    assert.equal(computeTdee(katchBmr!, "MODERATE"), 2716);

    assert.equal(computeKatchMcArdleBmr(0), null);
  });

  it("clamps suggested hydration and honors custom target", () => {
    assert.equal(computeSuggestedWaterMl(30), 1500);
    assert.equal(computeSuggestedWaterMl(75), 2650);
    assert.equal(computeSuggestedWaterMl(180), 5000);
    assert.equal(computeSuggestedWaterMl(75, 3200), 3200);
    assert.equal(computeSuggestedWaterMl(null), null);
  });
});

describe("calorie safety floors, macros, and timelines", () => {
  it("computes an adult cut plan matching onboarding math exactly", () => {
    const ref = new Date("2026-12-25T12:00:00Z");
    const plan = computeEnergyPlan({
      ageYears: 26,
      sex: "MALE",
      heightCm: 175,
      weightKg: 75,
      targetWeightKg: 70,
      activityLevel: "MODERATE",
      goal: "CUT",
      weeklyRateKg: 0.5,
      referenceDate: ref,
    });
    assert.ok(plan !== null);
    assert.equal(plan.bmr, 1719);
    assert.equal(plan.tdee, 2664);
    assert.equal(plan.targetCalories, 2110);
    assert.equal(plan.calorieMin, 2035);
    assert.equal(plan.calorieMax, 2185);
    assert.equal(plan.dailyDelta, -554);
    assert.equal(plan.wasClampedToFloor, false);
    assert.equal(plan.proteinG, 150);
    assert.equal(plan.fatG, 59);
    assert.equal(plan.carbsG, 245);
    assert.equal(plan.estimatedWeeks, 9.9);
    assert.equal(plan.estimatedTargetDate, "Mar 4, 2027");
    assert.equal(plan.directionWarning, null);
  });

  it("enforces adult sex-specific safety floors and aggressive cut warnings", () => {
    const maleFloor = computeCalorieTarget({
      tdee: 1724,
      sex: "MALE",
      goal: "CUT",
      weeklyRateKg: 1.0,
      isMinor: false,
    });
    assert.equal(maleFloor.targetCalories, 1500);
    assert.equal(maleFloor.wasClampedToFloor, true);
    assert.match(maleFloor.safetyNote ?? "", /1500/);

    const femaleFloor = computeCalorieTarget({
      tdee: 1406,
      sex: "FEMALE",
      goal: "CUT",
      weeklyRateKg: 1.0,
      isMinor: false,
    });
    assert.equal(femaleFloor.targetCalories, 1200);
    assert.equal(femaleFloor.wasClampedToFloor, true);

    const aggressive = computeCalorieTarget({
      tdee: 3364,
      sex: "MALE",
      goal: "CUT",
      weeklyRateKg: 1.2,
      isMinor: false,
    });
    assert.equal(aggressive.wasClampedToFloor, false);
    assert.match(aggressive.safetyNote ?? "", /aggressive/i);

    const otherMidpoint = computeCalorieTarget({
      tdee: 2100,
      sex: "OTHER",
      goal: "MAINTAIN",
      weeklyRateKg: 0,
      isMinor: false,
    });
    assert.match(otherMidpoint.safetyNote ?? "", /midpoint/i);
  });

  it("pauses automated deficits for users under 18", () => {
    const plan = computeEnergyPlan({
      ageYears: 16,
      sex: "FEMALE",
      heightCm: 162,
      weightKg: 55,
      targetWeightKg: 50,
      activityLevel: "LIGHT",
      goal: "CUT",
      weeklyRateKg: 0.5,
    });
    assert.ok(plan !== null);
    assert.equal(plan.isMinor, true);
    assert.equal(plan.tdee, 1817);
    assert.equal(plan.targetCalories, 1820);
    assert.equal(plan.wasClampedToFloor, true);
    assert.match(plan.safetyNote ?? "", /Under 18/);
    assert.match(plan.directionWarning ?? "", /under 18/i);
  });

  it("handles macro bounds and timeline direction checks", () => {
    const macros = computeMacroTargets({
      weightKg: 80,
      targetCalories: 2400,
      goal: "BULK",
    });
    assert.ok(macros.proteinG > 0 && macros.fatG > 0 && macros.carbsG > 0);
    const totalKcal = macros.proteinG * 4 + macros.fatG * 9 + macros.carbsG * 4;
    assert.ok(Math.abs(totalKcal - 2400) <= 10);

    assert.equal(
      projectTargetTimeline({
        currentWeightKg: 75,
        targetWeightKg: 75.1,
        goal: "CUT",
        dailyDelta: -500,
        isMinor: false,
      }).estimatedTargetDate,
      "Already at target",
    );
    assert.match(
      projectTargetTimeline({
        currentWeightKg: 75,
        targetWeightKg: 80,
        goal: "CUT",
        dailyDelta: -500,
        isMinor: false,
      }).directionWarning ?? "",
      /above current weight/i,
    );
    assert.match(
      projectTargetTimeline({
        currentWeightKg: 75,
        targetWeightKg: 70,
        goal: "BULK",
        dailyDelta: 300,
        isMinor: false,
      }).directionWarning ?? "",
      /below current weight/i,
    );
    assert.match(
      projectTargetTimeline({
        currentWeightKg: 75,
        targetWeightKg: 120,
        goal: "BULK",
        dailyDelta: 100,
        isMinor: false,
      }).directionWarning ?? "",
      /3 years/i,
    );
  });
});
