import type { ReadinessTier } from "./recovery";
import { roundTo } from "./units";

export interface SetPerformance {
  weightKg: number;
  reps: number;
  rir?: number | null;
  isWarmup?: boolean;
  isCompleted?: boolean;
}

export interface ExerciseBestMetrics {
  max1RmKg: number;
  maxWeightKg: number;
  maxVolumeKg: number;
}

export type PersonalRecordType = "E1RM" | "WEIGHT" | "VOLUME";

export interface PersonalRecordCheckResult {
  isPr: boolean;
  prTypes: PersonalRecordType[];
  estimated1RmKg: number;
  setVolumeKg: number;
}

export type ProgressionAction =
  | "START_BASELINE"
  | "INCREASE_WEIGHT"
  | "ADD_REPS"
  | "CONSOLIDATE"
  | "DELOAD";

export interface ProgressionInput {
  lastWorkingSets: readonly SetPerformance[];
  repMin: number;
  repMax: number;
  incrementKg: number;
  targetRir?: number;
  isBodyweight?: boolean;
  readinessTier?: ReadinessTier | null;
}

export interface ProgressionRecommendation {
  action: ProgressionAction;
  recommendedWeightKg: number | null;
  recommendedRepMin: number;
  recommendedRepMax: number;
  targetRir: number;
  rationale: string;
}

export interface MuscleVolumeEntry {
  primaryMuscle: string;
  secondaryMuscles?: readonly string[];
  hardSets: number;
}

/**
 * Round a weight down/nearest to the equipment increment (e.g. 2.5 kg or 1.25 kg).
 */
export function roundToIncrement(valueKg: number, incrementKg: number): number {
  if (!Number.isFinite(valueKg) || valueKg <= 0) return 0;
  const step = Number.isFinite(incrementKg) && incrementKg > 0 ? incrementKg : 2.5;
  return roundTo(Math.round(valueKg / step) * step, 2);
}

/**
 * RIR-adjusted Epley estimated 1RM.
 * Effective reps are clamped to 20 so high-rep endurance sets stay bounded.
 */
export function estimate1RmKg(
  weightKg: number,
  reps: number,
  rir?: number | null,
): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return 0;
  if (!Number.isFinite(reps) || reps <= 0) return 0;

  const extraRir =
    typeof rir === "number" && Number.isFinite(rir)
      ? Math.max(0, Math.min(5, rir))
      : 0;
  const effectiveReps = Math.min(20, reps + extraRir);
  if (effectiveReps <= 1) return roundTo(weightKg, 1);
  return roundTo(weightKg * (1 + effectiveReps / 30), 1);
}

export function computeSetVolumeKg(set: SetPerformance): number {
  if (set.isWarmup || set.isCompleted === false) return 0;
  if (!Number.isFinite(set.weightKg) || set.weightKg <= 0) return 0;
  if (!Number.isFinite(set.reps) || set.reps <= 0) return 0;
  return roundTo(set.weightKg * set.reps, 1);
}

export function computeSessionVolumeKg(sets: readonly SetPerformance[]): number {
  let total = 0;
  for (const s of sets) total += computeSetVolumeKg(s);
  return roundTo(total, 1);
}

export function computeHardSetsCount(sets: readonly SetPerformance[]): number {
  let count = 0;
  for (const s of sets) {
    if (!s.isWarmup && s.isCompleted !== false && s.reps > 0) count += 1;
  }
  return count;
}

/**
 * Compare a completed working set against prior bests.
 * Empty history (all zeros) sets a baseline instead of firing a synthetic PR.
 */
export function detectPersonalRecord(
  candidate: SetPerformance,
  historyBest: ExerciseBestMetrics,
): PersonalRecordCheckResult {
  const e1rm = estimate1RmKg(candidate.weightKg, candidate.reps, candidate.rir);
  const volume = computeSetVolumeKg(candidate);
  if (
    candidate.isWarmup ||
    candidate.isCompleted === false ||
    !Number.isFinite(candidate.reps) ||
    candidate.reps <= 0
  ) {
    return { isPr: false, prTypes: [], estimated1RmKg: 0, setVolumeKg: 0 };
  }

  const hasPriorHistory =
    historyBest.max1RmKg > 0 ||
    historyBest.maxWeightKg > 0 ||
    historyBest.maxVolumeKg > 0;
  if (!hasPriorHistory) {
    return { isPr: false, prTypes: [], estimated1RmKg: e1rm, setVolumeKg: volume };
  }

  const prTypes: PersonalRecordType[] = [];
  if (e1rm > historyBest.max1RmKg + 0.05) prTypes.push("E1RM");
  if (candidate.weightKg > historyBest.maxWeightKg + 0.05) prTypes.push("WEIGHT");
  if (volume > historyBest.maxVolumeKg + 0.5) prTypes.push("VOLUME");

  return {
    isPr: prTypes.length > 0,
    prTypes,
    estimated1RmKg: e1rm,
    setVolumeKg: volume,
  };
}

/**
 * Readiness-gated double progression recommendation.
 * Holds load when reps sit inside [repMin, repMax], increases weight once all
 * working sets reach repMax with controlled RIR, and suggests a ~10% deload
 * when daily readiness is LOW.
 */
