import { DIET_TYPES, MEAL_TYPES, normalizeAllergens, round1, type MealType } from "@/lib/nutrition";
import {
  GROCERY_CATEGORIES,
  geminiMealEntrySchema,
  geminiWeekPlanSchema,
  normalizeGroceryCategory,
  resolveMealSlots,
  type MealIngredient,
  type PlannerProfileContext,
} from "@/lib/planner";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export function isPlannerAiConfigured(): boolean {
  return Boolean(process.env["GEMINI_API_KEY"]?.trim());
}

export interface GeneratedMealDraft {
  dayIndex: number;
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
  dietType: (typeof DIET_TYPES)[number];
  allergens: string[];
  ingredients: MealIngredient[];
  notes: string | null;
}

const MEAL_ENTRY_SCHEMA = {
  type: "OBJECT",
  required: [
    "dayIndex",
    "mealType",
    "name",
    "cuisineRegion",
    "cookMinutes",
    "servingLabel",
    "servingGrams",
    "calories",
    "proteinG",
    "carbsG",
    "fatG",
    "dietType",
    "allergens",
    "ingredients",
  ],
  properties: {
    dayIndex: { type: "INTEGER" },
    mealType: { type: "STRING", enum: [...MEAL_TYPES] },
    name: { type: "STRING" },
    cuisineRegion: { type: "STRING" },
    cookMinutes: { type: "NUMBER" },
    servingLabel: { type: "STRING" },
    servingGrams: { type: "NUMBER" },
    calories: { type: "NUMBER" },
    proteinG: { type: "NUMBER" },
    carbsG: { type: "NUMBER" },
    fatG: { type: "NUMBER" },
    fiberG: { type: "NUMBER", nullable: true },
    dietType: { type: "STRING", enum: [...DIET_TYPES] },
    allergens: { type: "ARRAY", items: { type: "STRING" } },
    ingredients: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: ["name", "quantity", "unit", "category"],
        properties: {
          name: { type: "STRING" },
          quantity: { type: "NUMBER" },
          unit: { type: "STRING" },
          category: { type: "STRING", enum: [...GROCERY_CATEGORIES] },
        },
      },
    },
    notes: { type: "STRING", nullable: true },
  },
};

const WEEK_PLAN_SCHEMA = {
  type: "OBJECT",
  required: ["entries"],
  properties: {
    summary: { type: "STRING", nullable: true },
    entries: {
      type: "ARRAY",
      items: MEAL_ENTRY_SCHEMA,
    },
  },
};

export type WeekPlanGenResult =
  | { ok: true; model: string; summary: string | null; entries: GeneratedMealDraft[] }
  | { ok: false; error: string };

export type SwapMealGenResult =
  | { ok: true; model: string; entry: GeneratedMealDraft }
  | { ok: false; error: string };

function normalizeMealEntry(raw: {
  dayIndex: number;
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
  fiberG?: number | null;
  dietType: (typeof DIET_TYPES)[number];
  allergens: string[];
  ingredients: Array<{ name: string; quantity: number; unit: string; category: string }>;
  notes?: string | null;
}): GeneratedMealDraft {
  return {
    dayIndex: raw.dayIndex,
    mealType: raw.mealType,
    name: raw.name.trim(),
    cuisineRegion: raw.cuisineRegion.trim(),
    cookMinutes: Math.max(5, Math.round(raw.cookMinutes)),
    servingLabel: raw.servingLabel.trim(),
    servingGrams: round1(raw.servingGrams),
    calories: Math.round(raw.calories),
    proteinG: round1(raw.proteinG),
    carbsG: round1(raw.carbsG),
    fatG: round1(raw.fatG),
    fiberG: raw.fiberG !== undefined && raw.fiberG !== null ? round1(raw.fiberG) : null,
    dietType: raw.dietType,
    allergens: normalizeAllergens(raw.allergens),
    ingredients: raw.ingredients.slice(0, 8).map((ing) => ({
      name: ing.name.trim(),
      quantity: round1(ing.quantity),
      unit: ing.unit.trim().toLowerCase(),
      category: normalizeGroceryCategory(ing.category),
    })),
    notes: raw.notes ? raw.notes.trim() : null,
  };
}

