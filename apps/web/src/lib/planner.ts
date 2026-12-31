import { z } from "zod";
import {
  MS_PER_DAY,
  parseIsoDateKey,
  toIsoDateKey,
  type DietPreference,
  type GoalType,
} from "@viora/engine";
import {
  DIET_TYPES,
  MEAL_TYPES,
  round1,
  type FoodSafetyResult,
  type MealType,
} from "@/lib/nutrition";

export const GROCERY_CATEGORIES = [
  "Produce",
  "Protein",
  "Dairy",
  "Grains & Pulses",
  "Pantry & Spices",
  "Other",
] as const;

export type GroceryCategory = (typeof GROCERY_CATEGORIES)[number];

export const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const DAY_FULL_LABELS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export interface MealIngredient {
  name: string;
  quantity: number;
  unit: string;
  category: GroceryCategory;
}

export interface PlannerProfileContext {
  todayIso: string;
  weekStartIso: string;
  goal: GoalType;
  isMinor: boolean;
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
  targetSource: "ADAPTIVE_TDEE" | "ENERGY_PLAN" | "DEFAULT";
  dietPreference: DietPreference;
  allergies: string[];
  dislikedFoods: string[];
  cuisinePreferences: string[];
  mealsPerDay: number;
  maxCookMinutes: number;
  medicalNotesPresent: boolean;
}

export interface MealPlanEntryView {
  id: string;
  dayIndex: number;
  dateIso: string;
  mealType: MealType;
  name: string;
  cuisineRegion: string;
  cookMinutes: number;
  servingLabel: string;
  servingGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  dietType: DietPreference;
  allergens: string[];
  ingredients: MealIngredient[];
  notes: string | null;
  loggedAtIso: string | null;
  safety: FoodSafetyResult;
}

export interface GroceryItemView {
  id: string;
  name: string;
  quantityLabel: string;
  category: GroceryCategory;
  checked: boolean;
  isCustom: boolean;
}

export interface MealPlanView {
  id: string;
  weekStartIso: string;
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
  dietPreference: DietPreference;
  summary: string | null;
  model: string | null;
  updatedAtIso: string;
  entries: MealPlanEntryView[];
  groceryItems: GroceryItemView[];
}

export interface PlannerPageData {
  aiEnabled: boolean;
  profile: PlannerProfileContext;
  plan: MealPlanView | null;
}

export const plannerIsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Use YYYY-MM-DD date format." });

export const generatePlanSchema = z.object({
  weekStartIso: plannerIsoDateSchema,
  focusNote: z
    .string()
    .trim()
    .max(240, { error: "Keep your preference note under 240 characters." })
    .optional(),
});

export const swapMealSchema = z.object({
  entryId: z.string().trim().min(1),
  note: z.string().trim().max(180).optional(),
});

export const markPlanEntryLoggedSchema = z.object({
  entryId: z.string().trim().min(1),
});

export const toggleGroceryItemSchema = z.object({
  itemId: z.string().trim().min(1),
  checked: z.boolean(),
});

export const addGroceryItemSchema = z.object({
  mealPlanId: z.string().trim().min(1),
  name: z
    .string()
    .trim()
    .min(1, { error: "Enter an item name." })
    .max(100, { error: "Keep item name under 100 characters." }),
  quantityLabel: z
    .string()
    .trim()
    .max(40, { error: "Keep quantity under 40 characters." })
    .optional()
    .default("1 pack"),
  category: z.enum(GROCERY_CATEGORIES).optional().default("Other"),
});

export const deleteGroceryItemSchema = z.object({
  itemId: z.string().trim().min(1),
});

export const mealIngredientSchema = z.object({
  name: z.string().trim().min(1).max(80),
  quantity: z.number().finite().min(0).max(10000),
  unit: z.string().trim().min(1).max(24),
  category: z.string().trim().min(1).max(32),
});

