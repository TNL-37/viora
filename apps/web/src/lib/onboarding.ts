import { z } from "zod";
import {
  ACTIVITY_LEVELS,
  ACTIVITY_MULTIPLIERS,
  BIOLOGICAL_SEXES,
  DIET_PREFERENCES,
  EQUIPMENT_TYPES,
  EXPERIENCE_LEVELS,
  GOAL_TYPES,
  UNIT_SYSTEMS,
  calculateAgeYears,
  computeBmi,
  computeEnergyPlan,
  computeNavyBodyFatPct,
  computeSuggestedWaterMl,
  getBmiCategory,
  getBmiCategoryLabel,
  toIsoDateKey,
  type ActivityLevel,
  type BiologicalSex,
  type DietPreference,
  type EquipmentType,
  type ExperienceLevel,
  type GoalType,
  type UnitSystem,
} from "@viora/engine";

export {
  ACTIVITY_LEVELS,
  BIOLOGICAL_SEXES,
  DIET_PREFERENCES,
  EQUIPMENT_TYPES,
  EXPERIENCE_LEVELS,
  GOAL_TYPES,
  UNIT_SYSTEMS,
  calculateAgeYears,
  cmToFtIn,
  cmToIn,
  ftInToCm,
  inToCm,
  kgToLb,
  lbToKg,
  mlToOz,
  ozToMl,
  roundTo,
} from "@viora/engine";

export type BiologicalSexValue = BiologicalSex;
export type UnitSystemValue = UnitSystem;
export type ActivityLevelValue = ActivityLevel;
export type GoalTypeValue = GoalType;
export type DietPreferenceValue = DietPreference;
export type ExperienceLevelValue = ExperienceLevel;
export type EquipmentTypeValue = EquipmentType;

export const ACTIVITY_META: Record<
  ActivityLevelValue,
  { label: string; description: string; multiplier: number }
> = {
  SEDENTARY: {
    label: "Sedentary",
    description: "Desk job, minimal planned exercise",
    multiplier: ACTIVITY_MULTIPLIERS.SEDENTARY,
  },
  LIGHT: {
    label: "Lightly active",
    description: "1-3 workouts or light walks per week",
    multiplier: ACTIVITY_MULTIPLIERS.LIGHT,
  },
  MODERATE: {
    label: "Moderately active",
    description: "3-5 structured training days per week",
    multiplier: ACTIVITY_MULTIPLIERS.MODERATE,
  },
  VERY_ACTIVE: {
    label: "Very active",
    description: "6-7 intense sessions or physical job",
    multiplier: ACTIVITY_MULTIPLIERS.VERY_ACTIVE,
  },
  ATHLETE: {
    label: "Athlete",
    description: "Two-a-days or competitive endurance load",
    multiplier: ACTIVITY_MULTIPLIERS.ATHLETE,
  },
};

export const GOAL_META: Record<
  GoalTypeValue,
  { label: string; description: string }
> = {
  CUT: { label: "Fat loss", description: "Gradual calorie deficit" },
  MAINTAIN: { label: "Maintain", description: "Recomp or hold steady weight" },
  BULK: { label: "Muscle gain", description: "Controlled calorie surplus" },
};

export const DIET_META: Record<DietPreferenceValue, string> = {
  VEGAN: "Vegan",
  VEGETARIAN: "Vegetarian",
  EGGETARIAN: "Eggetarian",
  NON_VEGETARIAN: "Non-vegetarian",
};

export const EXPERIENCE_META: Record<ExperienceLevelValue, string> = {
  BEGINNER: "Beginner (< 1 yr)",
  INTERMEDIATE: "Intermediate (1-3 yrs)",
  ADVANCED: "Advanced (3+ yrs)",
};

export const EQUIPMENT_META: Record<EquipmentTypeValue, string> = {
  COMMERCIAL_GYM: "Commercial gym",
  HOME_DUMBBELLS: "Home dumbbells",
  BODYWEIGHT: "Bodyweight only",
  MIXED: "Mixed setup",
};

export function parseTagList(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(",")) {
    const cleaned = part.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned.slice(0, 48));
    if (result.length >= 20) break;
  }
  return result;
}

export function formatIsoDateInput(date: Date | null | undefined): string {
  if (!date) return "";
  return toIsoDateKey(date);
}

const tagArraySchema = z
  .array(z.string().trim().min(1).max(48))
  .max(20, { error: "Keep each list to 20 items or fewer." });

