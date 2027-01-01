import { prisma } from "@viora/db";
import { MS_PER_DAY, parseIsoDateKey, toIsoDateKey } from "@viora/engine";
import { shiftIsoDate } from "@/lib/dashboard";
import { type LogsPageData, getLogsPageData } from "@/lib/logging-queries";
import {
  MEAL_TYPES,
  checkFoodSafety,
  round1,
  sumNutritionTotals,
  type DailyCalorieHistoryPoint,
  type DietPreference,
  type FoodSearchItem,
  type MealGroupView,
  type MealItemView,
  type MealType,
  type NutritionPageData,
  type RecentFoodItemView,
} from "@/lib/nutrition";
import { isGeminiConfigured } from "@/lib/nutrition-providers";

export async function getUserFoodSafetyProfile(userId: string): Promise<{
  allergies: string[];
  dietPreference: DietPreference;
  timezone: string;
} | null> {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: {
      allergies: true,
      dietPreference: true,
      timezone: true,
    },
  });
  if (!profile) return null;
  return {
    allergies: profile.allergies,
    dietPreference: profile.dietPreference,
    timezone: profile.timezone || "UTC",
  };
}

export async function searchLocalFoods(
  userId: string,
  query: string,
  safetyProfile: { allergies: readonly string[]; dietPreference: DietPreference },
  limit = 80,
): Promise<FoodSearchItem[]> {
  const q = query.trim();
  const rows = await prisma.foodItem.findMany({
    where: {
      isArchived: false,
      OR: [{ userId: null }, { userId }],
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { name: { contains: q, mode: "insensitive" } },
                  { brand: { contains: q, mode: "insensitive" } },
                  { category: { contains: q, mode: "insensitive" } },
                  { region: { contains: q, mode: "insensitive" } },
                ],
              },
            ],
          }
        : {}),
    },
    orderBy: [{ source: "asc" }, { name: "asc" }],
    take: limit,
  });

  return rows.map((row) => ({
    key: `local-${row.id}`,
    origin: "LOCAL",
    localId: row.id,
    externalCode: row.slug?.startsWith("off-") ? row.slug.slice(4) : null,
    name: row.name,
    brand: row.brand,
    category: row.category,
    region: row.region,
    servingLabel: row.servingLabel,
    servingGrams: row.servingGrams,
    caloriesPerServing: row.caloriesPerServing,
    proteinG: row.proteinG,
    carbsG: row.carbsG,
    fatG: row.fatG,
    fiberG: row.fiberG,
    dietType: row.dietType,
    allergens: row.allergens,
    source: row.source,
    confidence: row.confidence,
    uncertaintyPct: row.uncertaintyPct,
    safety: checkFoodSafety(
      { allergens: row.allergens, dietType: row.dietType },
      safetyProfile,
    ),
  }));
}

