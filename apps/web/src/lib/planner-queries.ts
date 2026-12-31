import { prisma } from "@viora/db";
import { parseIsoDateKey, toIsoDateKey } from "@viora/engine";
import { computeAgeYearsUtc } from "@/lib/coach";
import { getLogsPageData } from "@/lib/logging-queries";
import { checkFoodSafety } from "@/lib/nutrition";
import {
  getMondayIso,
  normalizeGroceryCategory,
  parseIngredientsJson,
  shiftIsoDate,
  type MealPlanEntryView,
  type MealPlanView,
  type PlannerPageData,
  type PlannerProfileContext,
} from "@/lib/planner";
import { isPlannerAiConfigured } from "@/lib/planner-provider";

const MEAL_TYPE_ORDER: Record<string, number> = {
  BREAKFAST: 0,
  LUNCH: 1,
  SNACK: 2,
  DINNER: 3,
};

export async function getPlannerContext(
  userId: string,
  requestedWeekStartIso?: string,
  now: Date = new Date(),
): Promise<PlannerProfileContext | null> {
  const [logs, userRow, profileRow] = await Promise.all([
    getLogsPageData(userId, now),
    prisma.user.findUnique({
      where: { id: userId },
      select: { dateOfBirth: true },
    }),
    prisma.userProfile.findUnique({
      where: { userId },
      select: {
        goal: true,
        dietPreference: true,
        allergies: true,
        dislikedFoods: true,
        cuisinePreferences: true,
        mealsPerDay: true,
        maxCookMinutes: true,
        medicalNotes: true,
      },
    }),
  ]);

  if (!logs || !profileRow) return null;

  const ageYears = computeAgeYearsUtc(userRow?.dateOfBirth ?? null, now);
  const isMinor = ageYears !== null && ageYears < 18;
  const weekStartIso = requestedWeekStartIso
    ? getMondayIso(requestedWeekStartIso)
    : getMondayIso(logs.todayIso);

  const adaptive = logs.adaptiveTdee;
  const energy = logs.energyPlan;

  let targetCalories = 2000;
  let targetProteinG = 130;
  let targetCarbsG = 220;
  let targetFatG = 65;
  let targetSource: PlannerProfileContext["targetSource"] = "DEFAULT";

  if (adaptive && adaptive.confidenceTier !== "NONE" && adaptive.recommendedCalories > 0) {
    targetCalories = Math.round(adaptive.recommendedCalories);
    targetProteinG = Math.round(adaptive.macros?.proteinG ?? energy?.proteinG ?? 130);
    targetCarbsG = Math.round(adaptive.macros?.carbsG ?? energy?.carbsG ?? 220);
    targetFatG = Math.round(adaptive.macros?.fatG ?? energy?.fatG ?? 65);
    targetSource = "ADAPTIVE_TDEE";
  } else if (energy && energy.targetCalories > 0) {
    targetCalories = Math.round(energy.targetCalories);
    targetProteinG = Math.round(energy.proteinG);
    targetCarbsG = Math.round(energy.carbsG);
    targetFatG = Math.round(energy.fatG);
    targetSource = "ENERGY_PLAN";
  }

  return {
    todayIso: logs.todayIso,
    weekStartIso,
    goal: profileRow.goal,
    isMinor,
    targetCalories,
    targetProteinG,
    targetCarbsG,
    targetFatG,
    targetSource,
    dietPreference: profileRow.dietPreference,
    allergies: profileRow.allergies,
    dislikedFoods: profileRow.dislikedFoods,
    cuisinePreferences: profileRow.cuisinePreferences,
    mealsPerDay: Math.min(4, Math.max(2, profileRow.mealsPerDay ?? 3)),
    maxCookMinutes: Math.min(120, Math.max(10, profileRow.maxCookMinutes ?? 35)),
    medicalNotesPresent: Boolean(profileRow.medicalNotes?.trim()),
  };
}

export async function getPlannerPageData(
  userId: string,
  requestedWeekStartIso?: string,
  now: Date = new Date(),
): Promise<PlannerPageData | null> {
  const profile = await getPlannerContext(userId, requestedWeekStartIso, now);
  if (!profile) return null;

  const weekStartDate = parseIsoDateKey(profile.weekStartIso);
  if (!weekStartDate) return null;

  const row = await prisma.mealPlan.findUnique({
    where: {
      userId_weekStart: {
        userId,
        weekStart: weekStartDate,
      },
    },
    include: {
      entries: {
        orderBy: [{ dayIndex: "asc" }, { mealType: "asc" }],
      },
      groceryItems: {
        orderBy: [{ category: "asc" }, { name: "asc" }],
      },
    },
  });

  if (!row) {
    return {
      aiEnabled: isPlannerAiConfigured(),
      profile,
      plan: null,
    };
  }

  const weekStartIso = toIsoDateKey(row.weekStart);
  const safetyProfile = {
    allergies: profile.allergies,
    dietPreference: profile.dietPreference,
  };

  const entries: MealPlanEntryView[] = row.entries
    .map((entry) => ({
      id: entry.id,
      dayIndex: entry.dayIndex,
      dateIso: shiftIsoDate(weekStartIso, entry.dayIndex),
      mealType: entry.mealType,
      name: entry.name,
      cuisineRegion: entry.cuisineRegion,
      cookMinutes: entry.cookMinutes,
      servingLabel: entry.servingLabel,
      servingGrams: entry.servingGrams,
      calories: entry.calories,
      proteinG: entry.proteinG,
      carbsG: entry.carbsG,
      fatG: entry.fatG,
      fiberG: entry.fiberG,
      dietType: entry.dietType,
      allergens: entry.allergens,
      ingredients: parseIngredientsJson(entry.ingredientsJson),
      notes: entry.notes,
      loggedAtIso: entry.loggedAt ? entry.loggedAt.toISOString() : null,
      safety: checkFoodSafety(
        { allergens: entry.allergens, dietType: entry.dietType },
        safetyProfile,
      ),
    }))
    .sort((a, b) => {
      if (a.dayIndex !== b.dayIndex) return a.dayIndex - b.dayIndex;
      return (MEAL_TYPE_ORDER[a.mealType] ?? 9) - (MEAL_TYPE_ORDER[b.mealType] ?? 9);
    });

  const plan: MealPlanView = {
    id: row.id,
    weekStartIso,
    targetCalories: row.targetCalories,
    targetProteinG: row.targetProteinG,
    targetCarbsG: row.targetCarbsG,
    targetFatG: row.targetFatG,
    dietPreference: row.dietPreference,
    summary: row.summary,
    model: row.model,
    updatedAtIso: row.updatedAt.toISOString(),
    entries,
    groceryItems: row.groceryItems.map((g) => ({
      id: g.id,
      name: g.name,
      quantityLabel: g.quantityLabel,
      category: normalizeGroceryCategory(g.category),
      checked: g.checked,
      isCustom: g.isCustom,
    })),
  };

  return {
    aiEnabled: isPlannerAiConfigured(),
    profile,
    plan,
  };
}
