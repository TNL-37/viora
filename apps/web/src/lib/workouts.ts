import { z } from "zod";
import type { ProgressionRecommendation, ReadinessTier } from "@viora/engine";

export const MUSCLE_GROUPS = [
  "CHEST",
  "BACK",
  "SHOULDERS",
  "BICEPS",
  "TRICEPS",
  "FOREARMS",
  "QUADS",
  "HAMSTRINGS",
  "GLUTES",
  "CALVES",
  "CORE",
  "FULL_BODY",
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const MOVEMENT_PATTERNS = [
  "PUSH_HORIZONTAL",
  "PUSH_VERTICAL",
  "PULL_HORIZONTAL",
  "PULL_VERTICAL",
  "SQUAT",
  "HINGE",
  "LUNGE",
  "CARRY",
  "ISOLATION",
  "CORE",
  "CARDIO",
] as const;
export type MovementPattern = (typeof MOVEMENT_PATTERNS)[number];

export const EQUIPMENT_TYPES = [
  "COMMERCIAL_GYM",
  "HOME_DUMBBELLS",
  "BODYWEIGHT",
  "MIXED",
] as const;
export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

export const UNIT_SYSTEMS = ["METRIC", "IMPERIAL"] as const;
export type UnitSystem = (typeof UNIT_SYSTEMS)[number];

export const WORKOUT_SPLIT_PRESETS = [
  "PPL",
  "UPPER_LOWER",
  "FULL_BODY",
] as const;
export type WorkoutSplitPreset = (typeof WORKOUT_SPLIT_PRESETS)[number];

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  CHEST: "Chest",
  BACK: "Back",
  SHOULDERS: "Shoulders",
  BICEPS: "Biceps",
  TRICEPS: "Triceps",
  FOREARMS: "Forearms",
  QUADS: "Quads",
  HAMSTRINGS: "Hamstrings",
  GLUTES: "Glutes",
  CALVES: "Calves",
  CORE: "Core",
  FULL_BODY: "Full Body",
};

export const PATTERN_LABELS: Record<MovementPattern, string> = {
  PUSH_HORIZONTAL: "Horizontal Push",
  PUSH_VERTICAL: "Vertical Push",
  PULL_HORIZONTAL: "Horizontal Pull",
  PULL_VERTICAL: "Vertical Pull",
  SQUAT: "Squat",
  HINGE: "Hinge",
  LUNGE: "Lunge",
  CARRY: "Carry",
  ISOLATION: "Isolation",
  CORE: "Core",
  CARDIO: "Cardio",
};

export const EQUIPMENT_LABELS: Record<EquipmentType, string> = {
  COMMERCIAL_GYM: "Commercial Gym",
  HOME_DUMBBELLS: "Home Dumbbells",
  BODYWEIGHT: "Bodyweight",
  MIXED: "Mixed",
};

export const REST_TIMER_OPTIONS = [60, 90, 120, 150, 180] as const;

const KG_TO_LB = 2.2046226218;

export function roundWeight(val: number): number {
  return Math.round(val * 100) / 100;
}

export function toDisplayWeight(weightKg: number, unitSystem: UnitSystem): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return 0;
  return unitSystem === "IMPERIAL"
    ? Math.round(weightKg * KG_TO_LB * 2) / 2
    : roundWeight(weightKg);
}

export function fromDisplayWeight(value: number, unitSystem: UnitSystem): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return unitSystem === "IMPERIAL"
    ? roundWeight(value / KG_TO_LB)
    : roundWeight(value);
}

export function formatWeight(weightKg: number, unitSystem: UnitSystem): string {
  const unit = unitSystem === "IMPERIAL" ? "lb" : "kg";
  const val = toDisplayWeight(weightKg, unitSystem);
  return `${val} ${unit}`;
}

export interface CheckInReadinessSummary {
  score: number;
  tier: ReadinessTier;
  summary: string;
}

/**
 * Deterministic check-in readiness estimate used to gate progression targets.
 */
export function computeCheckInReadiness(
  checkIn: { energy: number; soreness: number; stress: number } | null,
  sleepMinutesToday: number,
): CheckInReadinessSummary | null {
  if (!checkIn) return null;
  const energy = Math.max(1, Math.min(5, checkIn.energy));
  const soreness = Math.max(1, Math.min(5, checkIn.soreness));
  const stress = Math.max(1, Math.min(5, checkIn.stress));

  let score = Math.round(((energy + (6 - soreness) + (6 - stress)) / 15) * 100);
  if (sleepMinutesToday > 0 && sleepMinutesToday < 360) {
    score = Math.max(15, score - 10);
  }

  let tier: ReadinessTier = "MODERATE";
  let summary = "Steady day - match target reps and keep technique crisp.";
  if (score >= 80) {
    tier = "PEAK";
    summary = "High readiness - green light to push top sets and PRs.";
  } else if (score >= 65) {
    tier = "GOOD";
    summary = "Good readiness - follow standard double progression.";
  } else if (score < 45) {
    tier = "LOW";
    summary = "Low readiness - ~10% lighter load and extra RIR suggested.";
  }

  return { score, tier, summary };
}

