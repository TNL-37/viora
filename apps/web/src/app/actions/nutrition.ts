"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@viora/db";
import { parseIsoDateKey } from "@viora/engine";
import { auth } from "@/auth";
import {
  aiEstimateRequestSchema,
  aiMealBatchSchema,
  customFoodSchema,
  deleteMealItemSchema,
  logExternalFoodSchema,
  logLocalFoodSchema,
  normalizeAllergens,
  quickRelogSchema,
  scaleFoodNutrition,
  updateMealItemSchema,
  type AiFoodDraftItem,
  type FoodSearchItem,
  type MealType,
} from "@/lib/nutrition";
import { validateVisionUpload } from "@/lib/food-vision";
import {
  estimateMealFromPhotoWithGemini,
  estimateMealWithGemini,
  searchOpenFoodFacts,
} from "@/lib/nutrition-providers";
import {
  getUserFoodSafetyProfile,
  searchLocalFoods,
} from "@/lib/nutrition-queries";

type ActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

const AI_RATE_WINDOW_MS = 5 * 60_000;
const AI_RATE_MAX_REQUESTS = 12;
const aiTimestampsByUser = new Map<string, number[]>();

function isAiRateLimited(userId: string, nowMs: number): boolean {
  const cutoff = nowMs - AI_RATE_WINDOW_MS;
  const recent = (aiTimestampsByUser.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= AI_RATE_MAX_REQUESTS) {
    aiTimestampsByUser.set(userId, recent);
    return true;
  }
  recent.push(nowMs);
  aiTimestampsByUser.set(userId, recent);
  return false;
}

function revalidateNutritionRoutes() {
  revalidatePath("/nutrition");
  revalidatePath("/dashboard");
  revalidatePath("/logs");
}

async function getOrCreateMealLog(userId: string, date: Date, mealType: MealType) {
  const existing = await prisma.mealLog.findFirst({
    where: { userId, date, mealType },
    select: { id: true },
  });
  if (existing) return existing;
  return prisma.mealLog.create({
    data: { userId, date, mealType },
    select: { id: true },
  });
}

export async function searchGlobalFoodsAction(
  rawQuery: string,
): Promise<ActionResult<{ local: FoodSearchItem[]; global: FoodSearchItem[] }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const query = typeof rawQuery === "string" ? rawQuery.trim() : "";
  if (query.length < 2) {
    return { ok: false, error: "Type at least 2 characters to search worldwide foods." };
  }

  const profile = await getUserFoodSafetyProfile(userId);
  if (!profile) return { ok: false, error: "Complete onboarding first." };

  const [local, offResults] = await Promise.all([
    searchLocalFoods(userId, query, profile, 40),
    searchOpenFoodFacts(query, profile),
  ]);

  const localCodes = new Set(
    local.map((item) => item.externalCode).filter((c): c is string => c !== null),
  );
  const global = offResults.filter(
    (item) => item.externalCode === null || !localCodes.has(item.externalCode),
  );

  return { ok: true, local, global };
}

export async function estimateMealWithAiAction(
  rawInput: unknown,
): Promise<ActionResult<{ items: AiFoodDraftItem[]; model: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = aiEstimateRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Enter a valid meal description.",
    };
  }

  if (isAiRateLimited(userId, Date.now())) {
    return {
      ok: false,
      error: "Too many AI lookups in a short span. Please wait a minute and try again.",
    };
  }

  const profile = await getUserFoodSafetyProfile(userId);
  if (!profile) return { ok: false, error: "Complete onboarding first." };

  const result = await estimateMealWithGemini(parsed.data.prompt, profile);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  return { ok: true, items: result.items, model: result.model };
}

export async function estimateMealFromPhotoAction(
  formData: FormData,
): Promise<
  ActionResult<{
    items: AiFoodDraftItem[];
    model: string;
    mealSummary: string | null;
  }>
> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  if (isAiRateLimited(userId, Date.now())) {
    return {
      ok: false,
      error: "Too many AI lookups in a short span. Please wait a minute and try again.",
    };
  }

  const fileEntry = formData.get("photo");
  if (!(fileEntry instanceof File)) {
    return { ok: false, error: "Choose a meal photo to scan." };
  }

  const noteEntry = formData.get("note");
  const rawNote = typeof noteEntry === "string" ? noteEntry : "";

  const arrayBuf = await fileEntry.arrayBuffer();
  const bytes = new Uint8Array(arrayBuf);
  const validation = validateVisionUpload({
    bytes,
    declaredMime: fileEntry.type,
    note: rawNote,
  });

  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const profile = await getUserFoodSafetyProfile(userId);
  if (!profile) return { ok: false, error: "Complete onboarding first." };

  const base64Data = Buffer.from(bytes).toString("base64");
  const result = await estimateMealFromPhotoWithGemini({
    base64Data,
    mimeType: validation.mimeType,
    note: validation.note,
    profile,
  });

  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  return {
    ok: true,
    items: result.items,
    model: result.model,
    mealSummary: result.mealSummary,
  };
}