export const profileInputSchema = z.object({
  name: z
    .string()
    .trim()
    .max(60, { error: "Display name must be 60 characters or fewer." }),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,24}$/, {
      error: "Username must be 3-24 characters using letters, numbers, or _.",
    })
    .nullable(),
  dateOfBirth: z
    .string()
    .trim()
    .refine(
      (val) => {
        if (!val) return true;
        const age = calculateAgeYears(val);
        return age !== null && age >= 13 && age <= 110;
      },
      { error: "Enter a valid date of birth (age 13-110)." },
    ),
  sex: z.enum(BIOLOGICAL_SEXES, { error: "Select a biological sex option." }).nullable(),
  unitSystem: z.enum(UNIT_SYSTEMS, { error: "Select a unit system." }),
  timezone: z.string().trim().min(1).max(64),
  heightCm: z
    .number({ error: "Enter a valid height." })
    .finite()
    .min(100, { error: "Height must be at least 100 cm." })
    .max(250, { error: "Height must be 250 cm or less." }).nullable(),
  startingWeightKg: z
    .number({ error: "Enter a valid weight." })
    .finite()
    .min(25, { error: "Weight must be at least 25 kg." })
    .max(350, { error: "Weight must be 350 kg or less." }).nullable(),
  targetWeightKg: z
    .number({ error: "Enter a valid target weight." })
    .finite()
    .min(25, { error: "Target weight must be at least 25 kg." })
    .max(350, { error: "Target weight must be 350 kg or less." }).nullable(),
  activityLevel: z.enum(ACTIVITY_LEVELS, {
    error: "Select an activity level.",
  }),
  goal: z.enum(GOAL_TYPES, { error: "Select a goal." }),
  weeklyRateKg: z
    .number({ error: "Enter a valid weekly rate." })
    .finite()
    .min(0, { error: "Weekly rate cannot be negative." })
    .max(1.5, { error: "Weekly rate must be 1.5 kg/week or less." }).nullable(),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).nullable(),
  trainingDaysPerWeek: z.number().int().min(1).max(7).nullable(),
  equipment: z.enum(EQUIPMENT_TYPES).nullable(),
  injuries: tagArraySchema,
  medicalNotes: z.string().trim().max(400).nullable(),
  dietPreference: z.enum(DIET_PREFERENCES, {
    error: "Select a diet preference.",
  }),
  allergies: tagArraySchema,
  dislikedFoods: tagArraySchema,
  cuisinePreferences: tagArraySchema,
  mealsPerDay: z.number().int().min(1).max(8).nullable(),
  maxCookMinutes: z.number().int().min(5).max(180).nullable(),
  targetSleepHours: z.number().finite().min(4).max(12).nullable(),
  customWaterMl: z.number().int().min(500).max(8000).nullable(),
  waistCm: z.number().finite().min(40).max(200).nullable(),
  neckCm: z.number().finite().min(20).max(80).nullable(),
  hipCm: z.number().finite().min(50).max(200).nullable(),
  shouldersCm: z.number().finite().min(60).max(200).nullable(),
  chestCm: z.number().finite().min(50).max(200).nullable(),
  leftArmCm: z.number().finite().min(15).max(70).nullable(),
  rightArmCm: z.number().finite().min(15).max(70).nullable(),
  leftForearmCm: z.number().finite().min(12).max(50).nullable(),
  rightForearmCm: z.number().finite().min(12).max(50).nullable(),
  leftThighCm: z.number().finite().min(25).max(110).nullable(),
  rightThighCm: z.number().finite().min(25).max(110).nullable(),
  leftCalfCm: z.number().finite().min(20).max(70).nullable(),
  rightCalfCm: z.number().finite().min(20).max(70).nullable(),
});

export type ProfileInput = z.infer<typeof profileInputSchema>;

export interface LivePreviewInput {
  dateOfBirth: string;
  sex: BiologicalSexValue | "";
  heightCm: number | null;
  startingWeightKg: number | null;
  targetWeightKg: number | null;
  activityLevel: ActivityLevelValue;
  goal: GoalTypeValue;
  weeklyRateKg: number | null;
  customWaterMl: number | null;
  waistCm: number | null;
  neckCm: number | null;
  hipCm: number | null;
}