export async function getNutritionPageData(
  userId: string,
  requestedDateIso?: string,
  now: Date = new Date(),
  preloadedLogs?: LogsPageData,
): Promise<NutritionPageData | null> {
  const [logs, safetyProfile] = await Promise.all([
    preloadedLogs ? Promise.resolve(preloadedLogs) : getLogsPageData(userId, now),
    getUserFoodSafetyProfile(userId),
  ]);

  if (!logs || !safetyProfile) return null;

  const todayIso = logs.todayIso;
  const dateIso =
    requestedDateIso && parseIsoDateKey(requestedDateIso) !== null
      ? requestedDateIso
      : todayIso;

  const targetDateObj = parseIsoDateKey(dateIso) ?? new Date(`${todayIso}T00:00:00Z`);
  const historyStartIso = shiftIsoDate(todayIso, -13);
  const historyStartDate =
    parseIsoDateKey(historyStartIso) ?? new Date(now.getTime() - 14 * MS_PER_DAY);
  const todayDateObj = parseIsoDateKey(todayIso) ?? targetDateObj;

  const [dayMeals, historyMeals, recentMealLogs, localFoods] = await Promise.all([
    prisma.mealLog.findMany({
      where: { userId, date: targetDateObj },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
          include: {
            foodItem: {
              select: { allergens: true, dietType: true },
            },
          },
        },
      },
      orderBy: { loggedAt: "asc" },
    }),
    prisma.mealLog.findMany({
      where: {
        userId,
        date: { gte: historyStartDate, lte: todayDateObj },
      },
      select: {
        date: true,
        items: {
          select: {
            calories: true,
            caloriesMin: true,
            caloriesMax: true,
            proteinG: true,
          },
        },
      },
      take: 400,
    }),
    prisma.mealLog.findMany({
      where: { userId },
      orderBy: [{ date: "desc" }, { loggedAt: "desc" }],
      take: 25,
      include: {
        items: {
          orderBy: { createdAt: "desc" },
          include: {
            foodItem: {
              select: { allergens: true, dietType: true },
            },
          },
        },
      },
    }),
    searchLocalFoods(userId, "", safetyProfile, 120),
  ]);

  const byMealType = new Map<MealType, MealItemView[]>();
  for (const mt of MEAL_TYPES) byMealType.set(mt, []);

  const allDayItems: MealItemView[] = [];
  for (const meal of dayMeals) {
    const bucket = byMealType.get(meal.mealType) ?? [];
    for (const item of meal.items) {
      const allergens = item.foodItem?.allergens ?? [];
      const dietType = item.foodItem?.dietType ?? null;
      const view: MealItemView = {
        id: item.id,
        mealLogId: meal.id,
        foodItemId: item.foodItemId,
        name: item.name,
        servingLabel: item.servingLabel,
        servings: item.servings,
        grams: item.grams,
        calories: item.calories,
        proteinG: item.proteinG,
        carbsG: item.carbsG,
        fatG: item.fatG,
        fiberG: item.fiberG,
        confidence: item.confidence,
        uncertaintyPct: item.uncertaintyPct,
        caloriesMin: item.caloriesMin,
        caloriesMax: item.caloriesMax,
        allergens,
        dietType,
        safety: checkFoodSafety({ allergens, dietType }, safetyProfile),
      };
      bucket.push(view);
      allDayItems.push(view);
    }
    byMealType.set(meal.mealType, bucket);
  }

  const meals: MealGroupView[] = MEAL_TYPES.map((mealType) => {
    const items = byMealType.get(mealType) ?? [];
    return {
      mealType,
      items,
      totals: sumNutritionTotals(items),
    };
  });

  // Deduplicated recent items for 1-tap re-logging
  const seenRecent = new Set<string>();
  const recentItems: RecentFoodItemView[] = [];
  for (const meal of recentMealLogs) {
    for (const item of meal.items) {
      const dedupeKey = item.foodItemId ?? item.name.trim().toLowerCase();
      if (seenRecent.has(dedupeKey)) continue;
      seenRecent.add(dedupeKey);
      const safeServings = item.servings > 0 ? item.servings : 1;
      const allergens = item.foodItem?.allergens ?? [];
      const dietType = item.foodItem?.dietType ?? null;
      recentItems.push({
        mealItemId: item.id,
        foodItemId: item.foodItemId,
        name: item.name,
        servingLabel: item.servingLabel,
        servingGrams: round1(item.grams / safeServings),
        caloriesPerServing: round1(item.calories / safeServings),
        proteinG: round1(item.proteinG / safeServings),
        carbsG: round1(item.carbsG / safeServings),
        fatG: round1(item.fatG / safeServings),
        fiberG: item.fiberG !== null ? round1(item.fiberG / safeServings) : null,
        confidence: item.confidence,
        uncertaintyPct: item.uncertaintyPct,
        lastMealType: meal.mealType,
        allergens,
        dietType,
        safety: checkFoodSafety({ allergens, dietType }, safetyProfile),
      });
      if (recentItems.length >= 8) break;
    }
    if (recentItems.length >= 8) break;
  }

  // 14-day calorie history map
  const historyMap = new Map<
    string,
    { calories: number; caloriesMin: number; caloriesMax: number; proteinG: number; itemCount: number }
  >();
  for (const meal of historyMeals) {
    const key = toIsoDateKey(meal.date);
    const cur = historyMap.get(key) ?? {
      calories: 0,
      caloriesMin: 0,
      caloriesMax: 0,
      proteinG: 0,
      itemCount: 0,
    };
    for (const item of meal.items) {
      cur.calories += item.calories;
      cur.caloriesMin += item.caloriesMin;
      cur.caloriesMax += item.caloriesMax;
      cur.proteinG += item.proteinG;
      cur.itemCount += 1;
    }
    historyMap.set(key, cur);
  }

  const history14d: DailyCalorieHistoryPoint[] = [];
  let loggedDaysInWindow = 0;
  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = shiftIsoDate(todayIso, -offset);
    const hit = historyMap.get(d);
    if (hit && hit.calories >= 500) loggedDaysInWindow += 1;
    history14d.push({
      date: d,
      calories: hit ? Math.round(hit.calories) : 0,
      caloriesMin: hit ? Math.round(hit.caloriesMin) : 0,
      caloriesMax: hit ? Math.round(hit.caloriesMax) : 0,
      proteinG: hit ? round1(hit.proteinG) : 0,
      itemCount: hit ? hit.itemCount : 0,
    });
  }

  const targets = logs.adaptiveTdee
    ? {
        calories: logs.adaptiveTdee.recommendedCalories,
        calorieMin: logs.adaptiveTdee.calorieMin,
        calorieMax: logs.adaptiveTdee.calorieMax,
        estimatedTdee: logs.adaptiveTdee.estimatedTdee,
        confidenceTier: logs.adaptiveTdee.confidenceTier,
        proteinG: logs.adaptiveTdee.macros?.proteinG ?? null,
        carbsG: logs.adaptiveTdee.macros?.carbsG ?? null,
        fatG: logs.adaptiveTdee.macros?.fatG ?? null,
        safetyNote: logs.adaptiveTdee.safetyNote,
        loggedDaysInWindow,
      }
    : null;

  return {
    dateIso,
    todayIso,
    profile: {
      userId,
      timezone: safetyProfile.timezone,
      dietPreference: safetyProfile.dietPreference,
      allergies: safetyProfile.allergies,
    },
    targets,
    aiEnabled: isGeminiConfigured(),
    dayTotals: sumNutritionTotals(allDayItems),
    meals,
    localFoods,
    recentItems,
    history14d,
  };
}