export async function logFoodItemAction(
  rawInput: unknown,
): Promise<ActionResult<{ id: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = logLocalFoodSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "Invalid food entry." };
  }

  const dateObj = parseIsoDateKey(parsed.data.date);
  if (!dateObj) return { ok: false, error: "Invalid date." };

  const food = await prisma.foodItem.findFirst({
    where: {
      id: parsed.data.foodItemId,
      isArchived: false,
      OR: [{ userId: null }, { userId }],
    },
  });
  if (!food) return { ok: false, error: "Food item not found." };

  const scaled = scaleFoodNutrition(food, parsed.data.servings);
  const mealLog = await getOrCreateMealLog(userId, dateObj, parsed.data.mealType);

  const created = await prisma.mealLogItem.create({
    data: {
      mealLogId: mealLog.id,
      foodItemId: food.id,
      name: food.name,
      servingLabel: food.servingLabel,
      servings: scaled.servings,
      grams: scaled.grams,
      calories: scaled.calories,
      proteinG: scaled.proteinG,
      carbsG: scaled.carbsG,
      fatG: scaled.fatG,
      fiberG: scaled.fiberG,
      confidence: food.confidence,
      uncertaintyPct: food.uncertaintyPct,
      caloriesMin: scaled.caloriesMin,
      caloriesMax: scaled.caloriesMax,
    },
    select: { id: true },
  });

  revalidateNutritionRoutes();
  return { ok: true, id: created.id };
}

export async function logExternalFoodAction(
  rawInput: unknown,
): Promise<ActionResult<{ id: string; foodItemId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = logExternalFoodSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "Invalid global food data." };
  }

  const dateObj = parseIsoDateKey(parsed.data.date);
  if (!dateObj) return { ok: false, error: "Invalid date." };

  const f = parsed.data.food;
  const slug = `off-${f.externalCode}`;
  const allergens = normalizeAllergens(f.allergens);
  const storedDiet = f.dietType ?? "NON_VEGETARIAN";

  // Cache global Open Food Facts item into Postgres for instant future lookups
  const cached = await prisma.foodItem.upsert({
    where: { slug },
    create: {
      slug,
      userId: null,
      name: f.name,
      brand: f.brand ?? null,
      category: f.category,
      region: f.region ?? "Global",
      servingLabel: f.servingLabel,
      servingGrams: f.servingGrams,
      caloriesPerServing: f.caloriesPerServing,
      proteinG: f.proteinG,
      carbsG: f.carbsG,
      fatG: f.fatG,
      fiberG: f.fiberG ?? null,
      dietType: storedDiet,
      allergens,
      source: "BARCODE",
      confidence: f.confidence,
      uncertaintyPct: f.uncertaintyPct,
      isArchived: false,
    },
    update: {
      name: f.name,
      brand: f.brand ?? null,
      servingLabel: f.servingLabel,
      servingGrams: f.servingGrams,
      caloriesPerServing: f.caloriesPerServing,
      proteinG: f.proteinG,
      carbsG: f.carbsG,
      fatG: f.fatG,
      fiberG: f.fiberG ?? null,
      allergens,
    },
  });

  const scaled = scaleFoodNutrition(cached, parsed.data.servings);
  const mealLog = await getOrCreateMealLog(userId, dateObj, parsed.data.mealType);

  const created = await prisma.mealLogItem.create({
    data: {
      mealLogId: mealLog.id,
      foodItemId: cached.id,
      name: cached.name,
      servingLabel: cached.servingLabel,
      servings: scaled.servings,
      grams: scaled.grams,
      calories: scaled.calories,
      proteinG: scaled.proteinG,
      carbsG: scaled.carbsG,
      fatG: scaled.fatG,
      fiberG: scaled.fiberG,
      confidence: cached.confidence,
      uncertaintyPct: cached.uncertaintyPct,
      caloriesMin: scaled.caloriesMin,
      caloriesMax: scaled.caloriesMax,
    },
    select: { id: true },
  });

  revalidateNutritionRoutes();
  return { ok: true, id: created.id, foodItemId: cached.id };
}

