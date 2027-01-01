import { prisma } from "@viora/db";
import {
  MS_PER_DAY,
  calculateAgeYears,
  computeBmi,
  computeBodyComposition,
  computeEnergyPlan,
  computeFfmi,
  computeHealthyWeightRangeKg,
  computeNavyBodyFatPct,
  computeReadinessScore,
  computeSleepDebt,
  computeSuggestedWaterMl,
  computeWaistToHeightRatio,
  computeWaistToHipRatio,
  computeWeightSlope,
  computeWeightTrend,
  computeHydrationAdherence,
  estimateAdaptiveTdee,
  filterSamplesInWindow,
  getBmiCategory,
  getBmiCategoryLabel,
  parseIsoDateKey,
  roundTo,
  toIsoDateKey,
  type AdaptiveTdeeResult,
  type BiologicalSex,
  type EnergyPlanResult,
  type GoalType,
  type HydrationAdherenceResult,
  type ReadinessResult,
  type SleepDebtResult,
  type SleepSample,
  type SmoothedWeightPoint,
  type UnitSystem,
  type WaterSample,
  type WeightSample,
  type WeightSlopeResult,
} from "@viora/engine";
import {
  MEASUREMENT_FIELDS,
  getIsoDateInTimezone,
  sanitizeTimezone,
  type MeasurementFieldKey,
} from "@/lib/logging";

export interface AuthenticatedProfileContext {
  userId: string;
  name: string;
  email: string;
  dateOfBirthIso: string | null;
  ageYears: number | null;
  isMinor: boolean;
  sex: BiologicalSex | null;
  unitSystem: UnitSystem;
  timezone: string;
  heightCm: number | null;
  startingWeightKg: number | null;
  targetWeightKg: number | null;
  activityLevel: "SEDENTARY" | "LIGHT" | "MODERATE" | "VERY_ACTIVE" | "ATHLETE";
  goal: GoalType;
  weeklyRateKg: number | null;
  targetSleepHours: number;
  customWaterMl: number | null;
}

export async function getAuthenticatedProfileContext(
  userId: string,
): Promise<AuthenticatedProfileContext | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      dateOfBirth: true,
      profile: {
        select: {
          onboardingCompletedAt: true,
          sex: true,
          unitSystem: true,
          timezone: true,
          heightCm: true,
          startingWeightKg: true,
          targetWeightKg: true,
          activityLevel: true,
          goal: true,
          weeklyRateKg: true,
          targetSleepHours: true,
          customWaterMl: true,
        },
      },
    },
  });

  if (!user || !user.profile?.onboardingCompletedAt) {
    return null;
  }

  const profile = user.profile;
  const dateOfBirthIso = user.dateOfBirth ? toIsoDateKey(user.dateOfBirth) : null;
  const ageYears = dateOfBirthIso ? calculateAgeYears(dateOfBirthIso) : null;

  return {
    userId: user.id,
    name: user.name ?? "",
    email: user.email,
    dateOfBirthIso,
    ageYears,
    isMinor: ageYears !== null && ageYears < 18,
    sex: profile.sex,
    unitSystem: profile.unitSystem,
    timezone: sanitizeTimezone(profile.timezone),
    heightCm: profile.heightCm,
    startingWeightKg: profile.startingWeightKg,
    targetWeightKg: profile.targetWeightKg,
    activityLevel: profile.activityLevel,
    goal: profile.goal,
    weeklyRateKg: profile.weeklyRateKg,
    targetSleepHours: profile.targetSleepHours ?? 8,
    customWaterMl: profile.customWaterMl,
  };
}

export interface WeightLogItem {
  id: string;
  weightKg: number;
  localDate: string;
  loggedAtIso: string;
  note: string | null;
}

export interface WaterLogItem {
  id: string;
  amountMl: number;
  localDate: string;
  loggedAtIso: string;
}

export interface SleepLogItem {
  id: string;
  date: string;
  durationMinutes: number;
  quality: number | null;
}

export interface DailyCheckInItem {
  id: string;
  date: string;
  energy: number;
  soreness: number;
  stress: number;
  note: string | null;
}

