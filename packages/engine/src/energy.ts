import {
  ACTIVITY_MULTIPLIERS,
  type ActivityLevel,
  type BiologicalSex,
  type GoalType,
} from "./types";
import { KCAL_PER_KG, MS_PER_DAY, clamp, roundTo } from "./units";

export const MAX_WEEKLY_RATE_KG = 1.5;
export const AGGRESSIVE_CUT_THRESHOLD_KG = 1.0;
export const MIN_PROJECTION_WEEKLY_RATE_KG = 0.05;
export const MAX_PROJECTION_WEEKS = 156;
export const MIN_CALORIE_RANGE_FLOOR = 1000;
export const CALORIE_BAND_HALF_WIDTH = 75;
export const MIN_WATER_ML = 1500;
export const MAX_WATER_ML = 5000;
export const WATER_ML_PER_KG = 35;

export function getBmrSexOffset(sex: BiologicalSex): number {
  if (sex === "MALE") return 5;
  if (sex === "FEMALE") return -161;
  return -78;
}

export function getSafetyFloorKcal(sex: BiologicalSex): number {
  if (sex === "MALE") return 1500;
  if (sex === "FEMALE") return 1200;
  return 1350;
}

export interface MifflinStJeorInput {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  sex: BiologicalSex;
}

/**
 * Returns unrounded Mifflin-St Jeor BMR (kcal/day) so downstream TDEE
 * multiplication matches onboarding calculations without double rounding.
 */
export function computeMifflinStJeorBmr(
  input: MifflinStJeorInput,
): number | null {
  const { weightKg, heightCm, ageYears, sex } = input;
  if (
    !Number.isFinite(weightKg) ||
    !Number.isFinite(heightCm) ||
    !Number.isFinite(ageYears) ||
    weightKg <= 0 ||
    heightCm <= 0 ||
    ageYears < 0 ||
    ageYears > 130
  ) {
    return null;
  }
  return 10 * weightKg + 6.25 * heightCm - 5 * ageYears + getBmrSexOffset(sex);
}

/** Returns unrounded Katch-McArdle BMR (kcal/day) from lean body mass (kg). */
export function computeKatchMcArdleBmr(leanMassKg: number): number | null {
  if (!Number.isFinite(leanMassKg) || leanMassKg <= 0) return null;
  return 370 + 21.6 * leanMassKg;
}

export function computeTdee(
  bmrKcal: number,
  activityLevel: ActivityLevel,
): number | null {
  if (!Number.isFinite(bmrKcal) || bmrKcal <= 0) return null;
  return Math.round(bmrKcal * ACTIVITY_MULTIPLIERS[activityLevel]);
}

export function computeSuggestedWaterMl(
  weightKg: number | null | undefined,
  customWaterMl?: number | null,
): number | null {
  if (customWaterMl && Number.isFinite(customWaterMl) && customWaterMl >= 500) {
    return Math.round(customWaterMl);
  }
  if (!weightKg || !Number.isFinite(weightKg) || weightKg <= 0) {
    return null;
  }
  const rounded =
    Math.round((weightKg * WATER_ML_PER_KG) / 50) * 50;
  return clamp(rounded, MIN_WATER_ML, MAX_WATER_ML);
}

export interface CalorieTargetInput {
  tdee: number;
  sex: BiologicalSex;
  goal: GoalType;
  weeklyRateKg: number | null | undefined;
  isMinor: boolean;
}

export interface CalorieTargetResult {
  targetCalories: number;
  calorieMin: number;
  calorieMax: number;
  dailyDelta: number;
  rawDelta: number;
  wasClampedToFloor: boolean;
  safetyNote: string | null;
}