const INJURY_SYNONYMS: Record<string, readonly string[]> = {
  shoulder: ["shoulder", "rotator", "ac joint", "deltoid", "impingement"],
  "lower back": ["lower back", "lumbar", "spine", "disc", "sciatica", "back pain", "back"],
  knee: ["knee", "knees", "patella", "patellar", "meniscus", "acl", "mcl"],
  wrist: ["wrist", "wrists", "carpal"],
  elbow: ["elbow", "elbows", "epicondylitis", "tennis elbow", "golfer"],
  ankle: ["ankle", "ankles", "achilles"],
};

export interface ExerciseInjuryCheck {
  matchingFlags: string[];
  warning: string | null;
}

/**
 * Deterministic injury-flag check enforced in code against profile.injuries.
 */
export function checkExerciseInjurySafety(
  injuryFlags: readonly string[],
  userInjuries: readonly string[],
): ExerciseInjuryCheck {
  if (injuryFlags.length === 0 || userInjuries.length === 0) {
    return { matchingFlags: [], warning: null };
  }

  const normalizedUser = userInjuries
    .map((u) => u.trim().toLowerCase())
    .filter((u) => u.length > 0);

  const matches: string[] = [];
  for (const rawFlag of injuryFlags) {
    const flag = rawFlag.trim().toLowerCase();
    if (!flag) continue;
    const synonyms = INJURY_SYNONYMS[flag] ?? [flag];
    const hit = normalizedUser.some(
      (inj) =>
        inj.includes(flag) ||
        flag.includes(inj) ||
        synonyms.some((syn) => inj.includes(syn)),
    );
    if (hit && !matches.includes(flag)) {
      matches.push(flag);
    }
  }

  if (matches.length === 0) {
    return { matchingFlags: [], warning: null };
  }

  return {
    matchingFlags: matches,
    warning: `Injury caution: ${matches.join(", ")}`,
  };
}

export function isExerciseEquipmentCompatible(
  exerciseEquipment: readonly EquipmentType[],
  userEquipment: EquipmentType | null,
): boolean {
  if (!userEquipment || userEquipment === "COMMERCIAL_GYM") return true;
  if (exerciseEquipment.length === 0) return true;
  if (exerciseEquipment.includes(userEquipment)) return true;
  if (userEquipment === "MIXED") {
    return true;
  }
  return false;
}

export interface StarterSplitDay {
  name: string;
  focus: string;
  exerciseSlugs: string[];
}

export interface StarterSplitBlueprint {
  preset: WorkoutSplitPreset;
  label: string;
  description: string;
  days: StarterSplitDay[];
}

