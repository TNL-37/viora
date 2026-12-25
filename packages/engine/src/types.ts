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

export type BiologicalSex = (typeof BIOLOGICAL_SEXES)[number];
export type UnitSystem = (typeof UNIT_SYSTEMS)[number];
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];
export type GoalType = (typeof GOAL_TYPES)[number];
export type DietPreference = (typeof DIET_PREFERENCES)[number];
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];
export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  SEDENTARY: 1.2,
  LIGHT: 1.375,
  MODERATE: 1.55,
  VERY_ACTIVE: 1.725,
  ATHLETE: 1.9,
};

export interface DailyEntryPoint {
  /** UTC calendar date key formatted as YYYY-MM-DD */
  date: string;
  weightKg?: number | null;
  calories?: number | null;
}