export function computeCalorieTarget(
  input: CalorieTargetInput,
): CalorieTargetResult {
  const { tdee, sex, goal, isMinor } = input;
  const requestedRate =
    goal === "MAINTAIN"
      ? 0
      : clamp(
          Number.isFinite(input.weeklyRateKg ?? 0)
            ? (input.weeklyRateKg ?? 0)
            : 0,
          0,
          MAX_WEEKLY_RATE_KG,
        );

  const rawDelta =
    goal === "CUT"
      ? -Math.round((requestedRate * KCAL_PER_KG) / 7)
      : goal === "BULK"
        ? Math.round((requestedRate * KCAL_PER_KG) / 7)
        : 0;

  let targetCalories = tdee + rawDelta;
  let wasClampedToFloor = false;
  let safetyNote: string | null = null;

  if (isMinor && rawDelta < 0) {
    targetCalories = tdee;
    wasClampedToFloor = true;
    safetyNote =
      "Under 18: automated calorie deficits are paused\u2014VIORA holds near estimated maintenance. Consult a parent or healthcare professional before changing intake.";
  } else if (!isMinor) {
    const floor = getSafetyFloorKcal(sex);
    if (targetCalories < floor) {
      targetCalories = floor;
      wasClampedToFloor = true;
      safetyNote = `Clamped to the ${floor} kcal/day safety floor for your selected rate.`;
    } else if (goal === "CUT" && requestedRate > AGGRESSIVE_CUT_THRESHOLD_KG) {
      safetyNote =
        "Above 1.0 kg/week is aggressive\u2014most adults preserve muscle better at 0.25-0.75 kg/week.";
    }
  }

  if (!safetyNote && sex === "OTHER") {
    safetyNote =
      "BMR uses the midpoint offset between male and female Mifflin-St Jeor equations.";
  }

  targetCalories = Math.round(targetCalories / 10) * 10;
  const calorieMin = Math.max(
    MIN_CALORIE_RANGE_FLOOR,
    targetCalories - CALORIE_BAND_HALF_WIDTH,
  );
  const calorieMax = targetCalories + CALORIE_BAND_HALF_WIDTH;
  const dailyDelta = targetCalories - tdee;

  return {
    targetCalories,
    calorieMin,
    calorieMax,
    dailyDelta,
    rawDelta,
    wasClampedToFloor,
    safetyNote,
  };
}

export interface MacroTargetsInput {
  weightKg: number;
  targetCalories: number;
  goal: GoalType;
}