export const STARTER_SPLIT_BLUEPRINTS: StarterSplitBlueprint[] = [
  {
    preset: "PPL",
    label: "Push / Pull / Legs (3-day)",
    description: "Classic balanced split hitting every major muscle group cleanly.",
    days: [
      {
        name: "Push A",
        focus: "Chest, Shoulders & Triceps",
        exerciseSlugs: [
          "barbell-bench-press",
          "incline-db-press",
          "seated-db-shoulder-press",
          "db-lateral-raise",
          "cable-triceps-pushdown",
        ],
      },
      {
        name: "Pull A",
        focus: "Back, Rear Delts & Biceps",
        exerciseSlugs: [
          "lat-pulldown",
          "seated-cable-row",
          "chest-supported-db-row",
          "face-pull",
          "hammer-curl",
        ],
      },
      {
        name: "Legs A",
        focus: "Quads, Hamstrings, Glutes & Core",
        exerciseSlugs: [
          "barbell-back-squat",
          "romanian-deadlift-db",
          "bulgarian-split-squat",
          "leg-curl-machine",
          "standing-calf-raise",
          "plank",
        ],
      },
    ],
  },
  {
    preset: "UPPER_LOWER",
    label: "Upper / Lower (4-day)",
    description: "Higher weekly frequency for strength and muscle growth.",
    days: [
      {
        name: "Upper A",
        focus: "Strength Push & Pull",
        exerciseSlugs: [
          "barbell-bench-press",
          "seated-cable-row",
          "seated-db-shoulder-press",
          "lat-pulldown",
          "db-bicep-curl",
          "cable-triceps-pushdown",
        ],
      },
      {
        name: "Lower A",
        focus: "Squat Emphasis",
        exerciseSlugs: [
          "barbell-back-squat",
          "romanian-deadlift-db",
          "leg-press",
          "leg-curl-machine",
          "standing-calf-raise",
          "dead-bug",
        ],
      },
      {
        name: "Upper B",
        focus: "Hypertrophy Angles",
        exerciseSlugs: [
          "incline-db-press",
          "chest-supported-db-row",
          "db-lateral-raise",
          "face-pull",
          "hammer-curl",
          "db-overhead-triceps-ext",
        ],
      },
      {
        name: "Lower B",
        focus: "Hinge & Unilateral",
        exerciseSlugs: [
          "hip-thrust-barbell",
          "goblet-squat",
          "reverse-lunge-db",
          "leg-curl-machine",
          "seated-calf-raise",
          "plank",
        ],
      },
    ],
  },
  {
    preset: "FULL_BODY",
    label: "Full Body (3-day)",
    description: "Efficient 3x/week routine ideal for tight schedules or home setups.",
    days: [
      {
        name: "Full Body A",
        focus: "Squat, Push & Pull",
        exerciseSlugs: [
          "goblet-squat",
          "dumbbell-bench-press",
          "single-arm-db-row",
          "db-lateral-raise",
          "plank",
        ],
      },
      {
        name: "Full Body B",
        focus: "Hinge, Vertical Press & Pull",
        exerciseSlugs: [
          "romanian-deadlift-db",
          "floor-press-db",
          "inverted-row",
          "hammer-curl",
          "dead-bug",
        ],
      },
      {
        name: "Full Body C",
        focus: "Lunge, Glutes & Upper",
        exerciseSlugs: [
          "reverse-lunge-db",
          "push-up",
          "chest-supported-db-row",
          "glute-bridge",
          "standing-calf-raise",
        ],
      },
    ],
  },
];

export interface ExerciseSubstitutionOption {
  id: string;
  slug: string | null;
  name: string;
  primaryMuscle: MuscleGroup;
  equipmentMatch: boolean;
  injuryCheck: ExerciseInjuryCheck;
}

export interface ExerciseView {
  id: string;
  slug: string | null;
  name: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  pattern: MovementPattern;
  equipment: EquipmentType[];
  isCompound: boolean;
  isUnilateral: boolean;
  isBodyweight: boolean;
  injuryFlags: string[];
  defaultRepMin: number;
  defaultRepMax: number;
  defaultSets: number;
  defaultRestSeconds: number;
  incrementKg: number;
  instructions: string | null;
  source: "CURATED" | "CUSTOM";
  equipmentMatch: boolean;
  injuryCheck: ExerciseInjuryCheck;
  substitutions: ExerciseSubstitutionOption[];
}

export interface WorkoutTemplateView {
  id: string;
  name: string;
  focus: string | null;
  orderIndex: number;
  conflictCount: number;
  exercises: Array<{
    id: string;
    exerciseId: string;
    name: string;
    primaryMuscle: MuscleGroup;
    targetSets: number;
    targetRepMin: number;
    targetRepMax: number;
    targetRir: number;
    restSeconds: number;
    injuryCheck: ExerciseInjuryCheck;
  }>;
}

export interface WorkoutSetView {
  id: string;
  setNumber: number;
  weightKg: number;
  reps: number;
  rir: number | null;
  isWarmup: boolean;
  isCompleted: boolean;
  isPr: boolean;
  estimated1RmKg: number | null;
}

export interface WorkoutExerciseView {
  id: string;
  exerciseId: string | null;
  name: string;
  primaryMuscle: MuscleGroup | null;
  isBodyweight: boolean;
  incrementKg: number;
  defaultRestSeconds: number;
  orderIndex: number;
  targetRepMin: number;
  targetRepMax: number;
  targetRir: number;
  notes: string | null;
  injuryCheck: ExerciseInjuryCheck;
  substitutions: ExerciseSubstitutionOption[];
  progression: ProgressionRecommendation;
  best1RmKg: number;
  sets: WorkoutSetView[];
}

export interface WorkoutSessionView {
  id: string;
  templateId: string | null;
  title: string;
  dateIso: string;
  startedAtIso: string;
  completedAtIso: string | null;
  durationMinutes: number | null;
  readinessScore: number | null;
  sessionRpe: number | null;
  notes: string | null;
  totalVolumeKg: number;
  hardSets: number;
  prCount: number;
  exercises: WorkoutExerciseView[];
}

