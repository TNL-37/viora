import { z } from "zod";

export const MEAL_TYPES = ["BREAKFAST", "LUNCH", "DINNER", "SNACK"] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const DIET_TYPES = [
  "VEGAN",
  "VEGETARIAN",
  "EGGETARIAN",
  "NON_VEGETARIAN",
] as const;
export type DietPreference = (typeof DIET_TYPES)[number];

export const FOOD_SOURCES = [
  "CURATED",
  "CUSTOM",
  "AI_ESTIMATE",
  "BARCODE",
] as const;
export type FoodSource = (typeof FOOD_SOURCES)[number];

export const FOOD_CONFIDENCE_LEVELS = ["HIGH", "MEDIUM", "LOW"] as const;
export type FoodConfidence = (typeof FOOD_CONFIDENCE_LEVELS)[number];

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  BREAKFAST: "Breakfast",
  LUNCH: "Lunch",
  DINNER: "Dinner",
  SNACK: "Snack",
};

export const DIET_LABELS: Record<DietPreference, string> = {
  VEGAN: "Vegan",
  VEGETARIAN: "Veg",
  EGGETARIAN: "Egg",
  NON_VEGETARIAN: "Non-veg",
};

export const ALLERGEN_OPTIONS = [
  "dairy",
  "gluten",
  "egg",
  "peanuts",
  "tree nuts",
  "soy",
  "fish",
  "shellfish",
  "sesame",
] as const;

const ALLERGEN_SYNONYMS: Record<string, readonly string[]> = {
  dairy: ["dairy", "milk", "lactose", "whey", "casein", "butter", "cheese", "cream", "ghee", "curd", "paneer"],
  gluten: ["gluten", "wheat", "barley", "rye", "maida", "semolina"],
  egg: ["egg", "eggs", "egg white", "egg yolk", "mayonnaise"],
  peanuts: ["peanut", "peanuts", "groundnut", "groundnuts"],
  "tree nuts": ["tree nut", "tree nuts", "nuts", "almond", "almonds", "cashew", "cashews", "walnut", "pistachio", "hazelnut", "pecan"],
  soy: ["soy", "soya", "soybean", "soybeans", "tofu"],
  fish: ["fish", "salmon", "tuna", "rohu", "cod", "anchovy"],
  shellfish: ["shellfish", "shrimp", "prawn", "prawns", "crab", "lobster", "crustacean", "crustaceans", "mollusc", "molluscs"],
  sesame: ["sesame", "tahini", "til"],
};

const DIET_RANK: Record<DietPreference, number> = {
  VEGAN: 0,
  VEGETARIAN: 1,
  EGGETARIAN: 2,
  NON_VEGETARIAN: 3,
};

export function normalizeToken(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeAllergens(values: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of values) {
    const cleaned = normalizeToken(raw.replace(/^en:/, ""));
    if (!cleaned) continue;
    let matched = false;
    for (const [canonical, synonyms] of Object.entries(ALLERGEN_SYNONYMS)) {
      if (synonyms.includes(cleaned)) {
        out.add(canonical);
        matched = true;
        break;
      }
    }
    if (!matched) out.add(cleaned);
  }
  return Array.from(out);
}

export interface FoodSafetyResult {
  allergenMatches: string[];
  dietConflict: boolean;
  warnings: string[];
}

/**
 * Deterministic allergen & diet check enforced strictly in code (never left to AI).
 */