export interface LivePreviewResult {
  ageYears: number | null;
  isMinor: boolean;
  bmi: number | null;
  bmiCategory: string | null;
  bmr: number | null;
  tdee: number | null;
  targetCalories: number | null;
  calorieMin: number | null;
  calorieMax: number | null;
  dailyDelta: number | null;
  wasClampedToFloor: boolean;
  safetyNote: string | null;
  directionWarning: string | null;
  estimatedTargetDate: string | null;
  estimatedWeeks: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  suggestedWaterMl: number | null;
  navyBodyFatPct: number | null;
  missingFields: string[];
}

export function computeLivePreview(
  input: LivePreviewInput,
  referenceDate: Date = new Date(),
): LivePreviewResult {
  const missingFields: string[] = [];
  const ageYears = input.dateOfBirth
    ? calculateAgeYears(input.dateOfBirth, referenceDate)
    : null;
  const isMinor = ageYears !== null && ageYears < 18;

  if (ageYears === null) missingFields.push("date of birth");
  if (!input.sex) missingFields.push("sex");
  if (!input.heightCm || input.heightCm < 100 || input.heightCm > 250) {
    missingFields.push("height");
  }
  if (
    !input.startingWeightKg ||
    input.startingWeightKg < 25 ||
    input.startingWeightKg > 350
  ) {
    missingFields.push("current weight");
  }

  const heightCm =
    input.heightCm && input.heightCm >= 100 && input.heightCm <= 250
      ? input.heightCm
      : null;
  const weightKg =
    input.startingWeightKg &&
    input.startingWeightKg >= 25 &&
    input.startingWeightKg <= 350
      ? input.startingWeightKg
      : null;

  const bmi = heightCm && weightKg ? computeBmi(weightKg, heightCm) : null;
  const bmiCategory =
    bmi !== null ? getBmiCategoryLabel(getBmiCategory(bmi, isMinor)) : null;

  const suggestedWaterMl = computeSuggestedWaterMl(weightKg, input.customWaterMl);

  const navyBodyFatPct =
    input.sex && heightCm
      ? computeNavyBodyFatPct({
          sex: input.sex,
          heightCm,
          waistCm: input.waistCm,
          neckCm: input.neckCm,
          hipCm: input.hipCm,
        })
      : null;

  if (ageYears === null || !input.sex || !heightCm || !weightKg) {
    return {
      ageYears,
      isMinor,
      bmi,
      bmiCategory,
      bmr: null,
      tdee: null,
      targetCalories: null,
      calorieMin: null,
      calorieMax: null,
      dailyDelta: null,
      wasClampedToFloor: false,
      safetyNote: isMinor
        ? "Under 18: VIORA defaults to maintenance estimates without automated calorie deficits."
        : null,
      directionWarning: null,
      estimatedTargetDate: null,
      estimatedWeeks: null,
      proteinG: null,
      carbsG: null,
      fatG: null,
      suggestedWaterMl,
      navyBodyFatPct,
      missingFields,
    };
  }

  const plan = computeEnergyPlan({
    ageYears,
    sex: input.sex,
    heightCm,
    weightKg,
    targetWeightKg: input.targetWeightKg,
    activityLevel: input.activityLevel,
    goal: input.goal,
    weeklyRateKg: input.weeklyRateKg,
    referenceDate,
  });

  if (!plan) {
    return {
      ageYears,
      isMinor,
      bmi,
      bmiCategory,
      bmr: null,
      tdee: null,
      targetCalories: null,
      calorieMin: null,
      calorieMax: null,
      dailyDelta: null,
      wasClampedToFloor: false,
      safetyNote: null,
      directionWarning: null,
      estimatedTargetDate: null,
      estimatedWeeks: null,
      proteinG: null,
      carbsG: null,
      fatG: null,
      suggestedWaterMl,
      navyBodyFatPct,
      missingFields,
    };
  }

  return {
    ageYears,
    isMinor,
    bmi,
    bmiCategory,
    bmr: plan.bmr,
    tdee: plan.tdee,
    targetCalories: plan.targetCalories,
    calorieMin: plan.calorieMin,
    calorieMax: plan.calorieMax,
    dailyDelta: plan.dailyDelta,
    wasClampedToFloor: plan.wasClampedToFloor,
    safetyNote: plan.safetyNote,
    directionWarning: plan.directionWarning,
    estimatedTargetDate: plan.estimatedTargetDate,
    estimatedWeeks: plan.estimatedWeeks,
    proteinG: plan.proteinG,
    carbsG: plan.carbsG,
    fatG: plan.fatG,
    suggestedWaterMl,
    navyBodyFatPct,
    missingFields,
  };
}