export interface LogsPageData {
  profile: AuthenticatedProfileContext;
  todayIso: string;
  suggestedWaterMl: number | null;
  weight: {
    latestKg: number | null;
    latestDate: string | null;
    latestTrendKg: number | null;
    trendDeltaFromStartKg: number | null;
    trendPoints: SmoothedWeightPoint[];
    slope7d: WeightSlopeResult | null;
    slope28d: WeightSlopeResult | null;
    recentEntries: WeightLogItem[];
    outlierCount: number;
  };
  water: {
    todayMl: number;
    targetMl: number;
    adherence7d: HydrationAdherenceResult | null;
    todayEntries: WaterLogItem[];
    recentEntries: WaterLogItem[];
  };
  sleep: {
    todayMinutes: number;
    todayAvgQuality: number | null;
    debt7d: SleepDebtResult | null;
    recentEntries: SleepLogItem[];
  };
  checkIn: {
    today: DailyCheckInItem | null;
    recentEntries: DailyCheckInItem[];
  };
  readiness: ReadinessResult | null;
  energyPlan: EnergyPlanResult | null;
  adaptiveTdee: AdaptiveTdeeResult | null;
}

export async function getLogsPageData(
  userId: string,
  now: Date = new Date(),
  preloadedProfile?: AuthenticatedProfileContext,
): Promise<LogsPageData | null> {
  const profile = preloadedProfile ?? (await getAuthenticatedProfileContext(userId));
  if (!profile) return null;

  const todayIso = getIsoDateInTimezone(now, profile.timezone);
  const todayUtc =
    parseIsoDateKey(todayIso) ??
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const weightSince = new Date(now.getTime() - 180 * MS_PER_DAY);
  const rollingSince = new Date(now.getTime() - 35 * MS_PER_DAY);
  const utcWindowSince = new Date(todayUtc.getTime() - 35 * MS_PER_DAY);
  const calorieSince = new Date(now.getTime() - 35 * MS_PER_DAY);
  const calorieTodayKey = getIsoDateInTimezone(now, profile.timezone || "UTC");
  const calorieTodayDate = parseIsoDateKey(calorieTodayKey);

  const [weightRows, waterRows, sleepRows, checkInRows, rawMealCalories] = await Promise.all([
    prisma.weightLog.findMany({
      where: { userId, loggedAt: { gte: weightSince } },
      orderBy: { loggedAt: "desc" },
      take: 250,
    }),
    prisma.waterLog.findMany({
      where: { userId, loggedAt: { gte: rollingSince } },
      orderBy: { loggedAt: "desc" },
      take: 500,
    }),
    prisma.sleepLog.findMany({
      where: { userId, date: { gte: utcWindowSince } },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: 120,
    }),
    prisma.dailyCheckIn.findMany({
      where: { userId, date: { gte: utcWindowSince } },
      orderBy: { date: "desc" },
      take: 90,
    }),
    prisma.mealLog.findMany({
      where: {
        userId,
        date: {
          gte: parseIsoDateKey(toIsoDateKey(calorieSince)) ?? calorieSince,
          ...(calorieTodayDate ? { lt: calorieTodayDate } : {}),
        },
      },
      select: {
        date: true,
        items: { select: { calories: true } },
      },
      take: 500,
    }),
  ]);

  const weightItems: WeightLogItem[] = weightRows.map((row) => ({
    id: row.id,
    weightKg: row.weightKg,
    localDate: getIsoDateInTimezone(row.loggedAt, profile.timezone),
    loggedAtIso: row.loggedAt.toISOString(),
    note: row.note,
  }));

  const weightSamples: WeightSample[] = weightItems.map((row) => ({
    date: row.localDate,
    weightKg: row.weightKg,
  }));

  const trendPoints = computeWeightTrend(weightSamples);
  const trendAsWeightSamples: WeightSample[] = trendPoints.map((p) => ({
    date: p.date,
    weightKg: p.trendWeightKg,
  }));

  const latestWeightItem = weightItems[0] ?? null;
  const latestTrendPoint = trendPoints[trendPoints.length - 1] ?? null;
  const firstTrendPoint = trendPoints[0] ?? null;
  const latestKg = latestWeightItem?.weightKg ?? profile.startingWeightKg ?? null;

  const slope7d = computeWeightSlope(
    filterSamplesInWindow(trendAsWeightSamples, todayIso, 7),
    { minPoints: 2 },
  );
  const slope28d = computeWeightSlope(
    filterSamplesInWindow(trendAsWeightSamples, todayIso, 28),
    { minPoints: 2 },
  );

  const waterItems: WaterLogItem[] = waterRows.map((row) => ({
    id: row.id,
    amountMl: row.amountMl,
    localDate: getIsoDateInTimezone(row.loggedAt, profile.timezone),
    loggedAtIso: row.loggedAt.toISOString(),
  }));

  const waterSamples: WaterSample[] = waterItems.map((row) => ({
    date: row.localDate,
    ml: row.amountMl,
  }));

  const todayWaterEntries = waterItems.filter((item) => item.localDate === todayIso);
  const todayWaterMl = todayWaterEntries.reduce((sum, item) => sum + item.amountMl, 0);

  const suggestedWaterMl = computeSuggestedWaterMl(latestKg, profile.customWaterMl);
  const targetWaterMl = suggestedWaterMl ?? 2500;
  const waterAdherence7d = computeHydrationAdherence(waterSamples, targetWaterMl, {
    endDate: todayIso,
    windowDays: 7,
  });

  const sleepItems: SleepLogItem[] = sleepRows.map((row) => ({
    id: row.id,
    date: toIsoDateKey(row.date),
    durationMinutes: row.durationMinutes,
    quality: row.quality,
  }));

  const sleepSamples: SleepSample[] = sleepItems.map((row) => ({
    date: row.date,
    hours: row.durationMinutes / 60,
    quality: row.quality,
  }));

  const todaySleepRows = sleepItems.filter((item) => item.date === todayIso);
  const todayMinutes = todaySleepRows.reduce((sum, item) => sum + item.durationMinutes, 0);
  const todayQualityValues = todaySleepRows
    .map((item) => item.quality)
    .filter((q): q is number => q !== null);
  const todayAvgQuality =
    todayQualityValues.length > 0
      ? roundTo(
          todayQualityValues.reduce((sum, q) => sum + q, 0) /
            todayQualityValues.length,
          1,
        )
      : null;

  const sleepDebt7d = computeSleepDebt(sleepSamples, profile.targetSleepHours, {
    endDate: todayIso,
    windowDays: 7,
  });

  const checkInItems: DailyCheckInItem[] = checkInRows.map((row) => ({
    id: row.id,
    date: toIsoDateKey(row.date),
    energy: row.energy,
    soreness: row.soreness,
    stress: row.stress,
    note: row.note,
  }));

  const todayCheckIn =
    checkInItems.find((item) => item.date === todayIso) ?? null;

  const hasRecoveryCheckIn = todayCheckIn !== null || todayMinutes > 0;
  const readiness = computeReadinessScore({
    sleepHours: todayMinutes > 0 ? todayMinutes / 60 : null,
    sleepQuality: todayAvgQuality,
    soreness: todayCheckIn?.soreness ?? null,
    stress: todayCheckIn?.stress ?? null,
    waterMl: todayWaterMl > 0 ? todayWaterMl : null,
    energy: todayCheckIn?.energy ?? null,
    targetSleepHours: profile.targetSleepHours,
    targetWaterMl,
    sleepDebtHours: hasRecoveryCheckIn ? (sleepDebt7d?.sleepDebtHours ?? null) : null,
  });

  const energyPlan =
    profile.ageYears !== null &&
    profile.sex !== null &&
    profile.heightCm !== null &&
    latestKg !== null
      ? computeEnergyPlan({
          ageYears: profile.ageYears,
          sex: profile.sex,
          heightCm: profile.heightCm,
          weightKg: latestKg,
          targetWeightKg: profile.targetWeightKg,
          activityLevel: profile.activityLevel,
          goal: profile.goal,
          weeklyRateKg: profile.weeklyRateKg,
          referenceDate: now,
        })
      : null;

  // Feed completed prior-day meal logs into Adaptive TDEE (falls back to baseline if <7 days).

  const calorieTotalsByDay = new Map<string, number>();
  for (const meal of rawMealCalories) {
    const key = toIsoDateKey(meal.date);
    const sum = meal.items.reduce((acc, it) => acc + it.calories, 0);
    calorieTotalsByDay.set(key, (calorieTotalsByDay.get(key) ?? 0) + sum);
  }
  const calorieSamples = Array.from(calorieTotalsByDay.entries()).map(
    ([date, calories]) => ({ date, calories }),
  );

  const adaptiveTdee =
    energyPlan !== null && profile.sex !== null
      ? estimateAdaptiveTdee({
          weightSamples,
          calorieSamples,
          baselineTdee: energyPlan.tdee,
          sex: profile.sex,
          goal: profile.goal,
          weeklyRateKg: profile.weeklyRateKg,
          isMinor: profile.isMinor,
          endDate: todayIso,
          windowDays: 28,
        })
      : null;

  return {
    profile,
    todayIso,
    suggestedWaterMl,
    weight: {
      latestKg,
      latestDate: latestWeightItem?.localDate ?? null,
      latestTrendKg: latestTrendPoint?.trendWeightKg ?? null,
      trendDeltaFromStartKg:
        latestTrendPoint && firstTrendPoint && trendPoints.length >= 2
          ? roundTo(latestTrendPoint.trendWeightKg - firstTrendPoint.trendWeightKg, 2)
          : null,
      trendPoints,
      slope7d,
      slope28d,
      recentEntries: weightItems.slice(0, 20),
      outlierCount: trendPoints.filter((p) => p.isOutlier).length,
    },
    water: {
      todayMl: todayWaterMl,
      targetMl: targetWaterMl,
      adherence7d: waterAdherence7d,
      todayEntries: todayWaterEntries,
      recentEntries: waterItems.slice(0, 20),
    },
    sleep: {
      todayMinutes,
      todayAvgQuality,
      debt7d: sleepDebt7d,
      recentEntries: sleepItems.slice(0, 14),
    },
    checkIn: {
      today: todayCheckIn,
      recentEntries: checkInItems.slice(0, 14),
    },
    readiness,
    energyPlan,
    adaptiveTdee,
  };
}