export function checkFoodSafety(
  food: { allergens: readonly string[]; dietType: DietPreference | null },
  profile: { allergies: readonly string[]; dietPreference: DietPreference },
): FoodSafetyResult {
  const userAllergens = normalizeAllergens(profile.allergies);
  const foodAllergens = normalizeAllergens(food.allergens);
  const foodAllergenSet = new Set(foodAllergens);

  const allergenMatches: string[] = [];
  for (const ua of userAllergens) {
    if (foodAllergenSet.has(ua)) {
      allergenMatches.push(ua);
      continue;
    }
    const synonyms = ALLERGEN_SYNONYMS[ua] ?? [];
    if (foodAllergens.some((fa) => fa.includes(ua) || ua.includes(fa) || synonyms.includes(fa))) {
      allergenMatches.push(ua);
    }
  }

  const dietConflict =
    food.dietType !== null &&
    DIET_RANK[food.dietType] > DIET_RANK[profile.dietPreference];

  const warnings: string[] = [];
  if (allergenMatches.length > 0) {
    warnings.push(`Allergen alert: ${allergenMatches.join(", ")}`);
  }
  if (dietConflict && food.dietType !== null) {
    warnings.push(
      `Diet conflict: marked ${DIET_LABELS[food.dietType]} (profile: ${DIET_LABELS[profile.dietPreference]})`,
    );
  }

  return { allergenMatches, dietConflict, warnings };
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function computeCalorieBand(
  calories: number,
  uncertaintyPct: number,
): { caloriesMin: number; caloriesMax: number } {
  const safeCal = Math.max(0, calories);
  const pct = Math.max(0, Math.min(50, uncertaintyPct));
  return {
    caloriesMin: Math.max(0, Math.round(safeCal * (1 - pct / 100))),
    caloriesMax: Math.round(safeCal * (1 + pct / 100)),
  };
}

export function scaleFoodNutrition(
  base: {
    servingGrams: number;
    caloriesPerServing: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number | null;
    uncertaintyPct: number;
  },
  servings: number,
) {
  const safeServings = Math.max(0.05, Math.min(50, servings));
  const calories = round1(base.caloriesPerServing * safeServings);
  const band = computeCalorieBand(calories, base.uncertaintyPct);
  return {
    servings: Math.round(safeServings * 100) / 100,
    grams: round1(base.servingGrams * safeServings),
    calories,
    proteinG: round1(base.proteinG * safeServings),
    carbsG: round1(base.carbsG * safeServings),
    fatG: round1(base.fatG * safeServings),
    fiberG: base.fiberG !== null ? round1(base.fiberG * safeServings) : null,
    caloriesMin: band.caloriesMin,
    caloriesMax: band.caloriesMax,
  };
}

export interface NutritionTotals {
  calories: number;
  caloriesMin: number;
  caloriesMax: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
}

export function sumNutritionTotals(
  items: ReadonlyArray<{
    calories: number;
    caloriesMin: number;
    caloriesMax: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number | null;
  }>,
): NutritionTotals {
  let calories = 0;
  let caloriesMin = 0;
  let caloriesMax = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;
  let fiberG = 0;
  for (const item of items) {
    calories += item.calories;
    caloriesMin += item.caloriesMin;
    caloriesMax += item.caloriesMax;
    proteinG += item.proteinG;
    carbsG += item.carbsG;
    fatG += item.fatG;
    fiberG += item.fiberG ?? 0;
  }
  return {
    calories: Math.round(calories),
    caloriesMin: Math.round(caloriesMin),
    caloriesMax: Math.round(caloriesMax),
    proteinG: round1(proteinG),
    carbsG: round1(carbsG),
    fatG: round1(fatG),
    fiberG: round1(fiberG),
  };
}

export interface FoodSearchItem {
  key: string;
  origin: "LOCAL" | "OPEN_FOOD_FACTS";
  localId: string | null;
  externalCode: string | null;
  name: string;
  brand: string | null;
  category: string;
  region: string | null;
  servingLabel: string;
  servingGrams: number;
  caloriesPerServing: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  dietType: DietPreference | null;
  allergens: string[];
  source: FoodSource;
  confidence: FoodConfidence;
  uncertaintyPct: number;
  safety: FoodSafetyResult;
}

export interface AiFoodDraftItem {
  name: string;
  cuisineRegion: string;
  servingLabel: string;
  servingGrams: number;
  caloriesPerServing: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  dietType: DietPreference;
  allergens: string[];
  confidence: FoodConfidence;
  uncertaintyPct: number;
  notes: string | null;
  safety: FoodSafetyResult;
}

export interface MealItemView {
  id: string;
  mealLogId: string;
  foodItemId: string | null;
  name: string;
  servingLabel: string;
  servings: number;
  grams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  confidence: FoodConfidence;
  uncertaintyPct: number;
  caloriesMin: number;
  caloriesMax: number;
  allergens: string[];
  dietType: DietPreference | null;
  safety: FoodSafetyResult;
}

export interface MealGroupView {
  mealType: MealType;
  items: MealItemView[];
  totals: NutritionTotals;
}

export interface RecentFoodItemView {
  mealItemId: string;
  foodItemId: string | null;
  name: string;
  servingLabel: string;
  servingGrams: number;
  caloriesPerServing: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  confidence: FoodConfidence;
  uncertaintyPct: number;
  lastMealType: MealType;
  allergens: string[];
  dietType: DietPreference | null;
  safety: FoodSafetyResult;
}

export interface DailyCalorieHistoryPoint {
  date: string;
  calories: number;
  caloriesMin: number;
  caloriesMax: number;
  proteinG: number;
  itemCount: number;
}

export interface NutritionPageData {
  dateIso: string;
  todayIso: string;
  profile: {
    userId: string;
    timezone: string;
    dietPreference: DietPreference;
    allergies: string[];
  };
  targets: {
    calories: number;
    calorieMin: number;
    calorieMax: number;
    estimatedTdee: number;
    confidenceTier: "NONE" | "LOW" | "MEDIUM" | "HIGH";
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
    safetyNote: string | null;
    loggedDaysInWindow: number;
  } | null;
  aiEnabled: boolean;
  dayTotals: NutritionTotals;
  meals: MealGroupView[];
  localFoods: FoodSearchItem[];
  recentItems: RecentFoodItemView[];
  history14d: DailyCalorieHistoryPoint[];
}

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Use YYYY-MM-DD date format." });

export const logLocalFoodSchema = z.object({
  date: isoDateSchema,
  mealType: z.enum(MEAL_TYPES),
  foodItemId: z.string().min(1),
  servings: z.number().finite().min(0.05).max(50),
});

export const logExternalFoodSchema = z.object({
  date: isoDateSchema,
  mealType: z.enum(MEAL_TYPES),
  servings: z.number().finite().min(0.05).max(50),
  food: z.object({
    externalCode: z.string().regex(/^[A-Za-z0-9_-]{3,40}$/),
    name: z.string().trim().min(1).max(160),
    brand: z.string().trim().max(120).nullable().optional(),
    category: z.string().trim().min(1).max(80),
    region: z.string().trim().max(80).nullable().optional(),
    servingLabel: z.string().trim().min(1).max(80),
    servingGrams: z.number().finite().min(1).max(2000),
    caloriesPerServing: z.number().finite().min(0).max(5000),
    proteinG: z.number().finite().min(0).max(400),
    carbsG: z.number().finite().min(0).max(800),
    fatG: z.number().finite().min(0).max(400),
    fiberG: z.number().finite().min(0).max(200).nullable().optional(),
    dietType: z.enum(DIET_TYPES).nullable().optional(),
    allergens: z.array(z.string().trim().max(40)).max(20).optional().default([]),
    confidence: z.enum(FOOD_CONFIDENCE_LEVELS).default("MEDIUM"),
    uncertaintyPct: z.number().finite().min(0).max(50).default(10),
  }),
});

export const customFoodSchema = z.object({
  name: z.string().trim().min(2, { error: "Enter a food name." }).max(120),
  brand: z.string().trim().max(80).optional().default(""),
  category: z.string().trim().min(2).max(60).optional().default("Custom"),
  region: z.string().trim().max(60).optional().default("Custom"),
  servingLabel: z.string().trim().min(1, { error: "Enter a serving size." }).max(60),
  servingGrams: z.number().finite().min(1).max(2000),
  caloriesPerServing: z.number().finite().min(0).max(5000),
  proteinG: z.number().finite().min(0).max(400),
  carbsG: z.number().finite().min(0).max(800),
  fatG: z.number().finite().min(0).max(400),
  fiberG: z.number().finite().min(0).max(200).nullable().optional(),
  dietType: z.enum(DIET_TYPES),
  allergens: z.array(z.string().trim().max(40)).max(15).optional().default([]),
  logNow: z.boolean().optional().default(true),
  date: isoDateSchema.optional(),
  mealType: z.enum(MEAL_TYPES).optional(),
  servings: z.number().finite().min(0.05).max(50).optional().default(1),
});

export const aiEstimateRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(3, { error: "Describe what you ate (e.g. 2 bowls dal rice)." })
    .max(400, { error: "Keep your meal description under 400 characters." }),
});