export const geminiMealEntrySchema = z.object({
  dayIndex: z.number().int().min(0).max(6),
  mealType: z.enum(MEAL_TYPES),
  name: z.string().trim().min(1).max(140),
  cuisineRegion: z.string().trim().min(1).max(60),
  cookMinutes: z.number().finite().min(0).max(180),
  servingLabel: z.string().trim().min(1).max(80),
  servingGrams: z.number().finite().min(10).max(2000),
  calories: z.number().finite().min(50).max(3000),
  proteinG: z.number().finite().min(0).max(250),
  carbsG: z.number().finite().min(0).max(450),
  fatG: z.number().finite().min(0).max(200),
  fiberG: z.number().finite().min(0).max(100).nullable().optional(),
  dietType: z.enum(DIET_TYPES),
  allergens: z.array(z.string().trim().max(40)).max(12),
  ingredients: z.array(mealIngredientSchema).min(1).max(10),
  notes: z.string().trim().max(200).nullable().optional(),
});

export const geminiWeekPlanSchema = z.object({
  summary: z.string().trim().max(280).nullable().optional(),
  entries: z.array(geminiMealEntrySchema).min(7).max(35),
});

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const parsed = parseIsoDateKey(isoDate);
  if (!parsed) return isoDate;
  return toIsoDateKey(new Date(parsed.getTime() + deltaDays * MS_PER_DAY));
}

export function getMondayIso(isoDate: string): string {
  const parsed = parseIsoDateKey(isoDate);
  if (!parsed) return isoDate;
  const dow = parsed.getUTCDay(); // 0=Sun, 1=Mon...
  const diff = dow === 0 ? -6 : 1 - dow;
  return toIsoDateKey(new Date(parsed.getTime() + diff * MS_PER_DAY));
}

export function resolveMealSlots(mealsPerDay: number | null): MealType[] {
  if (mealsPerDay !== null && mealsPerDay <= 2) {
    return ["LUNCH", "DINNER"];
  }
  if (mealsPerDay !== null && mealsPerDay >= 4) {
    return ["BREAKFAST", "LUNCH", "SNACK", "DINNER"];
  }
  return ["BREAKFAST", "LUNCH", "DINNER"];
}

export function normalizeGroceryCategory(raw: string): GroceryCategory {
  const s = raw.trim().toLowerCase();
  if (s.includes("produce") || s.includes("veg") || s.includes("fruit") || s.includes("herb")) {
    return "Produce";
  }
  if (s.includes("protein") || s.includes("meat") || s.includes("fish") || s.includes("egg") || s.includes("tofu") || s.includes("poultry")) {
    return "Protein";
  }
  if (s.includes("dairy") || s.includes("milk") || s.includes("cheese") || s.includes("curd") || s.includes("yogurt") || s.includes("paneer")) {
    return "Dairy";
  }
  if (s.includes("grain") || s.includes("pulse") || s.includes("dal") || s.includes("lentil") || s.includes("rice") || s.includes("bread") || s.includes("oat") || s.includes("pasta") || s.includes("flour")) {
    return "Grains & Pulses";
  }
  if (s.includes("pantry") || s.includes("spice") || s.includes("oil") || s.includes("sauce") || s.includes("condiment") || s.includes("nut") || s.includes("seed")) {
    return "Pantry & Spices";
  }
  return "Other";
}

function normalizeUnitAndQty(quantity: number, rawUnit: string): { quantity: number; unit: string } {
  const u = rawUnit.trim().toLowerCase().replace(/\.$/, "");
  const qty = Number.isFinite(quantity) && quantity >= 0 ? quantity : 0;

  if (u === "kg" || u === "kilogram" || u === "kilograms") {
    return { quantity: qty * 1000, unit: "g" };
  }
  if (u === "g" || u === "gm" || u === "gms" || u === "gram" || u === "grams") {
    return { quantity: qty, unit: "g" };
  }
  if (u === "l" || u === "liter" || u === "liters" || u === "litre" || u === "litres") {
    return { quantity: qty * 1000, unit: "ml" };
  }
  if (u === "ml" || u === "milliliter" || u === "milliliters") {
    return { quantity: qty, unit: "ml" };
  }
  if (u === "tbsp" || u === "tablespoon" || u === "tablespoons") {
    return { quantity: qty, unit: "tbsp" };
  }
  if (u === "tsp" || u === "teaspoon" || u === "teaspoons") {
    return { quantity: qty, unit: "tsp" };
  }
  if (u === "cup" || u === "cups") {
    return { quantity: qty, unit: "cup" };
  }
  if (u === "pc" || u === "pcs" || u === "piece" || u === "pieces" || u === "whole" || u === "unit" || u === "units") {
    return { quantity: qty, unit: "pcs" };
  }
  if (u === "slice" || u === "slices") {
    return { quantity: qty, unit: "slices" };
  }
  return { quantity: qty, unit: u || "pcs" };
}