export async function logAiMealBatchAction(
  rawInput: unknown,
): Promise<ActionResult<{ count: number }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = aiMealBatchSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid AI meal items.",
    };
  }

  const dateObj = parseIsoDateKey(parsed.data.date);
  if (!dateObj) return { ok: false, error: "Invalid date." };

  const mealLog = await getOrCreateMealLog(userId, dateObj, parsed.data.mealType);

  for (const item of parsed.data.items) {
    const allergens = normalizeAllergens(item.allergens);
    let foodItemId: string | null = null;

    if (parsed.data.saveToLibrary) {
      const existing = await prisma.foodItem.findFirst({
        where: {
          userId,
          source: "AI_ESTIMATE",
          name: { equals: item.name, mode: "insensitive" },
          isArchived: false,
        },
        select: { id: true },
      });

      if (existing) {
        foodItemId = existing.id;
      } else {
        const saved = await prisma.foodItem.create({
          data: {
            userId,
            name: item.name,
            category: "AI Estimated",
            region: item.cuisineRegion || "Global",
            servingLabel: item.servingLabel,
            servingGrams: item.servingGrams,
            caloriesPerServing: item.caloriesPerServing,
            proteinG: item.proteinG,
            carbsG: item.carbsG,
            fatG: item.fatG,
            fiberG: item.fiberG ?? null,
            dietType: item.dietType,
            allergens,
            source: "AI_ESTIMATE",
            confidence: item.confidence,
            uncertaintyPct: item.uncertaintyPct,
            isArchived: false,
          },
          select: { id: true },
        });
        foodItemId = saved.id;
      }
    }

    const scaled = scaleFoodNutrition(
      {
        servingGrams: item.servingGrams,
        caloriesPerServing: item.caloriesPerServing,
        proteinG: item.proteinG,
        carbsG: item.carbsG,
        fatG: item.fatG,
        fiberG: item.fiberG ?? null,
        uncertaintyPct: item.uncertaintyPct,
      },
      item.servings,
    );

    await prisma.mealLogItem.create({
      data: {
        mealLogId: mealLog.id,
        foodItemId,
        name: item.name,
        servingLabel: item.servingLabel,
        servings: scaled.servings,
        grams: scaled.grams,
        calories: scaled.calories,
        proteinG: scaled.proteinG,
        carbsG: scaled.carbsG,
        fatG: scaled.fatG,
        fiberG: scaled.fiberG,
        confidence: item.confidence,
        uncertaintyPct: item.uncertaintyPct,
        caloriesMin: scaled.caloriesMin,
        caloriesMax: scaled.caloriesMax,
      },
    });
  }

  revalidateNutritionRoutes();
  return { ok: true, count: parsed.data.items.length };
}

export async function createCustomFoodAction(
  rawInput: unknown,
): Promise<ActionResult<{ foodItemId: string; mealItemId: string | null }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = customFoodSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check your custom food details.",
    };
  }

  const d = parsed.data;
  const allergens = normalizeAllergens(d.allergens);
  const createdFood = await prisma.foodItem.create({
    data: {
      userId,
      name: d.name,
      brand: d.brand || null,
      category: d.category || "Custom",
      region: d.region || "Custom",
      servingLabel: d.servingLabel,
      servingGrams: d.servingGrams,
      caloriesPerServing: d.caloriesPerServing,
      proteinG: d.proteinG,
      carbsG: d.carbsG,
      fatG: d.fatG,
      fiberG: d.fiberG ?? null,
      dietType: d.dietType,
      allergens,
      source: "CUSTOM",
      confidence: "HIGH",
      uncertaintyPct: 5,
      isArchived: false,
    },
    select: {
      id: true,
      name: true,
      servingLabel: true,
      servingGrams: true,
      caloriesPerServing: true,
      proteinG: true,
      carbsG: true,
      fatG: true,
      fiberG: true,
      confidence: true,
      uncertaintyPct: true,
    },
  });

  let mealItemId: string | null = null;
  if (d.logNow && d.date && d.mealType) {
    const dateObj = parseIsoDateKey(d.date);
    if (dateObj) {
      const mealLog = await getOrCreateMealLog(userId, dateObj, d.mealType);
      const scaled = scaleFoodNutrition(createdFood, d.servings);
      const item = await prisma.mealLogItem.create({
        data: {
          mealLogId: mealLog.id,
          foodItemId: createdFood.id,
          name: createdFood.name,
          servingLabel: createdFood.servingLabel,
          servings: scaled.servings,
          grams: scaled.grams,
          calories: scaled.calories,
          proteinG: scaled.proteinG,
          carbsG: scaled.carbsG,
          fatG: scaled.fatG,
          fiberG: scaled.fiberG,
          confidence: createdFood.confidence,
          uncertaintyPct: createdFood.uncertaintyPct,
          caloriesMin: scaled.caloriesMin,
          caloriesMax: scaled.caloriesMax,
        },
        select: { id: true },
      });
      mealItemId = item.id;
    }
  }

  revalidateNutritionRoutes();
  return { ok: true, foodItemId: createdFood.id, mealItemId };
}

