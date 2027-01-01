import { prisma } from "@viora/db";
import { MS_PER_DAY, parseIsoDateKey, toIsoDateKey } from "@viora/engine";
import {
  buildRecentActivity,
  computeGoalProgress,
  computeStreakSummary,
  formatFullDateLabel,
  getGreetingForTimezone,
  type ActivityFeedItem,
  type DashboardPageData,
} from "@/lib/dashboard";
import { getIsoDateInTimezone } from "@/lib/logging";
import { getAuthenticatedProfileContext, getLogsPageData,
  getMeasurementsPageData, } from "@/lib/logging-queries";
import { getNutritionPageData } from "@/lib/nutrition-queries";
import { getMondayIso } from "@/lib/planner";
import { getWorkoutsPageData } from "@/lib/workout-queries";

export async function getDashboardPageData(
  userId: string,
  now: Date = new Date(),
): Promise<DashboardPageData | null> {
  const profile = await getAuthenticatedProfileContext(userId);
  if (!profile) return null;

  const streakSince = new Date(now.getTime() - 90 * MS_PER_DAY);
  const streakSinceDate = parseIsoDateKey(toIsoDateKey(streakSince)) ?? streakSince;
  const tz = profile.timezone;
  const todayIso = getIsoDateInTimezone(now, tz);
  const currentWeekStartIso = getMondayIso(todayIso);
  const currentWeekStartDate = parseIsoDateKey(currentWeekStartIso);

  const logsPromise = getLogsPageData(userId, now, profile);
  const nutritionPromise = logsPromise.then((resolvedLogs) =>
    resolvedLogs ? getNutritionPageData(userId, undefined, now, resolvedLogs) : null,
  );

  const [
    logs,
    measurements,
    nutrition,
    workouts,
    activePlan,
    weightDates,
    waterDates,
    sleepDates,
    checkInDates,
    measurementDates,
    workoutDates,
  ] = await Promise.all([
    logsPromise,
    getMeasurementsPageData(userId, now, profile),
    nutritionPromise,
    getWorkoutsPageData(userId, undefined, now),
    currentWeekStartDate
      ? prisma.mealPlan.findUnique({
          where: { userId_weekStart: { userId, weekStart: currentWeekStartDate } },
          select: {
            entries: {
              select: { dayIndex: true, mealType: true, name: true, loggedAt: true },
            },
            groceryItems: {
              select: { checked: true },
            },
          },
        })
      : Promise.resolve(null),
    prisma.weightLog.findMany({
      where: { userId, loggedAt: { gte: streakSince } },
      select: { loggedAt: true },
      take: 400,
    }),
    prisma.waterLog.findMany({
      where: { userId, loggedAt: { gte: streakSince } },
      select: { loggedAt: true },
      take: 1200,
    }),
    prisma.sleepLog.findMany({
      where: { userId, date: { gte: streakSinceDate } },
      select: { date: true },
      take: 400,
    }),
    prisma.dailyCheckIn.findMany({
      where: { userId, date: { gte: streakSinceDate } },
      select: { date: true },
      take: 200,
    }),
    prisma.bodyMeasurement.findMany({
      where: { userId, measuredAt: { gte: streakSince } },
      select: { measuredAt: true },
      take: 200,
    }),
    prisma.workoutSession.findMany({
      where: { userId, date: { gte: streakSinceDate } },
      select: { date: true },
      take: 200,
    }),
  ]);

  if (!logs || !measurements) return null;

  const activeDates: string[] = [];
  for (const r of weightDates) activeDates.push(getIsoDateInTimezone(r.loggedAt, tz));
  for (const r of waterDates) activeDates.push(getIsoDateInTimezone(r.loggedAt, tz));
  for (const r of sleepDates) activeDates.push(toIsoDateKey(r.date));
  for (const r of checkInDates) activeDates.push(toIsoDateKey(r.date));
  for (const r of measurementDates) activeDates.push(getIsoDateInTimezone(r.measuredAt, tz));
  for (const r of workoutDates) activeDates.push(toIsoDateKey(r.date));

  const nutritionCalories = Math.round(nutrition?.dayTotals.calories ?? 0);
  const nutritionLoggedToday = nutritionCalories > 0;
  if (nutritionLoggedToday) {
    activeDates.push(logs.todayIso);
  }

  const streak = computeStreakSummary(activeDates, logs.todayIso);

  const currentWeightKg = logs.weight.latestTrendKg ?? logs.weight.latestKg;
  const goalProgress = computeGoalProgress({
    goal: logs.profile.goal,
    startingWeightKg: logs.profile.startingWeightKg,
    currentWeightKg,
    targetWeightKg: logs.profile.targetWeightKg,
  });

  const weightLoggedToday = logs.weight.recentEntries.some(
    (entry) => entry.localDate === logs.todayIso,
  );
  const waterLoggedToday = logs.water.todayMl > 0;
  const waterTargetMet = logs.water.todayMl >= logs.water.targetMl;
  const sleepLoggedToday = logs.sleep.todayMinutes > 0;
  const checkInLoggedToday = logs.checkIn.today !== null;

  const completedCount = [
    weightLoggedToday,
    waterLoggedToday,
    sleepLoggedToday,
    checkInLoggedToday,
  ].filter(Boolean).length;

  const mergedFeed: ActivityFeedItem[] = buildRecentActivity(logs, measurements, 12);

  if (nutrition && nutritionLoggedToday) {
    mergedFeed.push({
      id: `nutrition-${logs.todayIso}`,
      kind: "nutrition",
      date: logs.todayIso,
      sortTime: `${logs.todayIso}T20:00:00.000Z`,
      title: `Logged ${nutritionCalories} kcal`,
      detail: `P ${Math.round(nutrition.dayTotals.proteinG)}g \u00B7 C ${Math.round(nutrition.dayTotals.carbsG)}g \u00B7 F ${Math.round(nutrition.dayTotals.fatG)}g`,
      href: "/nutrition",
    });
  }

  for (const w of (workouts?.history ?? []).slice(0, 4)) {
    mergedFeed.push({
      id: `workout-${w.id}`,
      kind: "workout",
      date: w.dateIso,
      sortTime: `${w.dateIso}T18:00:00.000Z`,
      title: `Completed ${w.title}`,
      detail: `${w.hardSets} hard sets \u00B7 ${Math.round(w.totalVolumeKg)} kg${w.prCount > 0 ? ` \u00B7 ${w.prCount} PR` : ""}`,
      href: "/workouts",
    });
  }

  mergedFeed.sort((a, b) => {
    const byDate = b.date.localeCompare(a.date);
    if (byDate !== 0) return byDate;
    return b.sortTime.localeCompare(a.sortTime);
  });

  const adaptive = logs.adaptiveTdee;
  const targets = nutrition?.targets ?? null;


  const todayUtcMs = parseIsoDateKey(logs.todayIso)?.getTime() ?? 0;
  const weekStartMs = currentWeekStartDate?.getTime() ?? 0;
  const todayDayIndex = Math.max(0, Math.min(6, Math.floor((todayUtcMs - weekStartMs) / MS_PER_DAY)));
  const todayPlanEntries = (activePlan?.entries ?? []).filter((e) => e.dayIndex === todayDayIndex);
  const nextUnlogged = todayPlanEntries.find((e) => e.loggedAt === null) ?? todayPlanEntries[0] ?? null;
  const groceriesTotal = activePlan?.groceryItems.length ?? 0;
  const groceriesRemaining = (activePlan?.groceryItems ?? []).filter((g) => !g.checked).length;

  return {
    greeting: getGreetingForTimezone(now, tz),
    dateLabel: formatFullDateLabel(logs.todayIso),
    logs,
    measurements,
    streak,
    goalProgress,
    recentActivity: mergedFeed.slice(0, 12),
    todayChecklist: {
      weightLogged: weightLoggedToday,
      waterLogged: waterLoggedToday,
      waterTargetMet,
      sleepLogged: sleepLoggedToday,
      checkInLogged: checkInLoggedToday,
      completedCount,
      totalCount: 4,
    },
    nutrition: {
      calories: nutritionCalories,
      caloriesMin: Math.round(nutrition?.dayTotals.caloriesMin ?? 0),
      caloriesMax: Math.round(nutrition?.dayTotals.caloriesMax ?? 0),
      targetCalories: targets?.calories ?? adaptive?.recommendedCalories ?? null,
      proteinG: Math.round(nutrition?.dayTotals.proteinG ?? 0),
      proteinTargetG: targets?.proteinG ?? adaptive?.macros?.proteinG ?? null,
      carbsG: Math.round(nutrition?.dayTotals.carbsG ?? 0),
      fatG: Math.round(nutrition?.dayTotals.fatG ?? 0),
      confidenceTier: targets?.confidenceTier ?? adaptive?.confidenceTier ?? null,
      loggedToday: nutritionLoggedToday,
    },
    workouts: {
      workoutsThisWeek: workouts?.stats.workoutsThisWeek ?? 0,
      trainingDaysGoal: workouts?.profile.trainingDaysPerWeek ?? null,
      hardSetsThisWeek: workouts?.stats.hardSetsThisWeek ?? 0,
      volumeKgThisWeek: Math.round(workouts?.stats.volumeKgThisWeek ?? 0),
      prsLast30Days: workouts?.stats.prsLast30Days ?? 0,
      readinessScore: workouts?.readiness?.score ?? logs.readiness?.score ?? null,
      readinessTier: workouts?.readiness?.tier ?? logs.readiness?.tier ?? null,
      topMuscles: (workouts?.weeklyVolume ?? []).slice(0, 3).map((m) => ({
        label: m.label,
        sets: m.sets,
      })),
    },
    planner: {
      hasPlan: Boolean(activePlan),
      weekStartIso: currentWeekStartIso,
      todayMealsCount: todayPlanEntries.length,
      todayLoggedCount: todayPlanEntries.filter((e) => e.loggedAt !== null).length,
      nextMealName: nextUnlogged?.name ?? null,
      nextMealType: nextUnlogged?.mealType ?? null,
      groceriesRemaining,
      groceriesTotal,
    },
  };
}
