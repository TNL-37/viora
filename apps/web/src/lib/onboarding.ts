import { z } from "zod";

export const BIOLOGICAL_SEXES = ["MALE", "FEMALE", "OTHER"] as const;
export const UNIT_SYSTEMS = ["METRIC", "IMPERIAL"] as const;
export const ACTIVITY_LEVELS = [
  "SEDENTARY",
  "LIGHT",
  "MODERATE",
  "VERY_ACTIVE",
  "ATHLETE",
] as const;
export const GOAL_TYPES = ["CUT", "MAINTAIN", "BULK"] as const;
export const DIET_PREFERENCES = [
  "VEGAN",
  "VEGETARIAN",
  "EGGETARIAN",
  "NON_VEGETARIAN",
] as const;
export const EXPERIENCE_LEVELS = [
  "BEGINNER",
  "INTERMEDIATE",
  "ADVANCED",
] as const;
export const EQUIPMENT_TYPES = [
  "COMMERCIAL_GYM",
  "HOME_DUMBBELLS",
  "BODYWEIGHT",
  "MIXED",
] as const;

export type BiologicalSexValue = (typeof BIOLOGICAL_SEXES)[number];
export type UnitSystemValue = (typeof UNIT_SYSTEMS)[number];
export type ActivityLevelValue = (typeof ACTIVITY_LEVELS)[number];
export type GoalTypeValue = (typeof GOAL_TYPES)[number];
export type DietPreferenceValue = (typeof DIET_PREFERENCES)[number];
export type ExperienceLevelValue = (typeof EXPERIENCE_LEVELS)[number];
export type EquipmentTypeValue = (typeof EQUIPMENT_TYPES)[number];

export const ACTIVITY_META: Record<
  ActivityLevelValue,
  { label: string; description: string; multiplier: number }
> = {
  SEDENTARY: {
    label: "Sedentary",
    description: "Desk job, minimal planned exercise",
    multiplier: 1.2,
  },
  LIGHT: {
    label: "Lightly active",
    description: "1-3 workouts or light walks per week",
    multiplier: 1.375,
  },
  MODERATE: {
    label: "Moderately active",
    description: "3-5 structured training days per week",
    multiplier: 1.55,
  },
  VERY_ACTIVE: {
    label: "Very active",
    description: "6-7 intense sessions or physical job",
    multiplier: 1.725,
  },
  ATHLETE: {
    label: "Athlete",
    description: "Two-a-days or competitive endurance load",
    multiplier: 1.9,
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

const KG_PER_LB = 0.45359237;
const CM_PER_IN = 2.54;
const ML_PER_FL_OZ = 29.5735;
const KCAL_PER_KG = 7700;

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

export function cmToIn(cm: number): number {
  return cm / CM_PER_IN;
}

export function inToCm(inches: number): number {
  return inches * CM_PER_IN;
}

export function cmToFtIn(cm: number): { feet: number; inches: number } {
  const totalIn = cm / CM_PER_IN;
  let feet = Math.floor(totalIn / 12);
  let inches = Math.round(totalIn - feet * 12);
  if (inches === 12) {
    feet += 1;
    inches = 0;
  }
  return { feet, inches };
}

export function ftInToCm(feet: number, inches: number): number {
  return (feet * 12 + inches) * CM_PER_IN;
}

export function mlToOz(ml: number): number {
  return ml / ML_PER_FL_OZ;
}

export function ozToMl(oz: number): number {
  return oz * ML_PER_FL_OZ;
}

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

export function calculateAgeYears(
  dobIso: string,
  referenceDate: Date = new Date(),
): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dobIso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  let age = referenceDate.getUTCFullYear() - year;
  const monthDiff = referenceDate.getUTCMonth() + 1 - month;
  if (
    monthDiff < 0 ||
    (monthDiff === 0 && referenceDate.getUTCDate() < day)
  ) {
    age -= 1;
  }
  if (age < 0 || age > 130) return null;
  return age;
}

export function formatIsoDateInput(date: Date | null | undefined): string {
  if (!date) return "";
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

const tagArraySchema = z
  .array(z.string().trim().min(1).max(48))
  .max(20, { error: "Keep each list to 20 items or fewer." });

export const profileInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: "Enter a display name." })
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
        const age = calculateAgeYears(val);
        return age !== null && age >= 13 && age <= 110;
      },
      { error: "Enter a valid date of birth (age 13-110)." },
    ),
  sex: z.enum(BIOLOGICAL_SEXES, { error: "Select a biological sex option." }),
  unitSystem: z.enum(UNIT_SYSTEMS, { error: "Select a unit system." }),
  timezone: z.string().trim().min(1).max(64),
  heightCm: z
    .number({ error: "Enter a valid height." })
    .finite()
    .min(100, { error: "Height must be at least 100 cm." })
    .max(250, { error: "Height must be 250 cm or less." }),
  startingWeightKg: z
    .number({ error: "Enter a valid weight." })
    .finite()
    .min(25, { error: "Weight must be at least 25 kg." })
    .max(350, { error: "Weight must be 350 kg or less." }),
  targetWeightKg: z
    .number({ error: "Enter a valid target weight." })
    .finite()
    .min(25, { error: "Target weight must be at least 25 kg." })
    .max(350, { error: "Target weight must be 350 kg or less." }),
  activityLevel: z.enum(ACTIVITY_LEVELS, {
    error: "Select an activity level.",
  }),
  goal: z.enum(GOAL_TYPES, { error: "Select a goal." }),
  weeklyRateKg: z
    .number({ error: "Enter a valid weekly rate." })
    .finite()
    .min(0, { error: "Weekly rate cannot be negative." })
    .max(1.5, { error: "Weekly rate must be 1.5 kg/week or less." }),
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