export function recommendNextProgression(
  input: ProgressionInput,
): ProgressionRecommendation {
  const repMin = Math.max(1, Math.round(input.repMin));
  const repMax = Math.max(repMin, Math.round(input.repMax));
  const incrementKg =
    Number.isFinite(input.incrementKg) && input.incrementKg > 0
      ? input.incrementKg
      : 2.5;
  const targetRir =
    typeof input.targetRir === "number" && Number.isFinite(input.targetRir)
      ? Math.max(0, Math.min(5, Math.round(input.targetRir)))
      : 2;
  const isBodyweight = input.isBodyweight === true;

  const workingSets = input.lastWorkingSets.filter(
    (s) => !s.isWarmup && s.isCompleted !== false && Number.isFinite(s.reps) && s.reps > 0,
  );

  if (workingSets.length === 0) {
    return {
      action: "START_BASELINE",
      recommendedWeightKg: isBodyweight ? 0 : null,
      recommendedRepMin: repMin,
      recommendedRepMax: repMax,
      targetRir,
      rationale:
        "No prior history yet. Work up with smooth form leaving ~2-3 reps in reserve to set your baseline.",
    };
  }

  const topWeightKg = Math.max(...workingSets.map((s) => Math.max(0, s.weightKg)));
  const topSets = workingSets.filter((s) => Math.abs(s.weightKg - topWeightKg) < 0.05);
  const allAtOrAboveMax = topSets.every((s) => s.reps >= repMax);
  const minReps = Math.min(...topSets.map((s) => s.reps));
  const avgReps = topSets.reduce((acc, s) => acc + s.reps, 0) / topSets.length;

  const recordedRirs = topSets
    .map((s) => s.rir)
    .filter((r): r is number => typeof r === "number" && Number.isFinite(r));
  const avgRir =
    recordedRirs.length > 0
      ? recordedRirs.reduce((acc, r) => acc + r, 0) / recordedRirs.length
      : null;

  if (input.readinessTier === "LOW") {
    const deloadWeight =
      isBodyweight || topWeightKg <= 0
        ? topWeightKg
        : Math.max(0, roundToIncrement(topWeightKg * 0.9, incrementKg));
    const deloadReps = Math.max(repMin, Math.round(avgReps) - (isBodyweight ? 2 : 0));
    return {
      action: "DELOAD",
      recommendedWeightKg: deloadWeight,
      recommendedRepMin: Math.min(repMin, deloadReps),
      recommendedRepMax: deloadReps,
      targetRir: Math.max(targetRir, 3),
      rationale: isBodyweight
        ? "Low readiness today — hold reps lighter with 3+ reps in reserve to protect recovery."
        : `Low readiness today — dial load down ~10% to ${deloadWeight} kg with 3+ RIR and focus on crisp technique.`,
    };
  }

  const rirOkForJump = avgRir === null || avgRir >= Math.max(0, targetRir - 1);
  if (allAtOrAboveMax && rirOkForJump) {
    if (isBodyweight && topWeightKg <= 0) {
      const nextTarget = repMax + 1;
      return {
        action: "ADD_REPS",
        recommendedWeightKg: 0,
        recommendedRepMin: repMin,
        recommendedRepMax: nextTarget,
        targetRir,
        rationale: `Hit ${repMax} reps across sets — aim for ${nextTarget} reps or try a harder tempo/variation.`,
      };
    }

    if (input.readinessTier === "MODERATE" && avgRir !== null && avgRir < targetRir) {
      return {
        action: "ADD_REPS",
        recommendedWeightKg: topWeightKg,
        recommendedRepMin: repMax,
        recommendedRepMax: repMax,
        targetRir,
        rationale: `Top reps reached with tight RIR on moderate readiness — match ${topWeightKg} kg x ${repMax} cleanly before jumping load.`,
      };
    }

    const nextWeight = roundTo(topWeightKg + incrementKg, 2);
    return {
      action: "INCREASE_WEIGHT",
      recommendedWeightKg: nextWeight,
      recommendedRepMin: repMin,
      recommendedRepMax: repMax,
      targetRir,
      rationale: `Cleared ${repMax} reps on all ${topSets.length} set(s) at ${topWeightKg} kg — bump to ${nextWeight} kg and build back from ${repMin} reps.`,
    };
  }

  if (avgReps < repMin) {
    return {
      action: "CONSOLIDATE",
      recommendedWeightKg: topWeightKg,
      recommendedRepMin: repMin,
      recommendedRepMax: repMax,
      targetRir,
      rationale: `Average ${roundTo(avgReps, 1)} reps fell under ${repMin}. Hold ${topWeightKg} kg until every working set hits at least ${repMin} clean reps.`,
    };
  }

  const nextRepGoal = Math.min(repMax, Math.max(repMin, Math.floor(minReps) + 1));
  return {
    action: "ADD_REPS",
    recommendedWeightKg: topWeightKg,
    recommendedRepMin: nextRepGoal,
    recommendedRepMax: repMax,
    targetRir,
    rationale: `Hold ${topWeightKg} kg and push sets toward ${nextRepGoal}-${repMax} reps before adding weight.`,
  };
}

/**
 * Counts 1.0 hard set per primary muscle and 0.5 per secondary muscle.
 */
export function computeWeeklyMuscleVolume(
  entries: readonly MuscleVolumeEntry[],
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const entry of entries) {
    if (!Number.isFinite(entry.hardSets) || entry.hardSets <= 0) continue;
    totals[entry.primaryMuscle] = roundTo(
      (totals[entry.primaryMuscle] ?? 0) + entry.hardSets,
      1,
    );
    const seen = new Set<string>([entry.primaryMuscle]);
    for (const sec of entry.secondaryMuscles ?? []) {
      if (seen.has(sec)) continue;
      seen.add(sec);
      totals[sec] = roundTo((totals[sec] ?? 0) + entry.hardSets * 0.5, 1);
    }
  }
  return totals;
}