export async function updateMealItemServingsAction(
  rawInput: unknown,
): Promise<ActionResult<{ id: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = updateMealItemSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Enter valid servings (0.05-50)." };

  const existing = await prisma.mealLogItem.findFirst({
    where: {
      id: parsed.data.id,
      mealLog: { userId },
    },
  });
  if (!existing) return { ok: false, error: "Meal entry not found." };

  const baseServings = existing.servings > 0 ? existing.servings : 1;
  const scaled = scaleFoodNutrition(
    {
      servingGrams: existing.grams / baseServings,
      caloriesPerServing: existing.calories / baseServings,
      proteinG: existing.proteinG / baseServings,
      carbsG: existing.carbsG / baseServings,
      fatG: existing.fatG / baseServings,
      fiberG: existing.fiberG !== null ? existing.fiberG / baseServings : null,
      uncertaintyPct: existing.uncertaintyPct,
    },
    parsed.data.servings,
  );

  await prisma.mealLogItem.update({
    where: { id: existing.id },
    data: {
      servings: scaled.servings,
      grams: scaled.grams,
      calories: scaled.calories,
      proteinG: scaled.proteinG,
      carbsG: scaled.carbsG,
      fatG: scaled.fatG,
      fiberG: scaled.fiberG,
      caloriesMin: scaled.caloriesMin,
      caloriesMax: scaled.caloriesMax,
    },
  });

  revalidateNutritionRoutes();
  return { ok: true, id: existing.id };
}

export async function deleteMealItemAction(
  rawInput: unknown,
): Promise<ActionResult<{ deletedId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = deleteMealItemSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid meal item." };

  const existing = await prisma.mealLogItem.findFirst({
    where: {
      id: parsed.data.id,
      mealLog: { userId },
    },
    select: { id: true, mealLogId: true },
  });
  if (!existing) return { ok: false, error: "Meal entry not found." };

  await prisma.mealLogItem.delete({ where: { id: existing.id } });

  const remaining = await prisma.mealLogItem.count({
    where: { mealLogId: existing.mealLogId },
  });
  if (remaining === 0) {
    await prisma.mealLog.delete({ where: { id: existing.mealLogId } }).catch(() => undefined);
  }

  revalidateNutritionRoutes();
  return { ok: true, deletedId: existing.id };
}

export async function quickRelogItemAction(
  rawInput: unknown,
): Promise<ActionResult<{ id: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = quickRelogSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid quick re-log request." };

  const dateObj = parseIsoDateKey(parsed.data.date);
  if (!dateObj) return { ok: false, error: "Invalid date." };

  const source = await prisma.mealLogItem.findFirst({
    where: {
      id: parsed.data.sourceMealItemId,
      mealLog: { userId },
    },
  });
  if (!source) return { ok: false, error: "Source item not found." };

  const mealLog = await getOrCreateMealLog(userId, dateObj, parsed.data.mealType);
  const created = await prisma.mealLogItem.create({
    data: {
      mealLogId: mealLog.id,
      foodItemId: source.foodItemId,
      name: source.name,
      servingLabel: source.servingLabel,
      servings: source.servings,
      grams: source.grams,
      calories: source.calories,
      proteinG: source.proteinG,
      carbsG: source.carbsG,
      fatG: source.fatG,
      fiberG: source.fiberG,
      confidence: source.confidence,
      uncertaintyPct: source.uncertaintyPct,
      caloriesMin: source.caloriesMin,
      caloriesMax: source.caloriesMax,
    },
    select: { id: true },
  });

  revalidateNutritionRoutes();
  return { ok: true, id: created.id };
}