export interface MeasurementEntryItem {
  id: string;
  measuredDate: string;
  measuredAtIso: string;
  waistCm: number | null;
  neckCm: number | null;
  hipCm: number | null;
  chestCm: number | null;
  shouldersCm: number | null;
  leftArmCm: number | null;
  rightArmCm: number | null;
  leftForearmCm: number | null;
  rightForearmCm: number | null;
  leftThighCm: number | null;
  rightThighCm: number | null;
  leftCalfCm: number | null;
  rightCalfCm: number | null;
}

export interface MeasurementFieldSummary {
  key: MeasurementFieldKey;
  label: string;
  group: "core" | "upper" | "lower";
  latestCm: number | null;
  latestDate: string | null;
  previousCm: number | null;
  deltaCm: number | null;
}

export interface MeasurementsPageData {
  profile: AuthenticatedProfileContext;
  todayIso: string;
  latestWeightKg: number | null;
  bmi: number | null;
  bmiCategoryLabel: string | null;
  healthyWeightRangeKg: { minKg: number; maxKg: number } | null;
  navyBodyFatPct: number | null;
  navyUsesMixedDates: boolean;
  bodyComposition: { fatMassKg: number; leanMassKg: number } | null;
  waistToHeightRatio: number | null;
  waistToHipRatio: number | null;
  ffmi: { ffmi: number; normalizedFfmi: number } | null;
  latestByField: MeasurementFieldSummary[];
  history: MeasurementEntryItem[];
}