function getBmiCategory(bmi: number, isMinor: boolean): string {
  if (isMinor) return "Growth-adjusted (under 18)";
  if (bmi < 18.5) return "Underweight";
  if (bmi < 25) return "Normal range";
  if (bmi < 30) return "Overweight";
  return "Obesity range";
}

function computeNavyBodyFat(
  sex: BiologicalSexValue,
  heightCm: number,
  waistCm: number | null,
  neckCm: number | null,
  hipCm: number | null,
): number | null {
  if (!waistCm || !neckCm || !Number.isFinite(heightCm) || heightCm <= 0) {
    return null;
  }
  let bf: number | null = null;
  if (sex === "FEMALE") {
    if (!hipCm || waistCm + hipCm <= neckCm) return null;
    bf =
      495 /
        (1.29579 -
          0.35004 * Math.log10(waistCm + hipCm - neckCm) +
          0.221 * Math.log10(heightCm)) -
      450;
  } else if (sex === "MALE") {
    if (waistCm <= neckCm) return null;
    bf =
      495 /
        (1.0324 -
          0.19077 * Math.log10(waistCm - neckCm) +
          0.15456 * Math.log10(heightCm)) -
      450;
  } else {
    return null;
  }
  if (!Number.isFinite(bf) || bf < 3 || bf > 60) return null;
  return roundTo(bf, 1);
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

  const bmi =
    heightCm && weightKg
      ? roundTo(weightKg / (heightCm / 100) ** 2, 1)
      : null;
  const bmiCategory = bmi !== null ? getBmiCategory(bmi, isMinor) : null;

  const suggestedWaterMl =
    input.customWaterMl && input.customWaterMl >= 500
      ? input.customWaterMl
      : weightKg
        ? Math.min(5000, Math.max(1500, Math.round((weightKg * 35) / 50) * 50))
        : null;

  const navyBodyFatPct =
    input.sex && heightCm
      ? computeNavyBodyFat(
          input.sex,
          heightCm,
          input.waistCm,
          input.neckCm,
          input.hipCm,
        )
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

  const sexOffset =
    input.sex === "MALE" ? 5 : input.sex === "FEMALE" ? -161 : -78;
  const bmrExact = 10 * weightKg + 6.25 * heightCm - 5 * ageYears + sexOffset;
  const bmr = Math.round(bmrExact);
  const multiplier = ACTIVITY_META[input.activityLevel].multiplier;
  const tdee = Math.round(bmrExact * multiplier);

  const requestedRate =
    input.goal === "MAINTAIN"
      ? 0
      : Math.max(0, Math.min(1.5, input.weeklyRateKg ?? 0));
  const rawDelta =
    input.goal === "CUT"
      ? -Math.round((requestedRate * KCAL_PER_KG) / 7)
      : input.goal === "BULK"
        ? Math.round((requestedRate * KCAL_PER_KG) / 7)
        : 0;

  let targetCalories = tdee + rawDelta;
  let wasClampedToFloor = false;
  let safetyNote: string | null = null;

  if (isMinor && rawDelta < 0) {
    targetCalories = tdee;
    wasClampedToFloor = true;
    safetyNote =
      "Under 18: automated calorie deficits are paused—VIORA holds near estimated maintenance. Consult a parent or healthcare professional before changing intake.";
  } else if (!isMinor) {
    const floor =
      input.sex === "MALE" ? 1500 : input.sex === "FEMALE" ? 1200 : 1350;
    if (targetCalories < floor) {
      targetCalories = floor;
      wasClampedToFloor = true;
      safetyNote = `Clamped to the ${floor} kcal/day safety floor for your selected rate.`;
    } else if (input.goal === "CUT" && requestedRate > 1.0) {
      safetyNote =
        "Above 1.0 kg/week is aggressive—most adults preserve muscle better at 0.25-0.75 kg/week.";
    }
  }

  if (!safetyNote && input.sex === "OTHER") {
    safetyNote =
      "BMR uses the midpoint offset between male and female Mifflin-St Jeor equations.";
  }

  targetCalories = Math.round(targetCalories / 10) * 10;
  const calorieMin = Math.max(1000, targetCalories - 75);
  const calorieMax = targetCalories + 75;
  const dailyDelta = targetCalories - tdee;

  const proteinFactor =
    input.goal === "CUT" ? 2.0 : input.goal === "BULK" ? 1.8 : 1.6;
  const proteinG = Math.min(
    Math.round(weightKg * proteinFactor),
    Math.round((targetCalories * 0.4) / 4),
  );
  const fatG = Math.min(
    Math.max(Math.round((targetCalories * 0.25) / 9), Math.round(weightKg * 0.6)),
    Math.round((targetCalories * 0.4) / 9),
  );
  const carbsG = Math.max(
    0,
    Math.round((targetCalories - proteinG * 4 - fatG * 9) / 4),
  );

  let directionWarning: string | null = null;
  let estimatedWeeks: number | null = null;
  let estimatedTargetDate: string | null = null;

  const targetKg =
    input.targetWeightKg &&
    input.targetWeightKg >= 25 &&
    input.targetWeightKg <= 350
      ? input.targetWeightKg
      : null;

  if (targetKg !== null) {
    const diffKg = targetKg - weightKg;
    const effectiveWeeklyRateKg = (dailyDelta * 7) / KCAL_PER_KG;

    if (Math.abs(diffKg) < 0.2) {
      estimatedWeeks = 0;
      estimatedTargetDate = "Already at target";
    } else if (input.goal === "MAINTAIN") {
      directionWarning =
        "Goal is Maintain—switch to Fat loss or Muscle gain to project a target date.";
    } else if (input.goal === "CUT" && diffKg > 0) {
      directionWarning =
        "Target weight is above current weight while Fat loss is selected.";
    } else if (input.goal === "BULK" && diffKg < 0) {
      directionWarning =
        "Target weight is below current weight while Muscle gain is selected.";
    } else if (Math.abs(effectiveWeeklyRateKg) >= 0.05) {
      const weeks = Math.abs(diffKg) / Math.abs(effectiveWeeklyRateKg);
      if (weeks <= 156) {
        estimatedWeeks = roundTo(weeks, 1);
        const targetDate = new Date(
          referenceDate.getTime() + Math.round(weeks * 7) * 86_400_000,
        );
        estimatedTargetDate = new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        }).format(targetDate);
      } else {
        directionWarning =
          "At this rate the projection exceeds 3 years—consider adjusting your weekly rate or target.";
      }
    } else if (isMinor && input.goal === "CUT") {
      directionWarning =
        "Target date paused while automated deficits are disabled for users under 18.";
    }
  }

  return {
    ageYears,
    isMinor,
    bmi,
    bmiCategory,
    bmr,
    tdee,
    targetCalories,
    calorieMin,
    calorieMax,
    dailyDelta,
    wasClampedToFloor,
    safetyNote,
    directionWarning,
    estimatedTargetDate,
    estimatedWeeks,
    proteinG,
    carbsG,
    fatG,
    suggestedWaterMl,
    navyBodyFatPct,
    missingFields,
  };
}
