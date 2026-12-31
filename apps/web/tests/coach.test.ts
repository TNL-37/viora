import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildCoachQuickPrompts,
  sendCoachMessageSchema,
  type CoachSnapshot,
} from "../src/lib/coach";

function makeSnapshot(overrides: Partial<CoachSnapshot> = {}): CoachSnapshot {
  return {
    todayIso: "2026-12-31",
    unitSystem: "METRIC",
    goal: "CUT",
    ageYears: 24,
    isMinor: false,
    latestWeightKg: 76.2,
    trendWeightKg: 76.5,
    targetWeightKg: 72,
    caloriesToday: 1450,
    caloriesTodayMin: 1320,
    caloriesTodayMax: 1580,
    targetCalories: 2100,
    estimatedTdee: 2550,
    adaptiveConfidence: "MEDIUM",
    proteinTodayG: 98,
    proteinTargetG: 150,
    carbsTodayG: 160,
    carbsTargetG: 210,
    fatTodayG: 45,
    fatTargetG: 65,
    waterTodayMl: 1800,
    waterTargetMl: 2700,
    sleepMinutesToday: 440,
    sleepTargetHours: 8,
    readinessScore: 74,
    readinessTier: "GOOD",
    workoutsThisWeek: 3,
    trainingDaysGoal: 4,
    hardSetsThisWeek: 36,
    volumeKgThisWeek: 12400,
    prsLast30Days: 2,
    topMusclesThisWeek: [{ label: "Chest", sets: 12 }],
    dietPreference: "VEGETARIAN",
    allergies: ["peanuts"],
    dislikedFoods: [],
    equipment: "COMMERCIAL_GYM",
    injuries: [],
    medicalNotesPresent: false,
    todayMealsSummary: [],
    recentWorkoutsSummary: [],
    todayPlannedMealsSummary: ["DINNER: Dal Khichdi (520 kcal, 24g P)"],
    groceriesRemainingCount: 4,
    ...overrides,
  };
}

test("sendCoachMessageSchema enforces trimmed length limits", () => {
  assert.equal(sendCoachMessageSchema.safeParse({ message: "a" }).success, false);
  assert.equal(sendCoachMessageSchema.safeParse({ message: "x".repeat(605) }).success, false);
  const ok = sendCoachMessageSchema.safeParse({ message: "  How is my protein today?  " });
  assert.equal(ok.success, true);
  if (ok.success) assert.equal(ok.data.message, "How is my protein today?");
});

test("buildCoachQuickPrompts adapts dynamically to calories, readiness, trend, and workouts", () => {
  const prompts = buildCoachQuickPrompts(makeSnapshot());
  assert.equal(prompts.length, 4);
  assert.ok(prompts[0]!.includes("650 kcal"));
  assert.ok(prompts[1]!.toLowerCase().includes("readiness"));
  assert.ok(prompts[2]!.toLowerCase().includes("trend"));
  assert.ok(prompts[3]!.toLowerCase().includes("volume"));

  const lowPrompts = buildCoachQuickPrompts(
    makeSnapshot({
      caloriesToday: 2200,
      readinessTier: "LOW",
      trendWeightKg: null,
      workoutsThisWeek: 0,
    }),
  );
  assert.ok(lowPrompts[0]!.toLowerCase().includes("above"));
  assert.ok(lowPrompts[1]!.toLowerCase().includes("low"));
  assert.ok(lowPrompts[2]!.toLowerCase().includes("adaptive tdee"));
  assert.ok(lowPrompts[3]!.toLowerCase().includes("training target"));
});