export async function getMeasurementsPageData(
  userId: string,
  now: Date = new Date(),
  preloadedProfile?: AuthenticatedProfileContext,
): Promise<MeasurementsPageData | null> {
  const profile = preloadedProfile ?? (await getAuthenticatedProfileContext(userId));
  if (!profile) return null;

  const todayIso = getIsoDateInTimezone(now, profile.timezone);

  const [measurementRows, latestWeightRow] = await Promise.all([
    prisma.bodyMeasurement.findMany({
      where: { userId },
      orderBy: { measuredAt: "desc" },
      take: 50,
    }),
    prisma.weightLog.findFirst({
      where: { userId },
      orderBy: { loggedAt: "desc" },
      select: { weightKg: true },
    }),
  ]);

  const history: MeasurementEntryItem[] = measurementRows.map((row) => ({
    id: row.id,
    measuredDate: getIsoDateInTimezone(row.measuredAt, profile.timezone),
    measuredAtIso: row.measuredAt.toISOString(),
    waistCm: row.waistCm,
    neckCm: row.neckCm,
    hipCm: row.hipCm,
    chestCm: row.chestCm,
    shouldersCm: row.shouldersCm,
    leftArmCm: row.leftArmCm,
    rightArmCm: row.rightArmCm,
    leftForearmCm: row.leftForearmCm,
    rightForearmCm: row.rightForearmCm,
    leftThighCm: row.leftThighCm,
    rightThighCm: row.rightThighCm,
    leftCalfCm: row.leftCalfCm,
    rightCalfCm: row.rightCalfCm,
  }));

  const latestByField: MeasurementFieldSummary[] = MEASUREMENT_FIELDS.map(
    (field) => {
      let latestCm: number | null = null;
      let latestDate: string | null = null;
      let previousCm: number | null = null;

      for (const entry of history) {
        const value = entry[field.key];
        if (value === null) continue;
        if (latestCm === null) {
          latestCm = value;
          latestDate = entry.measuredDate;
        } else {
          previousCm = value;
          break;
        }
      }

      return {
        key: field.key,
        label: field.label,
        group: field.group,
        latestCm,
        latestDate,
        previousCm,
        deltaCm:
          latestCm !== null && previousCm !== null
            ? roundTo(latestCm - previousCm, 1)
            : null,
      };
    },
  );

  const byKey = new Map(latestByField.map((item) => [item.key, item]));
  const waist = byKey.get("waistCm");
  const neck = byKey.get("neckCm");
  const hip = byKey.get("hipCm");

  const latestWeightKg =
    latestWeightRow?.weightKg ?? profile.startingWeightKg ?? null;

  const bmi =
    profile.heightCm && latestWeightKg !== null
      ? computeBmi(latestWeightKg, profile.heightCm)
      : null;
  const bmiCategoryLabel =
    bmi !== null ? getBmiCategoryLabel(getBmiCategory(bmi, profile.isMinor)) : null;

  const healthyWeightRangeKg = profile.heightCm
    ? computeHealthyWeightRangeKg(profile.heightCm)
    : null;

  const navyBodyFatPct =
    profile.sex && profile.heightCm
      ? computeNavyBodyFatPct({
          sex: profile.sex,
          heightCm: profile.heightCm,
          waistCm: waist?.latestCm ?? null,
          neckCm: neck?.latestCm ?? null,
          hipCm: hip?.latestCm ?? null,
        })
      : null;

  const navyDates = new Set(
    [
      waist?.latestDate ?? null,
      neck?.latestDate ?? null,
      profile.sex === "FEMALE" ? (hip?.latestDate ?? null) : null,
    ].filter((d): d is string => d !== null),
  );
  const navyUsesMixedDates = navyBodyFatPct !== null && navyDates.size > 1;

  const bodyComposition =
    latestWeightKg !== null && navyBodyFatPct !== null
      ? computeBodyComposition(latestWeightKg, navyBodyFatPct)
      : null;

  const waistToHeightRatio =
    waist?.latestCm != null && profile.heightCm
      ? computeWaistToHeightRatio(waist.latestCm, profile.heightCm)
      : null;

  const waistToHipRatio =
    waist?.latestCm != null && hip?.latestCm != null
      ? computeWaistToHipRatio(waist.latestCm, hip.latestCm)
      : null;

  const ffmi =
    latestWeightKg !== null && profile.heightCm && navyBodyFatPct !== null
      ? computeFfmi(latestWeightKg, profile.heightCm, navyBodyFatPct)
      : null;

  return {
    profile,
    todayIso,
    latestWeightKg,
    bmi,
    bmiCategoryLabel,
    healthyWeightRangeKg,
    navyBodyFatPct,
    navyUsesMixedDates,
    bodyComposition,
    waistToHeightRatio,
    waistToHipRatio,
    ffmi,
    latestByField,
    history,
  };
}