export interface MacroTargetsResult {
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export function computeMacroTargets(
  input: MacroTargetsInput,
): MacroTargetsResult {
  const { weightKg, targetCalories, goal } = input;
  const proteinFactor =
    goal === "CUT" ? 2.0 : goal === "BULK" ? 1.8 : 1.6;
  const proteinG = Math.min(
    Math.round(weightKg * proteinFactor),
    Math.round((targetCalories * 0.4) / 4),
  );
  const fatG = Math.min(
    Math.max(
      Math.round((targetCalories * 0.25) / 9),
      Math.round(weightKg * 0.6),
    ),
    Math.round((targetCalories * 0.4) / 9),
  );
  const carbsG = Math.max(
    0,
    Math.round((targetCalories - proteinG * 4 - fatG * 9) / 4),
  );
  return { proteinG, carbsG, fatG };
}

export interface TimelineProjectionInput {
  currentWeightKg: number;
  targetWeightKg: number | null;
  goal: GoalType;
  dailyDelta: number;
  isMinor: boolean;
  referenceDate?: Date;
}

export interface TimelineProjectionResult {
  estimatedWeeks: number | null;
  estimatedTargetDate: string | null;
  directionWarning: string | null;
}

export function projectTargetTimeline(
  input: TimelineProjectionInput,
): TimelineProjectionResult {
  const {
    currentWeightKg,
    targetWeightKg,
    goal,
    dailyDelta,
    isMinor,
    referenceDate = new Date(),
  } = input;

  if (
    targetWeightKg === null ||
    !Number.isFinite(targetWeightKg) ||
    targetWeightKg < 25 ||
    targetWeightKg > 350
  ) {
    return {
      estimatedWeeks: null,
      estimatedTargetDate: null,
      directionWarning: null,
    };
  }

  const diffKg = targetWeightKg - currentWeightKg;
  const effectiveWeeklyRateKg = (dailyDelta * 7) / KCAL_PER_KG;

  if (Math.abs(diffKg) < 0.2) {
    return {
      estimatedWeeks: 0,
      estimatedTargetDate: "Already at target",
      directionWarning: null,
    };
  }
  if (goal === "MAINTAIN") {
    return {
      estimatedWeeks: null,
      estimatedTargetDate: null,
      directionWarning:
        "Goal is Maintain\u2014switch to Fat loss or Muscle gain to project a target date.",
    };
  }
  if (goal === "CUT" && diffKg > 0) {
    return {
      estimatedWeeks: null,
      estimatedTargetDate: null,
      directionWarning:
        "Target weight is above current weight while Fat loss is selected.",
    };
  }
  if (goal === "BULK" && diffKg < 0) {
    return {
      estimatedWeeks: null,
      estimatedTargetDate: null,
      directionWarning:
        "Target weight is below current weight while Muscle gain is selected.",
    };
  }
  if (Math.abs(effectiveWeeklyRateKg) >= MIN_PROJECTION_WEEKLY_RATE_KG) {
    const weeks = Math.abs(diffKg) / Math.abs(effectiveWeeklyRateKg);
    if (weeks <= MAX_PROJECTION_WEEKS) {
      const targetDate = new Date(
        referenceDate.getTime() + Math.round(weeks * 7) * MS_PER_DAY,
      );
      const formatted = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(targetDate);
      return {
        estimatedWeeks: roundTo(weeks, 1),
        estimatedTargetDate: formatted,
        directionWarning: null,
      };
    }
    return {
      estimatedWeeks: null,
      estimatedTargetDate: null,
      directionWarning:
        "At this rate the projection exceeds 3 years\u2014consider adjusting your weekly rate or target.",
    };
  }
  if (isMinor && goal === "CUT") {
    return {
      estimatedWeeks: null,
      estimatedTargetDate: null,
      directionWarning:
        "Target date paused while automated deficits are disabled for users under 18.",
    };
  }
  return {
    estimatedWeeks: null,
    estimatedTargetDate: null,
    directionWarning: null,
  };
}

export interface EnergyPlanInput {
  ageYears: number;
  sex: BiologicalSex;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number | null;
  activityLevel: ActivityLevel;
  goal: GoalType;
  weeklyRateKg: number | null;
  referenceDate?: Date;
}

export interface EnergyPlanResult extends CalorieTargetResult, MacroTargetsResult, TimelineProjectionResult {
  bmr: number;
  tdee: number;
  isMinor: boolean;
}

export function computeEnergyPlan(
  input: EnergyPlanInput,
): EnergyPlanResult | null {
  const bmrExact = computeMifflinStJeorBmr({
    weightKg: input.weightKg,
    heightCm: input.heightCm,
    ageYears: input.ageYears,
    sex: input.sex,
  });
  if (bmrExact === null) return null;

  const bmr = Math.round(bmrExact);
  const tdee = computeTdee(bmrExact, input.activityLevel);
  if (tdee === null) return null;

  const isMinor = input.ageYears < 18;
  const calorieTarget = computeCalorieTarget({
    tdee,
    sex: input.sex,
    goal: input.goal,
    weeklyRateKg: input.weeklyRateKg,
    isMinor,
  });
  const macros = computeMacroTargets({
    weightKg: input.weightKg,
    targetCalories: calorieTarget.targetCalories,
    goal: input.goal,
  });
  const timeline = projectTargetTimeline({
    currentWeightKg: input.weightKg,
    targetWeightKg: input.targetWeightKg,
    goal: input.goal,
    dailyDelta: calorieTarget.dailyDelta,
    isMinor,
    referenceDate: input.referenceDate,
  });

  return {
    bmr,
    tdee,
    isMinor,
    ...calorieTarget,
    ...macros,
    ...timeline,
  };
}