function formatAggregatedQuantity(total: number, unit: string): string {
  if (total <= 0) return "as needed";
  if (unit === "g" && total >= 1000) {
    return `${round1(total / 1000)} kg`;
  }
  if (unit === "ml" && total >= 1000) {
    return `${round1(total / 1000)} L`;
  }
  const rounded = total >= 20 ? Math.round(total) : round1(total);
  return `${rounded} ${unit}`;
}

function titleCase(str: string): string {
  const clean = str.trim().replace(/\s+/g, " ");
  if (!clean) return "";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function parseIngredientsJson(raw: string): MealIngredient[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: MealIngredient[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const name = typeof obj["name"] === "string" ? obj["name"].trim() : "";
      const qty = typeof obj["quantity"] === "number" && Number.isFinite(obj["quantity"]) ? obj["quantity"] : 0;
      const unit = typeof obj["unit"] === "string" ? obj["unit"].trim() : "pcs";
      const cat = typeof obj["category"] === "string" ? normalizeGroceryCategory(obj["category"]) : "Other";
      if (name) {
        out.push({ name, quantity: qty, unit, category: cat });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export interface AggregatedGroceryRow {
  name: string;
  quantityLabel: string;
  category: GroceryCategory;
}

/**
 * Deterministically aggregates ingredient arrays across all weekly meals,
 * converting kg->g and L->ml before grouping by normalized (name, unit).
 */
export function aggregateGroceryItems(
  mealIngredients: ReadonlyArray<ReadonlyArray<MealIngredient>>,
): AggregatedGroceryRow[] {
  const buckets = new Map<
    string,
    { name: string; totalQty: number; unit: string; category: GroceryCategory }
  >();

  for (const list of mealIngredients) {
    for (const raw of list) {
      const cleanName = raw.name.trim().replace(/\s+/g, " ");
      if (!cleanName) continue;
      const { quantity, unit } = normalizeUnitAndQty(raw.quantity, raw.unit);
      const key = `${cleanName.toLowerCase()}::${unit}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.totalQty += quantity;
      } else {
        buckets.set(key, {
          name: titleCase(cleanName),
          totalQty: quantity,
          unit,
          category: normalizeGroceryCategory(raw.category),
        });
      }
    }
  }

  const catRank = new Map<GroceryCategory, number>(
    GROCERY_CATEGORIES.map((c, idx) => [c, idx]),
  );

  return Array.from(buckets.values())
    .sort((a, b) => {
      const cr = (catRank.get(a.category) ?? 99) - (catRank.get(b.category) ?? 99);
      if (cr !== 0) return cr;
      return a.name.localeCompare(b.name);
    })
    .map((entry) => ({
      name: entry.name,
      quantityLabel: formatAggregatedQuantity(entry.totalQty, entry.unit),
      category: entry.category,
    }));
}

export const clearCheckedGroceriesSchema = z.object({
  mealPlanId: z.string().trim().min(1),
});

export function formatGroceryListForCopy(
  weekStartIso: string,
  items: ReadonlyArray<{ name: string; quantityLabel: string; category: string; checked: boolean }>,
): string {
  const remaining = items.filter((item) => !item.checked);
  if (remaining.length === 0) {
    return `VIORA Grocery List (Week of ${weekStartIso})\nAll items checked off!`;
  }
  const byCat = new Map<string, Array<{ name: string; quantityLabel: string }>>();
  for (const item of remaining) {
    const list = byCat.get(item.category) ?? [];
    list.push({ name: item.name, quantityLabel: item.quantityLabel });
    byCat.set(item.category, list);
  }
  const lines: string[] = [`VIORA Grocery List (Week of ${weekStartIso})`];
  for (const cat of GROCERY_CATEGORIES) {
    const list = byCat.get(cat);
    if (!list || list.length === 0) continue;
    lines.push(`\n${cat}`);
    for (const row of list) {
      lines.push(`- [ ] ${row.name} (${row.quantityLabel})`);
    }
  }
  return lines.join("\n");
}