export const aiMealBatchSchema = z.object({
  date: isoDateSchema,
  mealType: z.enum(MEAL_TYPES),
  saveToLibrary: z.boolean().optional().default(true),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(160),
        cuisineRegion: z.string().trim().max(60).optional().default("Global"),
        servingLabel: z.string().trim().min(1).max(80),
        servingGrams: z.number().finite().min(1).max(2000),
        caloriesPerServing: z.number().finite().min(0).max(5000),
        proteinG: z.number().finite().min(0).max(400),
        carbsG: z.number().finite().min(0).max(800),
        fatG: z.number().finite().min(0).max(400),
        fiberG: z.number().finite().min(0).max(200).nullable().optional(),
        dietType: z.enum(DIET_TYPES),
        allergens: z.array(z.string().trim().max(40)).max(15).optional().default([]),
        confidence: z.enum(FOOD_CONFIDENCE_LEVELS),
        uncertaintyPct: z.number().finite().min(5).max(45),
        servings: z.number().finite().min(0.05).max(50),
      }),
    )
    .min(1)
    .max(10),
});

export const updateMealItemSchema = z.object({
  id: z.string().min(1),
  servings: z.number().finite().min(0.05).max(50),
});

export const deleteMealItemSchema = z.object({
  id: z.string().min(1),
});

export const quickRelogSchema = z.object({
  sourceMealItemId: z.string().min(1),
  date: isoDateSchema,
  mealType: z.enum(MEAL_TYPES),
});
