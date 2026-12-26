import { prisma } from "@viora/db";
import { MS_PER_DAY, parseIsoDateKey, toIsoDateKey } from "@viora/engine";
import {
  buildRecentActivity,
  computeGoalProgress,
  computeStreakSummary,
  formatFullDateLabel,
  getGreetingForTimezone,
  type DashboardPageData,
} from "@/lib/dashboard";
import { getIsoDateInTimezone } from "@/lib/logging";
import {
  getLogsPageData,
  getMeasurementsPageData,
} from "@/lib/logging-queries";

export async function getDashboardPageData(
  userId: string,
  now: Date = new Date(),
): Promise<DashboardPageData | null> {
  const streakSince = new Date(now.getTime() - 90 * MS_PER_DAY);

  const [
    logs,
    measurements,
    weightDates,
    waterDates,
    sleepDates,
    checkInDates,
    measurementDates,
  ] = await Promise.all([
    getLogsPageData(userId, now),
    getMeasurementsPageData(userId, now),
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
      where: {
        userId,
        date: { gte: parseIsoDateKey(toIsoDateKey(streakSince)) ?? streakSince },
      },
      select: { date: true },
      take: 400,
    }),
    prisma.dailyCheckIn.findMany({
      where: {
        userId,
        date: { gte: parseIsoDateKey(toIsoDateKey(streakSince)) ?? streakSince },
      },
      select: { date: true },
      take: 200,
    }),
    prisma.bodyMeasurement.findMany({
      where: { userId, measuredAt: { gte: streakSince } },
      select: { measuredAt: true },
      take: 200,
    }),
  ]);

  if (!logs || !measurements) return null;

  const tz = logs.profile.timezone;
  const activeDates: string[] = [];
  for (const r of weightDates) activeDates.push(getIsoDateInTimezone(r.loggedAt, tz));
  for (const r of waterDates) activeDates.push(getIsoDateInTimezone(r.loggedAt, tz));
  for (const r of sleepDates) activeDates.push(toIsoDateKey(r.date));
  for (const r of checkInDates) activeDates.push(toIsoDateKey(r.date));
  for (const r of measurementDates) activeDates.push(getIsoDateInTimezone(r.measuredAt, tz));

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

  return {
    greeting: getGreetingForTimezone(now, tz),
    dateLabel: formatFullDateLabel(logs.todayIso),
    logs,
    measurements,
    streak,
    goalProgress,
    recentActivity: buildRecentActivity(logs, measurements, 10),
    todayChecklist: {
      weightLogged: weightLoggedToday,
      waterLogged: waterLoggedToday,
      waterTargetMet,
      sleepLogged: sleepLoggedToday,
      checkInLogged: checkInLoggedToday,
      completedCount,
      totalCount: 4,
    },
  };
}
