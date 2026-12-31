import { z } from "zod";
import type {
  DietPreference,
  EquipmentType,
  GoalType,
  ReadinessTier,
  UnitSystem,
} from "@viora/engine";

export const COACH_ROLES = ["USER", "ASSISTANT"] as const;
export type CoachRole = (typeof COACH_ROLES)[number];

export interface CoachSnapshot {
  todayIso: string;
  unitSystem: UnitSystem;
  goal: GoalType;
  ageYears: number | null;
  isMinor: boolean;
  latestWeightKg: number | null;
  trendWeightKg: number | null;
  targetWeightKg: number | null;
  caloriesToday: number;
  caloriesTodayMin: number;
  caloriesTodayMax: number;
  targetCalories: number | null;
  estimatedTdee: number | null;
  adaptiveConfidence: "NONE" | "LOW" | "MEDIUM" | "HIGH" | null;
  proteinTodayG: number;
  proteinTargetG: number | null;
  carbsTodayG: number;
  carbsTargetG: number | null;
  fatTodayG: number;
  fatTargetG: number | null;
  waterTodayMl: number;
  waterTargetMl: number;
  sleepMinutesToday: number;
  sleepTargetHours: number | null;
  readinessScore: number | null;
  readinessTier: ReadinessTier | null;
  workoutsThisWeek: number;
  trainingDaysGoal: number | null;
  hardSetsThisWeek: number;
  volumeKgThisWeek: number;
  prsLast30Days: number;
  topMusclesThisWeek: Array<{ label: string; sets: number }>;
  dietPreference: DietPreference;
  allergies: string[];
  dislikedFoods: string[];
  equipment: EquipmentType | null;
  injuries: string[];
  medicalNotesPresent: boolean;
  todayMealsSummary: string[];
  recentWorkoutsSummary: string[];
  todayPlannedMealsSummary?: string[];
  groceriesRemainingCount?: number;
}

export interface CoachStructuredMeta {
  evidenceBullets: string[];
  nextAction: string | null;
  model: string | null;
  snapshotSummary: string | null;
}

export interface CoachMessageView {
  id: string;
  role: CoachRole;
  content: string;
  meta: CoachStructuredMeta | null;
  createdAtIso: string;
}

export interface CoachPageData {
  aiEnabled: boolean;
  snapshot: CoachSnapshot;
  quickPrompts: string[];
  messages: CoachMessageView[];
}

export const sendCoachMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(2, { error: "Type a short question for your coach." })
    .max(600, { error: "Keep your question under 600 characters." }),
});

export const coachOutputSchema = z.object({
  reply: z.string().trim().min(1).max(2000),
  evidenceBullets: z.array(z.string().trim().min(1).max(240)).max(6).default([]),
  nextAction: z.string().trim().max(260).nullable().optional(),
});

export function computeAgeYearsUtc(
  dateOfBirth: Date | null,
  now: Date = new Date(),
): number | null {
  if (!dateOfBirth || Number.isNaN(dateOfBirth.getTime())) return null;
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (
    monthDiff < 0 ||
    (monthDiff === 0 && now.getUTCDate() < dateOfBirth.getUTCDate())
  ) {
    age -= 1;
  }
  if (age < 0 || age > 120) return null;
  return age;
}

export function buildSnapshotSummaryLine(snapshot: CoachSnapshot): string {
  const parts: string[] = [];
  parts.push(`${snapshot.caloriesToday} kcal`);
  if (snapshot.targetCalories !== null) {
    parts.push(`target ${snapshot.targetCalories}`);
  }
  parts.push(`P ${Math.round(snapshot.proteinTodayG)}g`);
  if (snapshot.readinessScore !== null && snapshot.readinessTier !== null) {
    parts.push(`readiness ${snapshot.readinessScore} (${snapshot.readinessTier})`);
  }
  parts.push(`${snapshot.workoutsThisWeek} workouts/7d`);
  return parts.join(" \u00B7 ");
}

export function serializeCoachMeta(meta: CoachStructuredMeta): string {
  return JSON.stringify(meta);
}

export function parseCoachMeta(raw: string | null): CoachStructuredMeta | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Record<string, unknown>;
    const evidenceBullets = Array.isArray(obj["evidenceBullets"])
      ? obj["evidenceBullets"]
          .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
          .slice(0, 6)
      : [];
    const nextAction =
      typeof obj["nextAction"] === "string" && obj["nextAction"].trim().length > 0
        ? obj["nextAction"].trim()
        : null;
    const model =
      typeof obj["model"] === "string" && obj["model"].trim().length > 0
        ? obj["model"].trim()
        : null;
    const snapshotSummary =
      typeof obj["snapshotSummary"] === "string" && obj["snapshotSummary"].trim().length > 0
        ? obj["snapshotSummary"].trim()
        : null;
    return { evidenceBullets, nextAction, model, snapshotSummary };
  } catch {
    return null;
  }
}

export function buildCoachQuickPrompts(snapshot: CoachSnapshot): string[] {
  const prompts: string[] = [];

  if (snapshot.targetCalories !== null) {
    const rem = snapshot.targetCalories - snapshot.caloriesToday;
    prompts.push(
      rem > 100
        ? `What should I eat for my remaining ~${rem} kcal and protein goal?`
        : "I am near or above today's calorie target - how should I adjust tomorrow?",
    );
  } else {
    prompts.push("Help me plan balanced meals that fit my diet and allergies.");
  }

  if (snapshot.readinessTier === "LOW") {
    prompts.push("My readiness is low today - how should I adjust my workout?");
  } else if (snapshot.readinessTier !== null) {
    prompts.push("Based on my readiness score, how hard should I push training today?");
  } else {
    prompts.push("What workout focus makes the most sense for me this week?");
  }

  if (snapshot.trendWeightKg !== null) {
    prompts.push("Explain my current weight trend, energy target, and pace.");
  } else {
    prompts.push("How many days of logs do I need before Adaptive TDEE locks in?");
  }

  if (snapshot.workoutsThisWeek > 0) {
    prompts.push("Review my weekly muscle volume and suggest one improvement.");
  } else {
    prompts.push("Suggest a simple way to hit my weekly training target.");
  }

  return prompts.slice(0, 4);
}
