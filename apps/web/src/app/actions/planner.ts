"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@viora/db";
import { parseIsoDateKey } from "@viora/engine";
import { auth } from "@/auth";
import {
  addGroceryItemSchema,
  aggregateGroceryItems,
  clearCheckedGroceriesSchema,
  deleteGroceryItemSchema,
  generatePlanSchema,
  markPlanEntryLoggedSchema,
  parseIngredientsJson,
  swapMealSchema,
  toggleGroceryItemSchema,
} from "@/lib/planner";
import {
  generateSwapMealWithGemini,
  generateWeeklyPlanWithGemini,
} from "@/lib/planner-provider";
import { getPlannerContext } from "@/lib/planner-queries";

type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const PLANNER_RATE_WINDOW_MS = 5 * 60_000;
const PLANNER_RATE_MAX = 8;
const rateMap = new Map<string, number[]>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (rateMap.get(userId) ?? []).filter((ts) => ts > now - PLANNER_RATE_WINDOW_MS);
  if (recent.length >= PLANNER_RATE_MAX) {
    rateMap.set(userId, recent);
    return true;
  }
  recent.push(now);
  rateMap.set(userId, recent);
  return false;
}

async function rebuildAutoGroceryList(mealPlanId: string): Promise<number> {
  const entries = await prisma.mealPlanEntry.findMany({
    where: { mealPlanId },
    select: { ingredientsJson: true },
  });
  const rows = aggregateGroceryItems(entries.map((e) => parseIngredientsJson(e.ingredientsJson)));

  await prisma.$transaction([
    prisma.groceryItem.deleteMany({
      where: { mealPlanId, isCustom: false },
    }),
    ...(rows.length > 0
      ? [
          prisma.groceryItem.createMany({
            data: rows.map((row) => ({
              mealPlanId,
              name: row.name,
              quantityLabel: row.quantityLabel,
              category: row.category,
              checked: false,
              isCustom: false,
            })),
          }),
        ]
      : []),
  ]);

  return rows.length;
}

export async function generateWeeklyMealPlanAction(
  rawInput: unknown,
): Promise<ActionResult<{ planId: string; mealCount: number; groceryCount: number }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = generatePlanSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid week selected." };
  }

  if (isRateLimited(userId)) {
    return { ok: false, error: "Too many plan generations in a short span. Wait a minute and retry." };
  }

  const profile = await getPlannerContext(userId, parsed.data.weekStartIso);
  if (!profile) return { ok: false, error: "Complete onboarding before generating a meal plan." };

  const weekStartDate = parseIsoDateKey(profile.weekStartIso);
  if (!weekStartDate) return { ok: false, error: "Invalid week start date." };

  const ai = await generateWeeklyPlanWithGemini({
    profile,
    focusNote: parsed.data.focusNote,
  });

  if (!ai.ok) {
    return { ok: false, error: ai.error };
  }

  const groceryRows = aggregateGroceryItems(ai.entries.map((e) => e.ingredients));

  const plan = await prisma.mealPlan.upsert({
    where: { userId_weekStart: { userId, weekStart: weekStartDate } },
    update: {
      targetCalories: profile.targetCalories,
      targetProteinG: profile.targetProteinG,
      targetCarbsG: profile.targetCarbsG,
      targetFatG: profile.targetFatG,
      dietPreference: profile.dietPreference,
      summary: ai.summary,
      model: ai.model,
    },
    create: {
      userId,
      weekStart: weekStartDate,
      targetCalories: profile.targetCalories,
      targetProteinG: profile.targetProteinG,
      targetCarbsG: profile.targetCarbsG,
      targetFatG: profile.targetFatG,
      dietPreference: profile.dietPreference,
      summary: ai.summary,
      model: ai.model,
    },
    select: { id: true },
  });

  await prisma.$transaction([
    prisma.mealPlanEntry.deleteMany({ where: { mealPlanId: plan.id } }),
    prisma.groceryItem.deleteMany({ where: { mealPlanId: plan.id, isCustom: false } }),
    prisma.mealPlanEntry.createMany({
      data: ai.entries.map((e) => ({
        mealPlanId: plan.id,
        dayIndex: e.dayIndex,
        mealType: e.mealType,
        name: e.name,
        cuisineRegion: e.cuisineRegion,
        cookMinutes: e.cookMinutes,
        servingLabel: e.servingLabel,
        servingGrams: e.servingGrams,
        calories: e.calories,
        proteinG: e.proteinG,
        carbsG: e.carbsG,
        fatG: e.fatG,
        fiberG: e.fiberG,
        dietType: e.dietType,
        allergens: e.allergens,
        ingredientsJson: JSON.stringify(e.ingredients),
        notes: e.notes,
      })),
    }),
    ...(groceryRows.length > 0
      ? [
          prisma.groceryItem.createMany({
            data: groceryRows.map((row) => ({
              mealPlanId: plan.id,
              name: row.name,
              quantityLabel: row.quantityLabel,
              category: row.category,
              checked: false,
              isCustom: false,
            })),
          }),
        ]
      : []),
  ]);

  revalidatePath("/planner");
  return { ok: true, planId: plan.id, mealCount: ai.entries.length, groceryCount: groceryRows.length };
}