export interface WeeklyVolumeItem {
  muscle: MuscleGroup;
  label: string;
  sets: number;
}

export interface WorkoutHistoryItem {
  id: string;
  title: string;
  dateIso: string;
  durationMinutes: number | null;
  sessionRpe: number | null;
  exerciseCount: number;
  hardSets: number;
  totalVolumeKg: number;
  prCount: number;
}

export interface WorkoutsPageData {
  dateIso: string;
  todayIso: string;
  profile: {
    unitSystem: UnitSystem;
    timezone: string;
    equipment: EquipmentType | null;
    injuries: string[];
    trainingDaysPerWeek: number | null;
  };
  readiness: CheckInReadinessSummary | null;
  stats: {
    workoutsThisWeek: number;
    hardSetsThisWeek: number;
    volumeKgThisWeek: number;
    prsLast30Days: number;
  };
  exercises: ExerciseView[];
  templates: WorkoutTemplateView[];
  dateSessions: WorkoutSessionView[];
  weeklyVolume: WeeklyVolumeItem[];
  history: WorkoutHistoryItem[];
}

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Use YYYY-MM-DD date format." });

export const createStarterSplitSchema = z.object({
  preset: z.enum(WORKOUT_SPLIT_PRESETS),
});

export const createTemplateSchema = z.object({
  name: z.string().trim().min(2, { error: "Enter a template name." }).max(80),
  focus: z.string().trim().max(100).optional().default(""),
  exercises: z
    .array(
      z.object({
        exerciseId: z.string().min(1),
        targetSets: z.number().int().min(1).max(10),
        targetRepMin: z.number().int().min(1).max(60),
        targetRepMax: z.number().int().min(1).max(100),
        targetRir: z.number().int().min(0).max(5).default(2),
        restSeconds: z.number().int().min(15).max(360).default(90),
      }),
    )
    .min(1, { error: "Pick at least 1 exercise." })
    .max(16),
});

export const deleteTemplateSchema = z.object({
  templateId: z.string().min(1),
});

export const startSessionSchema = z.object({
  date: isoDateSchema,
  templateId: z.string().min(1).optional(),
  title: z.string().trim().min(2).max(80).optional(),
  exerciseIds: z.array(z.string().min(1)).max(16).optional(),
});

export const addExerciseToSessionSchema = z.object({
  sessionId: z.string().min(1),
  exerciseId: z.string().min(1),
});

export const swapSessionExerciseSchema = z.object({
  workoutExerciseId: z.string().min(1),
  newExerciseId: z.string().min(1),
});

export const removeSessionExerciseSchema = z.object({
  workoutExerciseId: z.string().min(1),
});

export const addSetSchema = z.object({
  workoutExerciseId: z.string().min(1),
  weightKg: z.number().finite().min(0).max(600).optional(),
  reps: z.number().int().min(0).max(300).optional(),
  rir: z.number().int().min(0).max(5).nullable().optional(),
  isWarmup: z.boolean().optional().default(false),
});

export const updateSetSchema = z.object({
  id: z.string().min(1),
  weightKg: z.number().finite().min(0).max(600),
  reps: z.number().int().min(0).max(300),
  rir: z.number().int().min(0).max(5).nullable(),
  isWarmup: z.boolean(),
  isCompleted: z.boolean(),
});

export const deleteSetSchema = z.object({
  id: z.string().min(1),
});

export const completeSessionSchema = z.object({
  sessionId: z.string().min(1),
  durationMinutes: z.number().int().min(1).max(300).nullable().optional(),
  sessionRpe: z.number().int().min(1).max(10).nullable().optional(),
  notes: z.string().trim().max(400).optional().default(""),
});

export const deleteSessionSchema = z.object({
  sessionId: z.string().min(1),
});

export const createCustomExerciseSchema = z.object({
  name: z.string().trim().min(2, { error: "Enter an exercise name." }).max(100),
  primaryMuscle: z.enum(MUSCLE_GROUPS),
  pattern: z.enum(MOVEMENT_PATTERNS),
  equipment: z.array(z.enum(EQUIPMENT_TYPES)).min(1).max(4),
  isBodyweight: z.boolean().optional().default(false),
  isCompound: z.boolean().optional().default(false),
  injuryFlags: z.array(z.string().trim().max(40)).max(8).optional().default([]),
  defaultRepMin: z.number().int().min(1).max(60).default(8),
  defaultRepMax: z.number().int().min(1).max(100).default(12),
  incrementKg: z.number().finite().min(0.5).max(20).default(2.5),
  instructions: z.string().trim().max(400).optional().default(""),
});