export async function generateWeeklyPlanWithGemini(params: {
  profile: PlannerProfileContext;
  focusNote?: string;
}): Promise<WeekPlanGenResult> {
  const apiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (!apiKey) {
    return {
      ok: false,
      error: "Weekly meal generation activates once a Gemini API key is configured on the server.",
    };
  }

  const model = process.env["GEMINI_MODEL"]?.trim() || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const slots = resolveMealSlots(params.profile.mealsPerDay);
  const { profile } = params;

  const systemLines = [
    "You are VIORA Meal Planner, an evidence-based nutritionist designing practical 7-day meal plans (dayIndex 0=Monday .. 6=Sunday).",
    `Generate EXACTLY ${slots.length * 7} meals covering every dayIndex 0..6 with mealType slots: ${slots.join(", ")}.`,
    `Daily targets per day (aim within +-8% across each day): ${profile.targetCalories} kcal, ${profile.targetProteinG}g protein, ${profile.targetCarbsG}g carbs, ${profile.targetFatG}g fat.`,
    `Hard diet rule: ${profile.dietPreference}. NEVER include meat/fish for VEGETARIAN/VEGAN/EGGETARIAN; NEVER include eggs for VEGETARIAN/VEGAN; NEVER include dairy/honey for VEGAN.`,
    `Allergies to strictly avoid: ${profile.allergies.length > 0 ? profile.allergies.join(", ") : "none"}.`,
    `Disliked foods to avoid: ${profile.dislikedFoods.length > 0 ? profile.dislikedFoods.join(", ") : "none"}.`,
    `Preferred cuisines: ${profile.cuisinePreferences.length > 0 ? profile.cuisinePreferences.join(", ") : "practical everyday Indian & global home cooking"}.`,
    `Keep cookMinutes <= ${profile.maxCookMinutes} for most meals. Reuse staple ingredients smartly across days to reduce grocery waste.`,
    "Ingredients list: keep 2-5 primary measurable items per meal using consistent simple units (g, ml, pcs, tbsp, tsp, cup) and exact category from: Produce, Protein, Dairy, Grains & Pulses, Pantry & Spices, Other.",
    "Standard allergens array: lowercase terms only (dairy, gluten, egg, peanuts, tree nuts, soy, fish, shellfish, sesame).",
    "Keep macros mathematically consistent with calories (P*4 + C*4 + F*9 roughly equals calories).",
    profile.isMinor
      ? "YOUTH SAFETY: User is under 18. Focus strictly on balanced nutrient-dense meals supporting growth and energy; do NOT frame meals around dieting or aggressive deficits."
      : "Keep summary practical and concise (1-2 sentences).",
  ];

  const userPrompt = params.focusNote?.trim()
    ? `Build a balanced 7-day meal plan for week starting ${profile.weekStartIso}. User note: ${params.focusNote.trim()}`
    : `Build a balanced 7-day meal plan for week starting ${profile.weekStartIso}.`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemLines.join("\n") }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: WEEK_PLAN_SCHEMA,
        },
      }),
      signal: AbortSignal.timeout(48_000),
      cache: "no-store",
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error("[planner-ai] Gemini HTTP error:", res.status, errBody.slice(0, 350));
      return { ok: false, error: "Could not generate the meal plan right now. Please try again." };
    }

    const raw = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: unknown; thought?: unknown }> } }>;
    };
    const text = (raw.candidates?.[0]?.content?.parts ?? [])
      .filter((p) => p.thought !== true && typeof p.text === "string")
      .map((p) => p.text as string)
      .join("")
      .trim();

    if (!text) {
      return { ok: false, error: "Meal planner returned an empty response. Please try again." };
    }

    const validated = geminiWeekPlanSchema.safeParse(JSON.parse(text) as unknown);
    if (!validated.success) {
      console.error("[planner-ai] Invalid schema:", validated.error.issues.slice(0, 5));
      return { ok: false, error: "Generated plan was incomplete. Please try generating again." };
    }

    return {
      ok: true,
      model,
      summary: validated.data.summary ?? null,
      entries: validated.data.entries.map(normalizeMealEntry),
    };
  } catch (err) {
    console.error("[planner-ai] Network/parse failure:", err);
    return { ok: false, error: "Connection timeout while building your 7-day plan. Please try again." };
  }
}

export async function generateSwapMealWithGemini(params: {
  profile: PlannerProfileContext;
  currentMeal: {
    dayIndex: number;
    mealType: MealType;
    name: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  };
  note?: string;
}): Promise<SwapMealGenResult> {
  const apiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (!apiKey) {
    return {
      ok: false,
      error: "Meal swapping activates once a Gemini API key is configured on the server.",
    };
  }

  const model = process.env["GEMINI_MODEL"]?.trim() || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const { profile, currentMeal } = params;

  const systemPrompt = [
    "You are VIORA Meal Planner replacing ONE meal in a weekly plan.",
    `Return a DIFFERENT ${currentMeal.mealType} dish for dayIndex=${currentMeal.dayIndex} (do NOT repeat "${currentMeal.name}").`,
    `Match roughly ${Math.round(currentMeal.calories)} kcal, ${Math.round(currentMeal.proteinG)}g P, ${Math.round(currentMeal.carbsG)}g C, ${Math.round(currentMeal.fatG)}g F.`,
    `Hard diet rule: ${profile.dietPreference}. Allergies to avoid: ${profile.allergies.join(", ") || "none"}. Disliked: ${profile.dislikedFoods.join(", ") || "none"}.`,
    `Preferred cuisines: ${profile.cuisinePreferences.join(", ") || "practical home cooking"}. Keep cookMinutes <= ${profile.maxCookMinutes}.`,
    "Include 2-5 concise measurable ingredients using standard units (g, ml, pcs, tbsp, tsp, cup) and categories: Produce, Protein, Dairy, Grains & Pulses, Pantry & Spices, Other.",
  ].join("\n");

  const userText = params.note?.trim()
    ? `Suggest a replacement for "${currentMeal.name}". User preference: ${params.note.trim()}`
    : `Suggest a fresh replacement for "${currentMeal.name}".`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userText }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: MEAL_ENTRY_SCHEMA,
        },
      }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, error: "Could not swap this meal right now. Please try again." };
    }

    const raw = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: unknown; thought?: unknown }> } }>;
    };
    const text = (raw.candidates?.[0]?.content?.parts ?? [])
      .filter((p) => p.thought !== true && typeof p.text === "string")
      .map((p) => p.text as string)
      .join("")
      .trim();

    if (!text) return { ok: false, error: "Swap returned an empty meal. Please retry." };

    const validated = geminiMealEntrySchema.safeParse(JSON.parse(text) as unknown);
    if (!validated.success) {
      return { ok: false, error: "Swap estimate was incomplete. Please try again." };
    }

    const normalized = normalizeMealEntry({
      ...validated.data,
      dayIndex: currentMeal.dayIndex,
      mealType: currentMeal.mealType,
    });

    return { ok: true, model, entry: normalized };
  } catch (err) {
    console.error("[planner-ai] Swap failure:", err);
    return { ok: false, error: "Connection error while swapping meal. Please try again." };
  }
}