export async function swapMealPlanEntryAction(
  rawInput: unknown,
): Promise<ActionResult<{ name: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = swapMealSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid meal selection." };

  if (isRateLimited(userId)) {
    return { ok: false, error: "Too many AI requests in a short span. Please wait a minute." };
  }

  const existing = await prisma.mealPlanEntry.findFirst({
    where: { id: parsed.data.entryId, mealPlan: { userId } },
    select: {
      id: true,
      mealPlanId: true,
      dayIndex: true,
      mealType: true,
      name: true,
      calories: true,
      proteinG: true,
      carbsG: true,
      fatG: true,
    },
  });
  if (!existing) return { ok: false, error: "Meal not found." };

  const profile = await getPlannerContext(userId);
  if (!profile) return { ok: false, error: "Complete onboarding first." };

  const ai = await generateSwapMealWithGemini({
    profile,
    currentMeal: existing,
    note: parsed.data.note,
  });
  if (!ai.ok) return { ok: false, error: ai.error };

  const e = ai.entry;
  await prisma.mealPlanEntry.update({
    where: { id: existing.id },
    data: {
      name: e.name,
      cuisineRegion: e.cuisineRegion,
      cookMinutes: e.cookMinutes,
      servingLabel: e.servingLabel,
      servingGrams: e.servingGrams,
      calories: e.calories,
      proteinG: e.proteinG,
      carbsG: e.carbsG,
      fatG: e.fatG,
      fiberG: e.fiberG,
      dietType: e.dietType,
      allergens: e.allergens,
      ingredientsJson: JSON.stringify(e.ingredients),
      notes: e.notes,
      loggedAt: null,
    },
  });

  await rebuildAutoGroceryList(existing.mealPlanId);
  revalidatePath("/planner");
  return { ok: true, name: e.name };
}

export async function markPlanEntryLoggedAction(
  rawInput: unknown,
): Promise<ActionResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = markPlanEntryLoggedSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid meal reference." };

  const entry = await prisma.mealPlanEntry.findFirst({
    where: { id: parsed.data.entryId, mealPlan: { userId } },
    select: { id: true },
  });
  if (!entry) return { ok: false, error: "Planned meal not found." };

  await prisma.mealPlanEntry.update({
    where: { id: entry.id },
    data: { loggedAt: new Date() },
  });

  revalidatePath("/planner");
  return { ok: true };
}

export async function rebuildGroceryListAction(mealPlanId: string): Promise<ActionResult<{ count: number }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const plan = await prisma.mealPlan.findFirst({
    where: { id: mealPlanId, userId },
    select: { id: true },
  });
  if (!plan) return { ok: false, error: "Meal plan not found." };

  const count = await rebuildAutoGroceryList(plan.id);
  revalidatePath("/planner");
  return { ok: true, count };
}

export async function toggleGroceryItemAction(rawInput: unknown): Promise<ActionResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = toggleGroceryItemSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid grocery item." };

  const item = await prisma.groceryItem.findFirst({
    where: { id: parsed.data.itemId, mealPlan: { userId } },
    select: { id: true },
  });
  if (!item) return { ok: false, error: "Grocery item not found." };

  await prisma.groceryItem.update({
    where: { id: item.id },
    data: { checked: parsed.data.checked },
  });

  revalidatePath("/planner");
  return { ok: true };
}

export async function addGroceryItemAction(rawInput: unknown): Promise<ActionResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = addGroceryItemSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter a valid grocery item." };
  }

  const plan = await prisma.mealPlan.findFirst({
    where: { id: parsed.data.mealPlanId, userId },
    select: { id: true },
  });
  if (!plan) return { ok: false, error: "Generate a meal plan first." };

  await prisma.groceryItem.create({
    data: {
      mealPlanId: plan.id,
      name: parsed.data.name,
      quantityLabel: parsed.data.quantityLabel || "1 pack",
      category: parsed.data.category,
      checked: false,
      isCustom: true,
    },
  });

  revalidatePath("/planner");
  return { ok: true };
}

export async function deleteGroceryItemAction(rawInput: unknown): Promise<ActionResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = deleteGroceryItemSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid item." };

  await prisma.groceryItem.deleteMany({
    where: { id: parsed.data.itemId, mealPlan: { userId } },
  });

  revalidatePath("/planner");
  return { ok: true };
}

export async function clearCheckedGroceriesAction(
  rawInput: unknown,
): Promise<ActionResult<{ deleted: number }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = clearCheckedGroceriesSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid meal plan." };

  const result = await prisma.groceryItem.deleteMany({
    where: {
      mealPlanId: parsed.data.mealPlanId,
      mealPlan: { userId },
      checked: true,
    },
  });

  revalidatePath("/planner");
  return { ok: true, deleted: result.count };
}
