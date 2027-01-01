"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Droplets,
  Flame,
  Loader2,
  Ruler,
  ShieldAlert,
  Target,
  Utensils,
} from "lucide-react";
import { SaveStatus } from "@/components/save-status";
import { MEASUREMENT_FIELDS, type MeasurementFieldKey } from "@/lib/logging";
import { Button } from "@/components/ui/button";
import {
  saveProfileAction,
  skipOnboardingAction,
  type SaveProfileMode,
} from "@/app/actions/profile";
import {
  readStoredDraft,
  removeStoredDraft,
  useAutoSave,
  writeStoredDraft,
} from "@/lib/use-auto-save";
import {
  ACTIVITY_LEVELS,
  ACTIVITY_META,
  BIOLOGICAL_SEXES,
  DIET_META,
  DIET_PREFERENCES,
  EQUIPMENT_META,
  EQUIPMENT_TYPES,
  EXPERIENCE_META,
  EXPERIENCE_LEVELS,
  GOAL_META,
  GOAL_TYPES,
  cmToFtIn,
  cmToIn,
  computeLivePreview,
  ftInToCm,
  inToCm,
  kgToLb,
  lbToKg,
  mlToOz,
  ozToMl,
  parseTagList,
  profileInputSchema,
  roundTo,
  type ActivityLevelValue,
  type BiologicalSexValue,
  type DietPreferenceValue,
  type EquipmentTypeValue,
  type ExperienceLevelValue,
  type GoalTypeValue,
  type ProfileInput,
  type UnitSystemValue,
} from "@/lib/onboarding";

const emptySubscribe = () => () => {};

const FIELD_CLASS =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25";

const LABEL_CLASS = "text-xs font-medium text-muted-foreground";

export interface ProfileFormInitialValues {
  name: string;
  username: string;
  dateOfBirth: string;
  sex: BiologicalSexValue | "";
  unitSystem: UnitSystemValue;
  timezone: string;
  hasSavedTimezone: boolean;
  heightCm: number | null;
  startingWeightKg: number | null;
  targetWeightKg: number | null;
  activityLevel: ActivityLevelValue;
  goal: GoalTypeValue;
  weeklyRateKg: number | null;
  experienceLevel: ExperienceLevelValue | "";
  trainingDaysPerWeek: number | null;
  equipment: EquipmentTypeValue | "";
  injuries: string[];
  medicalNotes: string;
  dietPreference: DietPreferenceValue;
  allergies: string[];
  dislikedFoods: string[];
  cuisinePreferences: string[];
  mealsPerDay: number | null;
  maxCookMinutes: number | null;
  targetSleepHours: number | null;
  customWaterMl: number | null;
  waistCm: number | null;
  neckCm: number | null;
  hipCm: number | null;
  shouldersCm: number | null;
  chestCm: number | null;
  leftArmCm: number | null;
  rightArmCm: number | null;
  leftForearmCm: number | null;
  rightForearmCm: number | null;
  leftThighCm: number | null;
  rightThighCm: number | null;
  leftCalfCm: number | null;
  rightCalfCm: number | null;
}

interface ProfileFormProps {
  mode: SaveProfileMode;
  userId?: string;
  initial: ProfileFormInitialValues;
  todayIso: string;
}

type ExtraMeasurementKey = Exclude<
  MeasurementFieldKey,
  "waistCm" | "neckCm" | "hipCm"
>;

const EXTRA_MEASUREMENT_KEYS: readonly ExtraMeasurementKey[] = [
  "shouldersCm",
  "chestCm",
  "leftArmCm",
  "rightArmCm",
  "leftForearmCm",
  "rightForearmCm",
  "leftThighCm",
  "rightThighCm",
  "leftCalfCm",
  "rightCalfCm",
];

const MEASUREMENT_PLACEHOLDERS: Record<
  MeasurementFieldKey,
  { metric: string; imperial: string }
> = {
  waistCm: { metric: "81", imperial: "32" },
  neckCm: { metric: "38", imperial: "15" },
  hipCm: { metric: "96", imperial: "38" },
  shouldersCm: { metric: "115", imperial: "45" },
  chestCm: { metric: "98", imperial: "39" },
  leftArmCm: { metric: "34", imperial: "13.5" },
  rightArmCm: { metric: "34", imperial: "13.5" },
  leftForearmCm: { metric: "27", imperial: "10.5" },
  rightForearmCm: { metric: "27", imperial: "10.5" },
  leftThighCm: { metric: "56", imperial: "22" },
  rightThighCm: { metric: "56", imperial: "22" },
  leftCalfCm: { metric: "36", imperial: "14" },
  rightCalfCm: { metric: "36", imperial: "14" },
};

const MEASUREMENT_GROUPS: ReadonlyArray<{
  key: "core" | "upper" | "lower";
  title: string;
  hint: string;
}> = [
  {
    key: "core",
    title: "Core",
    hint: "Waist, neck, and hip unlock U.S. Navy body-fat % estimates.",
  },
  {
    key: "upper",
    title: "Upper Body",
    hint: "Shoulders, chest, arms, and forearms.",
  },
  {
    key: "lower",
    title: "Lower Body",
    hint: "Thighs and calves.",
  },
];

function createEmptyExtraMeasurements(): Record<ExtraMeasurementKey, string> {
  return {
    shouldersCm: "",
    chestCm: "",
    leftArmCm: "",
    rightArmCm: "",
    leftForearmCm: "",
    rightForearmCm: "",
    leftThighCm: "",
    rightThighCm: "",
    leftCalfCm: "",
    rightCalfCm: "",
  };
}

function extraMeasFromCanonical(
  d: Pick<ProfileFormInitialValues, ExtraMeasurementKey>,
  isImp: boolean,
): Record<ExtraMeasurementKey, string> {
  const next = createEmptyExtraMeasurements();
  for (const key of EXTRA_MEASUREMENT_KEYS) {
    const val = d[key];
    next[key] =
      val !== null ? formatNum(isImp ? cmToIn(val) : val, 1) : "";
  }
  return next;
}

function convertExtraMeasurements(
  prev: Record<ExtraMeasurementKey, string>,
  fn: (v: number) => number,
): Record<ExtraMeasurementKey, string> {
  const next = { ...prev };
  for (const key of EXTRA_MEASUREMENT_KEYS) {
    next[key] = convertField(prev[key], fn, 1);
  }
  return next;
}

interface OnboardingDraft {
  unit: UnitSystemValue;
  name: string;
  username: string;
  dateOfBirth: string;
  sex: BiologicalSexValue | "";
  customTimezone: string;
  heightCmText: string;
  heightFtText: string;
  heightInText: string;
  currentWeightText: string;
  targetWeightText: string;
  activityLevel: ActivityLevelValue;
  goal: GoalTypeValue;
  weeklyRateText: string;
  experienceLevel: ExperienceLevelValue | "";
  trainingDaysText: string;
  equipment: EquipmentTypeValue | "";
  injuriesText: string;
  medicalNotes: string;
  dietPreference: DietPreferenceValue;
  allergiesText: string;
  dislikedFoodsText: string;
  cuisineText: string;
  mealsPerDayText: string;
  maxCookMinutesText: string;
  targetSleepText: string;
  customWaterText: string;
  waistText: string;
  neckText: string;
  hipText: string;
  measurementChoice?: "ask" | "yes" | "skip";
  measurementMode?: Partial<Record<MeasurementFieldKey, "enter" | "skip">>;
  extraMeas?: Partial<Record<ExtraMeasurementKey, string>>;
}

function parsePositiveFloat(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function parseOptionalInt(raw: string): number | null {
  const value = parsePositiveFloat(raw);
  return value === null ? null : Math.round(value);
}

function formatNum(value: number | null, decimals = 1): string {
  if (value === null) return "";
  return String(roundTo(value, decimals));
}

function convertField(
  raw: string,
  converter: (val: number) => number,
  decimals: number,
): string {
  const parsed = parsePositiveFloat(raw);
  if (parsed === null) return "";
  return String(roundTo(converter(parsed), decimals));
}

export function ProfileForm({ mode, userId, initial, todayIso }: ProfileFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const browserTimezone = useSyncExternalStore(
    emptySubscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    () => initial.timezone || "UTC",
  );

  const initialIsImperial = initial.unitSystem === "IMPERIAL";
  const initialFtIn =
    initial.heightCm !== null ? cmToFtIn(initial.heightCm) : null;

  const [unit, setUnit] = useState<UnitSystemValue>(initial.unitSystem);
  const [name, setName] = useState(initial.name);
  const [username, setUsername] = useState(initial.username);
  const [dateOfBirth, setDateOfBirth] = useState(initial.dateOfBirth);
  const [sex, setSex] = useState<BiologicalSexValue | "">(initial.sex);
  const [customTimezone, setCustomTimezone] = useState(
    initial.hasSavedTimezone ? initial.timezone : "",
  );

  const [heightCmText, setHeightCmText] = useState(
    initial.heightCm !== null ? formatNum(initial.heightCm, 1) : "",
  );
  const [heightFtText, setHeightFtText] = useState(
    initialFtIn ? String(initialFtIn.feet) : "",
  );
  const [heightInText, setHeightInText] = useState(
    initialFtIn ? String(initialFtIn.inches) : "",
  );

  const [currentWeightText, setCurrentWeightText] = useState(
    initial.startingWeightKg !== null
      ? formatNum(
          initialIsImperial
            ? kgToLb(initial.startingWeightKg)
            : initial.startingWeightKg,
          1,
        )
      : "",
  );
  const [targetWeightText, setTargetWeightText] = useState(
    initial.targetWeightKg !== null
      ? formatNum(
          initialIsImperial
            ? kgToLb(initial.targetWeightKg)
            : initial.targetWeightKg,
          1,
        )
      : "",
  );

  const [activityLevel, setActivityLevel] = useState<ActivityLevelValue>(
    initial.activityLevel,
  );
  const [goal, setGoal] = useState<GoalTypeValue>(initial.goal);
  const [weeklyRateText, setWeeklyRateText] = useState(() => {
    const baseRate = initial.weeklyRateKg ?? 0.5;
    return initialIsImperial
      ? formatNum(kgToLb(baseRate), 1)
      : formatNum(baseRate, 2);
  });

  const [experienceLevel, setExperienceLevel] = useState<
    ExperienceLevelValue | ""
  >(initial.experienceLevel);
  const [trainingDaysText, setTrainingDaysText] = useState(
    initial.trainingDaysPerWeek !== null
      ? String(initial.trainingDaysPerWeek)
      : "",
  );
  const [equipment, setEquipment] = useState<EquipmentTypeValue | "">(
    initial.equipment,
  );
  const [injuriesText, setInjuriesText] = useState(initial.injuries.join(", "));
  const [medicalNotes, setMedicalNotes] = useState(initial.medicalNotes);

  const [dietPreference, setDietPreference] = useState<DietPreferenceValue>(
    initial.dietPreference,
  );
  const [allergiesText, setAllergiesText] = useState(
    initial.allergies.join(", "),
  );
  const [dislikedFoodsText, setDislikedFoodsText] = useState(
    initial.dislikedFoods.join(", "),
  );
  const [cuisineText, setCuisineText] = useState(
    initial.cuisinePreferences.join(", "),
  );
  const [mealsPerDayText, setMealsPerDayText] = useState(
    initial.mealsPerDay !== null ? String(initial.mealsPerDay) : "",
  );
  const [maxCookMinutesText, setMaxCookMinutesText] = useState(
    initial.maxCookMinutes !== null ? String(initial.maxCookMinutes) : "",
  );
  const [targetSleepText, setTargetSleepText] = useState(
    initial.targetSleepHours !== null
      ? formatNum(initial.targetSleepHours, 1)
      : "",
  );
  const [customWaterText, setCustomWaterText] = useState(
    initial.customWaterMl !== null
      ? initialIsImperial
        ? formatNum(mlToOz(initial.customWaterMl), 0)
        : String(initial.customWaterMl)
      : "",
  );

  const [waistText, setWaistText] = useState(
    initial.waistCm !== null
      ? formatNum(
          initialIsImperial ? cmToIn(initial.waistCm) : initial.waistCm,
          1,
        )
      : "",
  );
  const [neckText, setNeckText] = useState(
    initial.neckCm !== null
      ? formatNum(
          initialIsImperial ? cmToIn(initial.neckCm) : initial.neckCm,
          1,
        )
      : "",
  );
  const [hipText, setHipText] = useState(
    initial.hipCm !== null
      ? formatNum(
          initialIsImperial ? cmToIn(initial.hipCm) : initial.hipCm,
          1,
        )
      : "",
  );

  const [extraMeas, setExtraMeas] = useState<
    Record<ExtraMeasurementKey, string>
  >(() => extraMeasFromCanonical(initial, initialIsImperial));
  const [measurementChoice, setMeasurementChoice] = useState<
    "ask" | "yes" | "skip"
  >(() =>
    MEASUREMENT_FIELDS.some((f) => initial[f.key] !== null) ? "yes" : "ask",
  );
  const [measurementMode, setMeasurementMode] = useState<
    Partial<Record<MeasurementFieldKey, "enter" | "skip">>
  >(() => {
    const map: Partial<Record<MeasurementFieldKey, "enter" | "skip">> = {};
    for (const field of MEASUREMENT_FIELDS) {
      if (initial[field.key] !== null) map[field.key] = "enter";
    }
    return map;
  });

  function getMeasText(key: MeasurementFieldKey): string {
    if (key === "waistCm") return waistText;
    if (key === "neckCm") return neckText;
    if (key === "hipCm") return hipText;
    return extraMeas[key];
  }

  function setMeasText(key: MeasurementFieldKey, raw: string) {
    if (key === "waistCm") setWaistText(raw);
    else if (key === "neckCm") setNeckText(raw);
    else if (key === "hipCm") setHipText(raw);
    else setExtraMeas((prev) => ({ ...prev, [key]: raw }));
    setMeasurementMode((prev) =>
      prev[key] === "enter" ? prev : { ...prev, [key]: "enter" },
    );
  }

  function clearAllMeasurements() {
    setWaistText("");
    setNeckText("");
    setHipText("");
    setExtraMeas(createEmptyExtraMeasurements());
  }

  function handleSkipAllMeasurements() {
    clearAllMeasurements();
    const skipped: Partial<Record<MeasurementFieldKey, "enter" | "skip">> = {};
    for (const field of MEASUREMENT_FIELDS) skipped[field.key] = "skip";
    setMeasurementMode(skipped);
    setMeasurementChoice("skip");
  }

  function handleSkipAllSitesInList() {
    clearAllMeasurements();
    const skipped: Partial<Record<MeasurementFieldKey, "enter" | "skip">> = {};
    for (const field of MEASUREMENT_FIELDS) skipped[field.key] = "skip";
    setMeasurementMode(skipped);
  }

  function handleSelectSiteMode(
    key: MeasurementFieldKey,
    nextMode: "enter" | "skip",
  ) {
    if (nextMode === "skip") {
      if (key === "waistCm") setWaistText("");
      else if (key === "neckCm") setNeckText("");
      else if (key === "hipCm") setHipText("");
      else setExtraMeas((prev) => ({ ...prev, [key]: "" }));
      setMeasurementMode((prev) => ({ ...prev, [key]: "skip" }));
      return;
    }
    setMeasurementMode((prev) => ({ ...prev, [key]: "enter" }));
    setTimeout(() => {
      document.getElementById(`onb-meas-${key}`)?.focus();
    }, 0);
  }

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const effectiveTimezone = customTimezone.trim() || browserTimezone || "UTC";

  function handleUnitSwitch(nextUnit: UnitSystemValue) {
    if (nextUnit === unit) return;

    if (nextUnit === "IMPERIAL") {
      const cm = parsePositiveFloat(heightCmText);
      if (cm !== null) {
        const { feet, inches } = cmToFtIn(cm);
        setHeightFtText(String(feet));
        setHeightInText(String(inches));
      } else {
        setHeightFtText("");
        setHeightInText("");
      }
      setCurrentWeightText((v) => convertField(v, kgToLb, 1));
      setTargetWeightText((v) => convertField(v, kgToLb, 1));
      setWeeklyRateText((v) => convertField(v, kgToLb, 1));
      setCustomWaterText((v) => convertField(v, mlToOz, 0));
      setWaistText((v) => convertField(v, cmToIn, 1));
      setNeckText((v) => convertField(v, cmToIn, 1));
      setHipText((v) => convertField(v, cmToIn, 1));
      setExtraMeas((prev) => convertExtraMeasurements(prev, cmToIn));
    } else {
      const ft = parsePositiveFloat(heightFtText) ?? 0;
      const inches = parsePositiveFloat(heightInText) ?? 0;
      if (heightFtText.trim() || heightInText.trim()) {
        setHeightCmText(String(roundTo(ftInToCm(ft, inches), 1)));
      } else {
        setHeightCmText("");
      }
      setCurrentWeightText((v) => convertField(v, lbToKg, 1));
      setTargetWeightText((v) => convertField(v, lbToKg, 1));
      setWeeklyRateText((v) => convertField(v, lbToKg, 2));
      setCustomWaterText((v) => convertField(v, ozToMl, 0));
      setWaistText((v) => convertField(v, inToCm, 1));
      setNeckText((v) => convertField(v, inToCm, 1));
      setHipText((v) => convertField(v, inToCm, 1));
      setExtraMeas((prev) => convertExtraMeasurements(prev, inToCm));
    }

    setUnit(nextUnit);
  }

  const canonical = useMemo(() => {
    const isImperial = unit === "IMPERIAL";

    let heightCm: number | null = null;
    if (isImperial) {
      const ft = parsePositiveFloat(heightFtText);
      const inches = parsePositiveFloat(heightInText);
      if (ft !== null || inches !== null) {
        heightCm = roundTo(ftInToCm(ft ?? 0, inches ?? 0), 1);
      }
    } else {
      heightCm = parsePositiveFloat(heightCmText);
    }

    const curRaw = parsePositiveFloat(currentWeightText);
    const tgtRaw = parsePositiveFloat(targetWeightText);
    const rateRaw = parsePositiveFloat(weeklyRateText);
    const waterRaw = parsePositiveFloat(customWaterText);
    const waistRaw = parsePositiveFloat(waistText);
    const neckRaw = parsePositiveFloat(neckText);
    const hipRaw = parsePositiveFloat(hipText);

    return {
      heightCm,
      startingWeightKg:
        curRaw === null ? null : roundTo(isImperial ? lbToKg(curRaw) : curRaw, 1),
      targetWeightKg:
        tgtRaw === null ? null : roundTo(isImperial ? lbToKg(tgtRaw) : tgtRaw, 1),
      weeklyRateKg:
        goal === "MAINTAIN"
          ? 0
          : rateRaw === null
            ? null
            : roundTo(isImperial ? lbToKg(rateRaw) : rateRaw, 2),
      customWaterMl:
        waterRaw === null
          ? null
          : Math.round(isImperial ? ozToMl(waterRaw) : waterRaw),
      waistCm:
        waistRaw === null
          ? null
          : roundTo(isImperial ? inToCm(waistRaw) : waistRaw, 1),
      neckCm:
        neckRaw === null
          ? null
          : roundTo(isImperial ? inToCm(neckRaw) : neckRaw, 1),
      hipCm:
        hipRaw === null
          ? null
          : roundTo(isImperial ? inToCm(hipRaw) : hipRaw, 1),
      extraMeasCm: {
        shouldersCm: (() => {
          const v = parsePositiveFloat(extraMeas.shouldersCm);
          return v === null ? null : roundTo(isImperial ? inToCm(v) : v, 1);
        })(),
        chestCm: (() => {
          const v = parsePositiveFloat(extraMeas.chestCm);
          return v === null ? null : roundTo(isImperial ? inToCm(v) : v, 1);
        })(),
        leftArmCm: (() => {
          const v = parsePositiveFloat(extraMeas.leftArmCm);
          return v === null ? null : roundTo(isImperial ? inToCm(v) : v, 1);
        })(),
        rightArmCm: (() => {
          const v = parsePositiveFloat(extraMeas.rightArmCm);
          return v === null ? null : roundTo(isImperial ? inToCm(v) : v, 1);
        })(),
        leftForearmCm: (() => {
          const v = parsePositiveFloat(extraMeas.leftForearmCm);
          return v === null ? null : roundTo(isImperial ? inToCm(v) : v, 1);
        })(),
        rightForearmCm: (() => {
          const v = parsePositiveFloat(extraMeas.rightForearmCm);
          return v === null ? null : roundTo(isImperial ? inToCm(v) : v, 1);
        })(),
        leftThighCm: (() => {
          const v = parsePositiveFloat(extraMeas.leftThighCm);
          return v === null ? null : roundTo(isImperial ? inToCm(v) : v, 1);
        })(),
        rightThighCm: (() => {
          const v = parsePositiveFloat(extraMeas.rightThighCm);
          return v === null ? null : roundTo(isImperial ? inToCm(v) : v, 1);
        })(),
        leftCalfCm: (() => {
          const v = parsePositiveFloat(extraMeas.leftCalfCm);
          return v === null ? null : roundTo(isImperial ? inToCm(v) : v, 1);
        })(),
        rightCalfCm: (() => {
          const v = parsePositiveFloat(extraMeas.rightCalfCm);
          return v === null ? null : roundTo(isImperial ? inToCm(v) : v, 1);
        })(),
      },
    };
  }, [
    unit,
    heightCmText,
    heightFtText,
    heightInText,
    currentWeightText,
    targetWeightText,
    weeklyRateText,
    customWaterText,
    waistText,
    neckText,
    hipText,
    goal,
    extraMeas,
  ]);

  const referenceDate = useMemo(
    () => new Date(`${todayIso}T00:00:00Z`),
    [todayIso],
  );

  const preview = useMemo(
    () =>
      computeLivePreview(
        {
          dateOfBirth,
          sex,
          heightCm: canonical.heightCm,
          startingWeightKg: canonical.startingWeightKg,
          targetWeightKg: canonical.targetWeightKg,
          activityLevel,
          goal,
          weeklyRateKg: canonical.weeklyRateKg,
          customWaterMl: canonical.customWaterMl,
          waistCm: canonical.waistCm,
          neckCm: canonical.neckCm,
          hipCm: canonical.hipCm,
      ...canonical.extraMeasCm,
        },
        referenceDate,
      ),
    [dateOfBirth, sex, canonical, activityLevel, goal, referenceDate],
  );

  const weightUnitLabel = unit === "IMPERIAL" ? "lb" : "kg";
  const lengthUnitLabel = unit === "IMPERIAL" ? "in" : "cm";
  const waterUnitLabel = unit === "IMPERIAL" ? "fl oz" : "ml";

  const macroTotalKcal =
    preview.proteinG !== null &&
    preview.carbsG !== null &&
    preview.fatG !== null
      ? Math.max(
          1,
          preview.proteinG * 4 + preview.carbsG * 4 + preview.fatG * 9,
        )
      : 1;
  const proteinPct =
    preview.proteinG !== null
      ? Math.round(((preview.proteinG * 4) / macroTotalKcal) * 100)
      : 0;
  const carbsPct =
    preview.carbsG !== null
      ? Math.round(((preview.carbsG * 4) / macroTotalKcal) * 100)
      : 0;
  const fatPct =
    preview.fatG !== null ? Math.max(0, 100 - proteinPct - carbsPct) : 0;

  const displayedWater =
    preview.suggestedWaterMl === null
      ? null
      : unit === "IMPERIAL"
        ? `${Math.round(mlToOz(preview.suggestedWaterMl))} fl oz`
        : `${preview.suggestedWaterMl} ml`;

  const draftOwner = userId || "current";
  const settingsDraftKey = `viora:draft:${draftOwner}:settings`;
  const onboardingDraftKey = `viora:draft:${draftOwner}:onboarding`;

  const draftSnapshot = useMemo<OnboardingDraft>(
    () => ({
      unit,
      name,
      username,
      dateOfBirth,
      sex,
      customTimezone,
      heightCmText,
      heightFtText,
      heightInText,
      currentWeightText,
      targetWeightText,
      activityLevel,
      goal,
      weeklyRateText,
      experienceLevel,
      trainingDaysText,
      equipment,
      injuriesText,
      medicalNotes,
      dietPreference,
      allergiesText,
      dislikedFoodsText,
      cuisineText,
      mealsPerDayText,
      maxCookMinutesText,
      targetSleepText,
      customWaterText,
      waistText,
      neckText,
      hipText,
      measurementChoice,
      measurementMode,
      extraMeas,
    }),
    [
      unit,
      name,
      username,
      dateOfBirth,
      sex,
      customTimezone,
      heightCmText,
      heightFtText,
      heightInText,
      currentWeightText,
      targetWeightText,
      activityLevel,
      goal,
      weeklyRateText,
      experienceLevel,
      trainingDaysText,
      equipment,
      injuriesText,
      medicalNotes,
      dietPreference,
      allergiesText,
      dislikedFoodsText,
      cuisineText,
      mealsPerDayText,
      maxCookMinutesText,
      targetSleepText,
      customWaterText,
      waistText,
      neckText,
      hipText,
      measurementChoice,
      measurementMode,
      extraMeas,
    ],
  );

  const rawPayload = useMemo(() => {
    const cleanedUsername = username.trim().replace(/^@+/, "");
    return {
      name: name.trim(),
      username: cleanedUsername ? cleanedUsername.toLowerCase() : null,
      dateOfBirth: dateOfBirth.trim(),
      sex: sex || null,
      unitSystem: unit,
      timezone: effectiveTimezone,
      heightCm: canonical.heightCm,
      startingWeightKg: canonical.startingWeightKg,
      targetWeightKg: canonical.targetWeightKg,
      activityLevel,
      goal,
      weeklyRateKg: canonical.weeklyRateKg,
      experienceLevel: experienceLevel || null,
      trainingDaysPerWeek: parseOptionalInt(trainingDaysText),
      equipment: equipment || null,
      injuries: parseTagList(injuriesText),
      medicalNotes: medicalNotes.trim() || null,
      dietPreference,
      allergies: parseTagList(allergiesText),
      dislikedFoods: parseTagList(dislikedFoodsText),
      cuisinePreferences: parseTagList(cuisineText),
      mealsPerDay: parseOptionalInt(mealsPerDayText),
      maxCookMinutes: parseOptionalInt(maxCookMinutesText),
      targetSleepHours: parsePositiveFloat(targetSleepText),
      customWaterMl: canonical.customWaterMl,
      waistCm: canonical.waistCm,
      neckCm: canonical.neckCm,
      hipCm: canonical.hipCm,
    };
  }, [
    name,
    username,
    dateOfBirth,
    sex,
    unit,
    effectiveTimezone,
    canonical,
    activityLevel,
    goal,
    experienceLevel,
    trainingDaysText,
    equipment,
    injuriesText,
    medicalNotes,
    dietPreference,
    allergiesText,
    dislikedFoodsText,
    cuisineText,
    mealsPerDayText,
    maxCookMinutesText,
    targetSleepText,
  ]);

  const rawPayloadJson = useMemo(() => JSON.stringify(rawPayload), [rawPayload]);
  const draftJson = useMemo(() => JSON.stringify(draftSnapshot), [draftSnapshot]);

  const applyCanonicalDraft = useCallback((d: ProfileInput) => {
    const isImp = d.unitSystem === "IMPERIAL";
    const ftIn = d.heightCm !== null ? cmToFtIn(d.heightCm) : null;
    setUnit(d.unitSystem);
    setName(d.name);
    setUsername(d.username ?? "");
    setDateOfBirth(d.dateOfBirth);
    setSex(d.sex ?? "");
    setCustomTimezone(d.timezone);
    setHeightCmText(d.heightCm !== null ? formatNum(d.heightCm, 1) : "");
    setHeightFtText(ftIn !== null ? String(ftIn.feet) : "");
    setHeightInText(ftIn !== null ? String(ftIn.inches) : "");
    setCurrentWeightText(d.startingWeightKg !== null ? formatNum(isImp ? kgToLb(d.startingWeightKg) : d.startingWeightKg, 1) : "");
    setTargetWeightText(d.targetWeightKg !== null ? formatNum(isImp ? kgToLb(d.targetWeightKg) : d.targetWeightKg, 1) : "");
    setActivityLevel(d.activityLevel);
    setGoal(d.goal);
    setWeeklyRateText(d.weeklyRateKg !== null ? formatNum(isImp ? kgToLb(d.weeklyRateKg) : d.weeklyRateKg, isImp ? 1 : 2) : "");
    setExperienceLevel(d.experienceLevel ?? "");
    setTrainingDaysText(d.trainingDaysPerWeek !== null ? String(d.trainingDaysPerWeek) : "");
    setEquipment(d.equipment ?? "");
    setInjuriesText(d.injuries.join(", "));
    setMedicalNotes(d.medicalNotes ?? "");
    setDietPreference(d.dietPreference);
    setAllergiesText(d.allergies.join(", "));
    setDislikedFoodsText(d.dislikedFoods.join(", "));
    setCuisineText(d.cuisinePreferences.join(", "));
    setMealsPerDayText(d.mealsPerDay !== null ? String(d.mealsPerDay) : "");
    setMaxCookMinutesText(d.maxCookMinutes !== null ? String(d.maxCookMinutes) : "");
    setTargetSleepText(d.targetSleepHours !== null ? formatNum(d.targetSleepHours, 1) : "");
    setCustomWaterText(
      d.customWaterMl !== null ? formatNum(isImp ? mlToOz(d.customWaterMl) : d.customWaterMl, 0) : "",
    );
    setWaistText(d.waistCm !== null ? formatNum(isImp ? cmToIn(d.waistCm) : d.waistCm, 1) : "");
    setNeckText(d.neckCm !== null ? formatNum(isImp ? cmToIn(d.neckCm) : d.neckCm, 1) : "");
    setHipText(d.hipCm !== null ? formatNum(isImp ? cmToIn(d.hipCm) : d.hipCm, 1) : "");
    setExtraMeas(extraMeasFromCanonical(d, isImp));
  }, []);

  const applyOnboardingDraft = useCallback((d: OnboardingDraft) => {
    setUnit(d.unit);
    setName(d.name);
    setUsername(d.username);
    setDateOfBirth(d.dateOfBirth);
    setSex(d.sex);
    setCustomTimezone(d.customTimezone);
    setHeightCmText(d.heightCmText);
    setHeightFtText(d.heightFtText);
    setHeightInText(d.heightInText);
    setCurrentWeightText(d.currentWeightText);
    setTargetWeightText(d.targetWeightText);
    setActivityLevel(d.activityLevel);
    setGoal(d.goal);
    setWeeklyRateText(d.weeklyRateText);
    setExperienceLevel(d.experienceLevel);
    setTrainingDaysText(d.trainingDaysText);
    setEquipment(d.equipment);
    setInjuriesText(d.injuriesText);
    setMedicalNotes(d.medicalNotes);
    setDietPreference(d.dietPreference);
    setAllergiesText(d.allergiesText);
    setDislikedFoodsText(d.dislikedFoodsText);
    setCuisineText(d.cuisineText);
    setMealsPerDayText(d.mealsPerDayText);
    setMaxCookMinutesText(d.maxCookMinutesText);
    setTargetSleepText(d.targetSleepText);
    setCustomWaterText(d.customWaterText);
    setWaistText(d.waistText);
    setNeckText(d.neckText);
    setHipText(d.hipText);
    if (d.extraMeas) {
      setExtraMeas((prev) => {
        const next = { ...prev };
        for (const key of EXTRA_MEASUREMENT_KEYS) {
          const val = d.extraMeas?.[key];
          if (typeof val === "string") next[key] = val;
        }
        return next;
      });
    }
    if (
      d.measurementChoice === "ask" ||
      d.measurementChoice === "yes" ||
      d.measurementChoice === "skip"
    ) {
      setMeasurementChoice(d.measurementChoice);
    }
    if (d.measurementMode && typeof d.measurementMode === "object") {
      setMeasurementMode(d.measurementMode);
    }
  }, []);

  const saveProfileFn = useCallback(async (payload: ProfileInput) => {
    const result = await saveProfileAction(payload, "settings");
    if (!result.ok) {
      return result;
    }
    return { ok: true as const, data: result.redirectTo };
  }, []);

  const profileAutoSave = useAutoSave<ProfileInput, string>({
    saveFn: saveProfileFn,
    onSaved: () => {
      setErrorMessage(null);
      setFieldErrors({});
    },
    onError: (err, errors) => {
      setErrorMessage(err);
      if (errors) setFieldErrors(errors);
    },
    debounceMs: 700,
    syncScope: "profile",
    draftKey: mode === "settings" ? settingsDraftKey : undefined,
  });

  const hydratedRef = useRef(false);
  const lastSeenSigRef = useRef<string | null>(null);
  const skipNextAutoSaveRef = useRef(false);
  const prevInitialSigRef = useRef<string | null>(null);
  const [onboardingDraftSavedAt, setOnboardingDraftSavedAt] = useState<number | null>(null);

  const initialSig = useMemo(() => JSON.stringify(initial), [initial]);
  const initialCanonicalJson = useMemo(() => {
    const cleanedUsername = initial.username.trim().replace(/^@+/, "");
    return JSON.stringify({
      name: initial.name.trim(),
      username: cleanedUsername ? cleanedUsername.toLowerCase() : null,
      dateOfBirth: initial.dateOfBirth.trim(),
      sex: initial.sex,
      unitSystem: initial.unitSystem,
      timezone: initial.hasSavedTimezone ? initial.timezone : effectiveTimezone,
      heightCm: initial.heightCm,
      startingWeightKg: initial.startingWeightKg,
      targetWeightKg: initial.targetWeightKg,
      activityLevel: initial.activityLevel,
      goal: initial.goal,
      weeklyRateKg: initial.goal === "MAINTAIN" ? 0 : (initial.weeklyRateKg ?? 0),
      experienceLevel: initial.experienceLevel || null,
      trainingDaysPerWeek: initial.trainingDaysPerWeek,
      equipment: initial.equipment || null,
      injuries: initial.injuries,
      medicalNotes: initial.medicalNotes.trim() || null,
      dietPreference: initial.dietPreference,
      allergies: initial.allergies,
      dislikedFoods: initial.dislikedFoods,
      cuisinePreferences: initial.cuisinePreferences,
      mealsPerDay: initial.mealsPerDay,
      maxCookMinutes: initial.maxCookMinutes,
      targetSleepHours: initial.targetSleepHours,
      customWaterMl: initial.customWaterMl,
      waistCm: initial.waistCm,
      neckCm: initial.neckCm,
      hipCm: initial.hipCm,
      shouldersCm: initial.shouldersCm,
      chestCm: initial.chestCm,
      leftArmCm: initial.leftArmCm,
      rightArmCm: initial.rightArmCm,
      leftForearmCm: initial.leftForearmCm,
      rightForearmCm: initial.rightForearmCm,
      leftThighCm: initial.leftThighCm,
      rightThighCm: initial.rightThighCm,
      leftCalfCm: initial.leftCalfCm,
      rightCalfCm: initial.rightCalfCm,
    });
  }, [initial, effectiveTimezone]);

  const applyInitialSnapshot = useCallback((d: ProfileFormInitialValues) => {
    const isImp = d.unitSystem === "IMPERIAL";
    const ftIn = d.heightCm !== null ? cmToFtIn(d.heightCm) : null;
    setUnit(d.unitSystem);
    setName(d.name);
    setUsername(d.username);
    setDateOfBirth(d.dateOfBirth);
    setSex(d.sex);
    setCustomTimezone(d.hasSavedTimezone ? d.timezone : "");
    setHeightCmText(d.heightCm !== null ? formatNum(d.heightCm, 1) : "");
    setHeightFtText(ftIn ? String(ftIn.feet) : "");
    setHeightInText(ftIn ? String(ftIn.inches) : "");
    setCurrentWeightText(
      d.startingWeightKg !== null
        ? formatNum(isImp ? kgToLb(d.startingWeightKg) : d.startingWeightKg, 1)
        : "",
    );
    setTargetWeightText(
      d.targetWeightKg !== null
        ? formatNum(isImp ? kgToLb(d.targetWeightKg) : d.targetWeightKg, 1)
        : "",
    );
    setActivityLevel(d.activityLevel);
    setGoal(d.goal);
    setWeeklyRateText(
      d.weeklyRateKg !== null
        ? formatNum(isImp ? kgToLb(d.weeklyRateKg) : d.weeklyRateKg, isImp ? 1 : 2)
        : "",
    );
    setExperienceLevel(d.experienceLevel);
    setTrainingDaysText(
      d.trainingDaysPerWeek !== null ? String(d.trainingDaysPerWeek) : "",
    );
    setEquipment(d.equipment);
    setInjuriesText(d.injuries.join(", "));
    setMedicalNotes(d.medicalNotes);
    setDietPreference(d.dietPreference);
    setAllergiesText(d.allergies.join(", "));
    setDislikedFoodsText(d.dislikedFoods.join(", "));
    setCuisineText(d.cuisinePreferences.join(", "));
    setMealsPerDayText(d.mealsPerDay !== null ? String(d.mealsPerDay) : "");
    setMaxCookMinutesText(
      d.maxCookMinutes !== null ? String(d.maxCookMinutes) : "",
    );
    setTargetSleepText(
      d.targetSleepHours !== null ? formatNum(d.targetSleepHours, 1) : "",
    );
    setCustomWaterText(
      d.customWaterMl !== null
        ? formatNum(isImp ? mlToOz(d.customWaterMl) : d.customWaterMl, 0)
        : "",
    );
    setWaistText(
      d.waistCm !== null ? formatNum(isImp ? cmToIn(d.waistCm) : d.waistCm, 1) : "",
    );
    setNeckText(
      d.neckCm !== null ? formatNum(isImp ? cmToIn(d.neckCm) : d.neckCm, 1) : "",
    );
    setHipText(
      d.hipCm !== null ? formatNum(isImp ? cmToIn(d.hipCm) : d.hipCm, 1) : "",
    );
    setExtraMeas(extraMeasFromCanonical(d, isImp));
  }, []);

  // Hydrate any offline/unsaved draft once on mount (async timer keeps React 19 happy)
  useEffect(() => {
    if (hydratedRef.current) return;
    const t = setTimeout(() => {
      hydratedRef.current = true;
      if (mode === "settings") {
        prevInitialSigRef.current = initialSig;
        lastSeenSigRef.current = rawPayloadJson;
        const draft = readStoredDraft<ProfileInput>(settingsDraftKey);
        if (draft) {
          const check = profileInputSchema.safeParse(draft);
          if (check.success) {
            applyCanonicalDraft(check.data);
            profileAutoSave.schedule(check.data, 400);
          } else {
            removeStoredDraft(settingsDraftKey);
          }
        }
      } else {
        lastSeenSigRef.current = draftJson;
        const draft = readStoredDraft<OnboardingDraft>(onboardingDraftKey);
        if (draft && typeof draft.name === "string") {
          applyOnboardingDraft(draft);
          setOnboardingDraftSavedAt(Date.now());
        }
      }
    }, 0);
    return () => clearTimeout(t);
  }, [
    applyCanonicalDraft,
    applyOnboardingDraft,
    draftJson,
    initialSig,
    mode,
    onboardingDraftKey,
    profileAutoSave,
    rawPayloadJson,
    settingsDraftKey,
  ]);

  // Settings mode: pull updates saved in another tab/device when idle
  useEffect(() => {
    if (mode !== "settings") return;
    const t = setTimeout(() => {
      if (!hydratedRef.current) return;
      if (prevInitialSigRef.current === initialSig) return;
      if (
        profileAutoSave.hasUnsaved ||
        profileAutoSave.pendingHint !== null ||
        profileAutoSave.status === "saving" ||
        profileAutoSave.status === "pending"
      ) {
        return;
      }
      prevInitialSigRef.current = initialSig;
      if (initialCanonicalJson === rawPayloadJson) return;
      skipNextAutoSaveRef.current = true;
      applyInitialSnapshot(initial);
    }, 0);
    return () => clearTimeout(t);
  }, [
    applyInitialSnapshot,
    initial,
    initialCanonicalJson,
    initialSig,
    mode,
    profileAutoSave,
    rawPayloadJson,
  ]);

  // Settings mode: auto-save every valid change silently without a Save button
  useEffect(() => {
    if (mode !== "settings") return;
    const t = setTimeout(() => {
      if (!hydratedRef.current) return;
      if (skipNextAutoSaveRef.current) {
        skipNextAutoSaveRef.current = false;
        lastSeenSigRef.current = rawPayloadJson;
        return;
      }
      if (lastSeenSigRef.current === rawPayloadJson) return;
      lastSeenSigRef.current = rawPayloadJson;

      const parsed = profileInputSchema.safeParse(rawPayload);
      if (!parsed.success) {
        const nextFieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path[0];
          if (key !== undefined && !nextFieldErrors[String(key)]) {
            nextFieldErrors[String(key)] = issue.message;
          }
        }
        setFieldErrors(nextFieldErrors);
        const firstMsg = parsed.error.issues[0]?.message ?? "Finish editing to sync";
        profileAutoSave.cancel();
        profileAutoSave.setHint(firstMsg);
        return;
      }

      setErrorMessage(null);
      setFieldErrors({});
      profileAutoSave.schedule(parsed.data);
    }, 0);
    return () => clearTimeout(t);
  }, [mode, profileAutoSave, rawPayload, rawPayloadJson]);

  // Onboarding mode: auto-save local draft so refreshes never lose progress
  useEffect(() => {
    if (mode !== "onboarding") return;
    const t = setTimeout(() => {
      if (!hydratedRef.current) return;
      if (lastSeenSigRef.current === draftJson) return;
      lastSeenSigRef.current = draftJson;
      writeStoredDraft(onboardingDraftKey, draftSnapshot);
      setOnboardingDraftSavedAt(Date.now());
    }, 300);
    return () => clearTimeout(t);
  }, [draftJson, draftSnapshot, mode, onboardingDraftKey]);

  function handleSkipAll() {
    setErrorMessage(null);
    setFieldErrors({});
    startTransition(async () => {
      const result = await skipOnboardingAction(effectiveTimezone);
      if (!result.ok) {
        setErrorMessage(result.error);
        return;
      }
      removeStoredDraft(onboardingDraftKey);
      router.push(result.redirectTo);
    });
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "settings") {
      void profileAutoSave.flush();
      return;
    }

    setErrorMessage(null);
    setFieldErrors({});

    const payload = rawPayload;

    startTransition(async () => {
      const result = await saveProfileAction(payload, mode);
      if (!result.ok) {
        setErrorMessage(result.error);
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        return;
      }
      removeStoredDraft(onboardingDraftKey);
      router.push(result.redirectTo);
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start"
    >
      {/* Compact mobile live preview ticker */}
      <div className="sticky top-2 z-20 flex items-center justify-between gap-3 rounded-xl border border-border bg-card/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Target
          </p>
          <p className="font-mono text-sm font-semibold tabular-nums text-viora-emerald">
            {preview.targetCalories !== null
              ? `${preview.targetCalories.toLocaleString()} kcal`
              : "--"}
          </p>
        </div>
        <div className="text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            TDEE
          </p>
          <p className="font-mono text-sm font-semibold tabular-nums">
            {preview.tdee !== null ? preview.tdee.toLocaleString() : "--"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            BMI
          </p>
          <p className="font-mono text-sm font-semibold tabular-nums">
            {preview.bmi !== null ? preview.bmi.toFixed(1) : "--"}
          </p>
        </div>
      </div>

      {/* Left column: Form sections */}
      <div className="space-y-6">
        {errorMessage ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {mode === "onboarding" ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card/80 px-5 py-4">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-foreground">
                Want to jump straight in?
              </p>
              <p className="text-xs text-muted-foreground">
                Skip all setup details for now and keep default preferences. Add
                or edit anything later in Settings.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={handleSkipAll}
            >
              Skip for now
            </Button>
          </div>
        ) : null}

        {/* Section 1: Basics & Units */}
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight">
                1. Identity &amp; Units
              </h2>
              <p className="text-xs text-muted-foreground">
                Fill in what you know now or skip setup completely. Default preferences stay in place and everything can be updated anytime in Settings.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-border bg-muted/50 p-1">
              {(["METRIC", "IMPERIAL"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleUnitSwitch(option)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    unit === option
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {option === "METRIC" ? "Metric (kg / cm)" : "Imperial (lb / ft)"}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="name" className={LABEL_CLASS}>
                Display name (optional)
              </label>
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className={FIELD_CLASS}
                autoComplete="name"
              />
              {fieldErrors["name"] ? (
                <p className="text-xs text-destructive">{fieldErrors["name"]}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="username" className={LABEL_CLASS}>
                Username (optional)
              </label>
              <input
                id="username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. alex_fit"
                className={FIELD_CLASS}
              />
              {fieldErrors["username"] ? (
                <p className="text-xs text-destructive">
                  {fieldErrors["username"]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dateOfBirth" className={LABEL_CLASS}>
                Date of birth (optional)
              </label>
              <input
                id="dateOfBirth"
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className={FIELD_CLASS}
              />
              <p className="text-[11px] text-muted-foreground">
                Used to keep age-factored BMR and safety rules accurate over time.
              </p>
              {fieldErrors["dateOfBirth"] ? (
                <p className="text-xs text-destructive">
                  {fieldErrors["dateOfBirth"]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="timezone" className={LABEL_CLASS}>
                Timezone
              </label>
              <input
                id="timezone"
                type="text"
                value={effectiveTimezone}
                onChange={(e) => setCustomTimezone(e.target.value)}
                placeholder="Asia/Kolkata"
                className={FIELD_CLASS}
              />
              <p className="text-[11px] text-muted-foreground">
                Sets midnight resets for water, sleep, check-ins, and streaks.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className={LABEL_CLASS}>
              Biological sex (optional &mdash; for BMR &amp; body-fat equations)
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {BIOLOGICAL_SEXES.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setSex(option)}
                  className={`h-10 rounded-lg border text-sm font-medium transition-colors ${
                    sex === option
                      ? "border-primary bg-primary/15 text-viora-emerald"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {option === "MALE"
                    ? "Male"
                    : option === "FEMALE"
                      ? "Female"
                      : "Other"}
                </button>
              ))}
                    <button
                      type="button"
                      onClick={() => setSex("")}
                      className={`h-10 rounded-lg border text-sm font-medium transition-colors ${
                        sex === ""
                          ? "border-primary bg-primary/15 text-viora-emerald"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Skip for now
                    </button>
            </div>
            {fieldErrors["sex"] ? (
              <p className="text-xs text-destructive">{fieldErrors["sex"]}</p>
            ) : null}
          </div>
        </section>

        {/* Section 2: Body, Activity & Goal */}
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              2. Body Metrics &amp; Goal
            </h2>
            <p className="text-xs text-muted-foreground">
              Every change updates your Live Preview numbers in real time.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {unit === "METRIC" ? (
              <div className="space-y-1.5">
                <label htmlFor="heightCm" className={LABEL_CLASS}>
                  Height (cm) (optional)
                </label>
                <input
                  id="heightCm"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="100"
                  max="250"
                  value={heightCmText}
                  onChange={(e) => setHeightCmText(e.target.value)}
                  placeholder="175"
                  className={`${FIELD_CLASS} font-mono tabular-nums`}
                />
                {fieldErrors["heightCm"] ? (
                  <p className="text-xs text-destructive">
                    {fieldErrors["heightCm"]}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="space-y-1.5">
                <span className={LABEL_CLASS}>Height (ft / in) (optional)</span>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    aria-label="Height feet"
                    type="number"
                    inputMode="numeric"
                    min="3"
                    max="8"
                    value={heightFtText}
                    onChange={(e) => setHeightFtText(e.target.value)}
                    placeholder="5 ft"
                    className={`${FIELD_CLASS} font-mono tabular-nums`}
                  />
                  <input
                    aria-label="Height inches"
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min="0"
                    max="11"
                    value={heightInText}
                    onChange={(e) => setHeightInText(e.target.value)}
                    placeholder="9 in"
                    className={`${FIELD_CLASS} font-mono tabular-nums`}
                  />
                </div>
                {fieldErrors["heightCm"] ? (
                  <p className="text-xs text-destructive">
                    {fieldErrors["heightCm"]}
                  </p>
                ) : null}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="currentWeight" className={LABEL_CLASS}>
                Current weight ({weightUnitLabel}) (optional)
              </label>
              <input
                id="currentWeight"
                type="number"
                inputMode="decimal"
                step="0.1"
                value={currentWeightText}
                onChange={(e) => setCurrentWeightText(e.target.value)}
                placeholder={unit === "IMPERIAL" ? "165" : "75"}
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
              {fieldErrors["startingWeightKg"] ? (
                <p className="text-xs text-destructive">
                  {fieldErrors["startingWeightKg"]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="targetWeight" className={LABEL_CLASS}>
                Target weight ({weightUnitLabel}) (optional)
              </label>
              <input
                id="targetWeight"
                type="number"
                inputMode="decimal"
                step="0.1"
                value={targetWeightText}
                onChange={(e) => setTargetWeightText(e.target.value)}
                placeholder={unit === "IMPERIAL" ? "154" : "70"}
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
              {fieldErrors["targetWeightKg"] ? (
                <p className="text-xs text-destructive">
                  {fieldErrors["targetWeightKg"]}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-2">
            <span className={LABEL_CLASS}>Activity level (defaults to Moderate)</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {ACTIVITY_LEVELS.map((level) => {
                const meta = ACTIVITY_META[level];
                const active = activityLevel === level;
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setActivityLevel(level)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      active
                        ? "border-primary bg-primary/12"
                        : "border-border bg-background hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-medium ${
                          active ? "text-viora-emerald" : "text-foreground"
                        }`}
                      >
                        {meta.label}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                        x{meta.multiplier}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {meta.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span className={LABEL_CLASS}>Primary goal (defaults to Maintain)</span>
            <div className="grid gap-2 sm:grid-cols-3">
              {GOAL_TYPES.map((g) => {
                const meta = GOAL_META[g];
                const active = goal === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGoal(g)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      active
                        ? "border-primary bg-primary/12"
                        : "border-border bg-background hover:bg-muted/40"
                    }`}
                  >
                    <span
                      className={`text-sm font-medium ${
                        active ? "text-viora-emerald" : "text-foreground"
                      }`}
                    >
                      {meta.label}
                    </span>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {meta.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {goal !== "MAINTAIN" ? (
            <div className="space-y-2 rounded-xl border border-border bg-muted/25 p-4">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="weeklyRate" className={LABEL_CLASS}>
                  Target pace ({weightUnitLabel} / week)
                </label>
                <span className="font-mono text-xs font-semibold tabular-nums text-viora-emerald">
                  {weeklyRateText || "0"} {weightUnitLabel}/wk
                </span>
              </div>
              <input
                id="weeklyRate"
                type="range"
                min={unit === "IMPERIAL" ? "0.2" : "0.1"}
                max={unit === "IMPERIAL" ? "3.3" : "1.5"}
                step={unit === "IMPERIAL" ? "0.1" : "0.05"}
                value={weeklyRateText || "0.5"}
                onChange={(e) => setWeeklyRateText(e.target.value)}
                className="w-full accent-emerald-500"
              />
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>Gentle</span>
                <span>Sustainable</span>
                <span>Aggressive</span>
              </div>
              {fieldErrors["weeklyRateKg"] ? (
                <p className="text-xs text-destructive">
                  {fieldErrors["weeklyRateKg"]}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* Section 3: Training & Safety (Optional) */}
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              3. Training &amp; Safety{" "}
              <span className="text-xs font-normal text-muted-foreground">
                (optional)
              </span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Helps your workout logger and AI coach tailor splits and avoid
              aggravating movements.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="experienceLevel" className={LABEL_CLASS}>
                Experience
              </label>
              <select
                id="experienceLevel"
                value={experienceLevel}
                onChange={(e) =>
                  setExperienceLevel(e.target.value as ExperienceLevelValue | "")
                }
                className={FIELD_CLASS}
              >
                <option value="">Skip for now</option>
                {EXPERIENCE_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {EXPERIENCE_META[lvl]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="trainingDays" className={LABEL_CLASS}>
                Training days / week
              </label>
              <input
                id="trainingDays"
                type="number"
                inputMode="numeric"
                min="1"
                max="7"
                value={trainingDaysText}
                onChange={(e) => setTrainingDaysText(e.target.value)}
                placeholder="4"
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="equipment" className={LABEL_CLASS}>
                Equipment access
              </label>
              <select
                id="equipment"
                value={equipment}
                onChange={(e) =>
                  setEquipment(e.target.value as EquipmentTypeValue | "")
                }
                className={FIELD_CLASS}
              >
                <option value="">Skip for now</option>
                {EQUIPMENT_TYPES.map((eq) => (
                  <option key={eq} value={eq}>
                    {EQUIPMENT_META[eq]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="injuries" className={LABEL_CLASS}>
                Injuries or limitations (comma-separated)
              </label>
              <input
                id="injuries"
                type="text"
                value={injuriesText}
                onChange={(e) => setInjuriesText(e.target.value)}
                placeholder="e.g. left knee, lower back"
                className={FIELD_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="medicalNotes" className={LABEL_CLASS}>
                Health context notes (non-diagnostic)
              </label>
              <input
                id="medicalNotes"
                type="text"
                maxLength={400}
                value={medicalNotes}
                onChange={(e) => setMedicalNotes(e.target.value)}
                placeholder="Optional note for safer coaching nudges"
                className={FIELD_CLASS}
              />
            </div>
          </div>
        </section>

        {/* Section 4: Nutrition & Recovery */}
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Utensils className="h-4 w-4 text-viora-cyan" />
            <h2 className="text-base font-semibold tracking-tight">
              4. Nutrition &amp; Recovery Preferences
            </h2>
          </div>

          <div className="space-y-2">
            <span className={LABEL_CLASS}>Diet preference (defaults to Non-vegetarian)</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {DIET_PREFERENCES.map((pref) => (
                <button
                  key={pref}
                  type="button"
                  onClick={() => setDietPreference(pref)}
                  className={`h-10 rounded-lg border px-2 text-xs font-medium transition-colors sm:text-sm ${
                    dietPreference === pref
                      ? "border-primary bg-primary/15 text-viora-emerald"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {DIET_META[pref]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="allergies" className={LABEL_CLASS}>
                Allergies (comma-separated)
              </label>
              <input
                id="allergies"
                type="text"
                value={allergiesText}
                onChange={(e) => setAllergiesText(e.target.value)}
                placeholder="peanuts, shellfish"
                className={FIELD_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dislikedFoods" className={LABEL_CLASS}>
                Disliked foods
              </label>
              <input
                id="dislikedFoods"
                type="text"
                value={dislikedFoodsText}
                onChange={(e) => setDislikedFoodsText(e.target.value)}
                placeholder="mushrooms, olives"
                className={FIELD_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cuisines" className={LABEL_CLASS}>
                Preferred cuisines
              </label>
              <input
                id="cuisines"
                type="text"
                value={cuisineText}
                onChange={(e) => setCuisineText(e.target.value)}
                placeholder="North Indian, Mediterranean"
                className={FIELD_CLASS}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-1.5">
              <label htmlFor="mealsPerDay" className={LABEL_CLASS}>
                Meals / day
              </label>
              <input
                id="mealsPerDay"
                type="number"
                inputMode="numeric"
                min="1"
                max="8"
                value={mealsPerDayText}
                onChange={(e) => setMealsPerDayText(e.target.value)}
                placeholder="3"
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="maxCookMinutes" className={LABEL_CLASS}>
                Max cook (min)
              </label>
              <input
                id="maxCookMinutes"
                type="number"
                inputMode="numeric"
                min="5"
                max="180"
                value={maxCookMinutesText}
                onChange={(e) => setMaxCookMinutesText(e.target.value)}
                placeholder="30"
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="targetSleep" className={LABEL_CLASS}>
                Sleep target (hrs)
              </label>
              <input
                id="targetSleep"
                type="number"
                inputMode="decimal"
                step="0.5"
                min="4"
                max="12"
                value={targetSleepText}
                onChange={(e) => setTargetSleepText(e.target.value)}
                placeholder="8"
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="customWater" className={LABEL_CLASS}>
                Water target ({waterUnitLabel})
              </label>
              <input
                id="customWater"
                type="number"
                inputMode="numeric"
                value={customWaterText}
                onChange={(e) => setCustomWaterText(e.target.value)}
                placeholder="Auto"
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>
          </div>
        </section>

        {/* Section 5: Optional tape baseline (onboarding only) */}
        {mode === "onboarding" ? (
          <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Ruler className="h-4 w-4 text-viora-amber" />
                  <h2 className="text-base font-semibold tracking-tight">
                    5. Body Measurements{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground">
                  Track up to 13 sites including shoulders, chest, arms,
                  forearms, and legs. Add only what you know &mdash; you can
                  always update or add more parts later in{" "}
                  <Link
                    href="/measurements"
                    className="font-medium text-foreground underline underline-offset-2"
                  >
                    /measurements
                  </Link>
                  .
                </p>
              </div>
              {measurementChoice === "yes" ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleSkipAllSitesInList}
                  >
                    Skip all
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleSkipAllMeasurements}
                  >
                    Hide section
                  </Button>
                </div>
              ) : null}
            </div>

            {measurementChoice === "ask" ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-4 py-3.5">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-foreground">
                    Would you like to add any measurements now?
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Pick only the body parts you know and skip the rest.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setMeasurementChoice("yes")}
                  >
                    Yes, choose measurements
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleSkipAllMeasurements}
                  >
                    Skip for now
                  </Button>
                </div>
              </div>
            ) : measurementChoice === "skip" ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-4 py-3">
                <p className="text-xs text-muted-foreground">
                  Skipped for now &mdash; no measurements saved yet. You can add
                  or update any site later in /measurements.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMeasurementChoice("yes")}
                >
                  Add measurements
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                {(() => {
                  let enteredCount = 0;
                  let skippedCount = 0;
                  for (const f of MEASUREMENT_FIELDS) {
                    if (getMeasText(f.key).trim().length > 0) enteredCount += 1;
                    else if (measurementMode[f.key] === "skip") skippedCount += 1;
                  }
                  const remainingCount =
                    MEASUREMENT_FIELDS.length - enteredCount - skippedCount;
                  return (
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono font-medium text-viora-emerald">
                        {enteredCount}
                      </span>{" "}
                      entered &middot;{" "}
                      <span className="font-mono font-medium text-foreground">
                        {skippedCount}
                      </span>{" "}
                      skipped &middot;{" "}
                      <span className="font-mono font-medium text-foreground">
                        {remainingCount}
                      </span>{" "}
                      undecided
                    </p>
                  );
                })()}

                {MEASUREMENT_GROUPS.map((group) => {
                  const groupFields = MEASUREMENT_FIELDS.filter(
                    (f) => f.group === group.key,
                  );
                  return (
                    <div
                      key={group.key}
                      className="space-y-2.5 rounded-xl border border-border bg-background/40 p-3.5"
                    >
                      <div>
                        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-foreground">
                          {group.title}
                        </h3>
                        <p className="text-[11px] text-muted-foreground">
                          {group.hint}
                        </p>
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {groupFields.map((field) => {
                          const val = getMeasText(field.key);
                          const modeState = measurementMode[field.key];
                          const err = fieldErrors[field.key];
                          const isEntering =
                            val.trim().length > 0 ||
                            modeState === "enter" ||
                            Boolean(err);
                          const isSkipped =
                            !isEntering && modeState === "skip";
                          const ph = MEASUREMENT_PLACEHOLDERS[field.key];

                          return (
                            <div
                              key={field.key}
                              className="space-y-1.5 rounded-lg border border-border bg-card/60 px-3 py-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                {isEntering ? (
                                  <label
                                    htmlFor={`onb-meas-${field.key}`}
                                    className="text-xs font-medium text-foreground"
                                  >
                                    {field.label} ({lengthUnitLabel})
                                  </label>
                                ) : (
                                  <span className="text-xs font-medium text-foreground">
                                    {field.label} ({lengthUnitLabel})
                                  </span>
                                )}
                                {isSkipped ? (
                                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                    Skipped
                                  </span>
                                ) : null}
                              </div>

                              {isEntering ? (
                                <div className="flex items-center gap-2">
                                  <input
                                    id={`onb-meas-${field.key}`}
                                    type="number"
                                    inputMode="decimal"
                                    step="0.1"
                                    value={val}
                                    onChange={(e) =>
                                      setMeasText(field.key, e.target.value)
                                    }
                                    placeholder={
                                      unit === "IMPERIAL"
                                        ? ph.imperial
                                        : ph.metric
                                    }
                                    className={`${FIELD_CLASS} h-9 flex-1 font-mono tabular-nums`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSelectSiteMode(field.key, "skip")
                                    }
                                    className="h-9 shrink-0 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                                  >
                                    Skip
                                  </button>
                                </div>
                              ) : (
                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSelectSiteMode(field.key, "enter")
                                    }
                                    className="h-8 rounded-md border border-primary/40 bg-primary/10 text-xs font-medium text-viora-emerald transition-colors hover:bg-primary/15"
                                  >
                                    Enter
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSelectSiteMode(field.key, "skip")
                                    }
                                    className={`h-8 rounded-md border text-xs font-medium transition-colors ${
                                      isSkipped
                                        ? "border-primary bg-primary/15 text-viora-emerald"
                                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                                    }`}
                                  >
                                    {isSkipped ? "Skipped" : "Skip"}
                                  </button>
                                </div>
                              )}

                              {err ? (
                                <p className="text-xs text-viora-coral">
                                  {err}
                                </p>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          <p className="rounded-xl border border-border bg-muted/25 px-4 py-3 text-xs text-muted-foreground">
            Tape measurements, U.S. Navy body-fat %, FFMI, and symmetry trends
            are live in{" "}
            <Link
              href="/measurements"
              className="font-medium text-viora-emerald underline underline-offset-2 hover:text-foreground"
            >
              /measurements
            </Link>{" "}
            with auto-save enabled.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-muted-foreground">
            Calculations are educational fitness estimates, not medical advice.
          </p>
          {mode === "settings" ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <SaveStatus
                status={profileAutoSave.status}
                lastSavedAt={profileAutoSave.lastSavedAt}
                error={profileAutoSave.error}
                pendingHint={profileAutoSave.pendingHint}
                onRetry={() => void profileAutoSave.retry()}
                idleLabel="All changes saved automatically"
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <SaveStatus
                status={onboardingDraftSavedAt !== null ? "saved" : "idle"}
                lastSavedAt={onboardingDraftSavedAt}
                idleLabel="Draft saves locally"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" disabled={isPending} onClick={handleSkipAll}>Skip for now</Button>
                <Button
                type="submit"
                disabled={isPending}
                className="h-11 min-w-[200px] gap-2 px-6"
              >
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Completing setup...
                  </>
                ) : (
                  <>
                    Complete setup
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right column: Sticky Real-Time Live Preview Card */}
      <aside className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:sticky lg:top-6">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-viora-emerald" />
            <h2 className="text-sm font-semibold tracking-tight">
              Live Preview
            </h2>
          </div>
          {mode === "settings" ? (
            <SaveStatus
              status={profileAutoSave.status}
              lastSavedAt={profileAutoSave.lastSavedAt}
              error={profileAutoSave.error}
              pendingHint={profileAutoSave.pendingHint}
              onRetry={() => void profileAutoSave.retry()}
              idleLabel="Auto-sync"
            />
          ) : (
            <span className="rounded-full border border-viora-emerald/30 bg-viora-emerald/10 px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-viora-emerald">
              Real-time
            </span>
          )}
        </div>

        {/* Hero Calorie Target */}
        <div className="space-y-1 rounded-xl border border-border bg-background/60 p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5 text-viora-amber" />
              Daily calorie target
            </span>
            {preview.dailyDelta !== null ? (
              <span className="font-mono text-[11px] tabular-nums text-foreground">
                {preview.dailyDelta === 0
                  ? "At maintenance"
                  : `${preview.dailyDelta > 0 ? "+" : ""}${preview.dailyDelta} kcal/d`}
              </span>
            ) : null}
          </div>

          {preview.targetCalories !== null ? (
            <>
              <p className="font-mono text-3xl font-bold tracking-tight tabular-nums text-viora-emerald">
                {preview.targetCalories.toLocaleString()}
                <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                  kcal
                </span>
              </p>
              <p className="font-mono text-xs tabular-nums text-muted-foreground">
                Range: {preview.calorieMin?.toLocaleString()} -{" "}
                {preview.calorieMax?.toLocaleString()} kcal/day
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Add {preview.missingFields.join(", ")} to unlock live targets.
            </p>
          )}
        </div>

        {/* Core KPI Grid */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-border bg-background/60 p-3">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              BMI
            </p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
              {preview.bmi !== null ? preview.bmi.toFixed(1) : "--"}
            </p>
            <p className="mt-0.5 line-clamp-2 text-[10px] leading-tight text-muted-foreground">
              {preview.bmiCategory ?? "Pending"}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-background/60 p-3">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              BMR
            </p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
              {preview.bmr !== null ? preview.bmr.toLocaleString() : "--"}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">kcal / day</p>
          </div>

          <div className="rounded-xl border border-border bg-background/60 p-3">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              TDEE
            </p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-viora-cyan">
              {preview.tdee !== null ? preview.tdee.toLocaleString() : "--"}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              x{ACTIVITY_META[activityLevel].multiplier}
            </p>
          </div>
        </div>

        {/* Macro Split */}
        {preview.proteinG !== null &&
        preview.carbsG !== null &&
        preview.fatG !== null ? (
          <div className="space-y-2.5 rounded-xl border border-border bg-background/60 p-3.5">
            <p className="text-[11px] font-medium text-muted-foreground">
              Estimated macro split
            </p>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="bg-viora-emerald transition-all"
                style={{ width: `${proteinPct}%` }}
              />
              <div
                className="bg-viora-cyan transition-all"
                style={{ width: `${carbsPct}%` }}
              />
              <div
                className="bg-viora-amber transition-all"
                style={{ width: `${fatPct}%` }}
              />
            </div>
            <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
              <div>
                <p className="text-[10px] font-sans text-muted-foreground">
                  Protein
                </p>
                <p className="font-semibold text-viora-emerald">
                  {preview.proteinG}g
                </p>
              </div>
              <div>
                <p className="text-[10px] font-sans text-muted-foreground">
                  Carbs
                </p>
                <p className="font-semibold text-viora-cyan">
                  {preview.carbsG}g
                </p>
              </div>
              <div>
                <p className="text-[10px] font-sans text-muted-foreground">
                  Fat
                </p>
                <p className="font-semibold text-viora-amber">
                  {preview.fatG}g
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {/* Target Date Projection */}
        <div className="space-y-1.5 rounded-xl border border-border bg-background/60 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <Calendar className="h-3.5 w-3.5 text-viora-emerald" />
            Estimated target date
          </div>
          {preview.estimatedTargetDate ? (
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
                {preview.estimatedTargetDate}
              </p>
              {preview.estimatedWeeks !== null && preview.estimatedWeeks > 0 ? (
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  ~{preview.estimatedWeeks} wks
                </span>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {preview.directionWarning ??
                "Enter current weight, target weight, and goal to project."}
            </p>
          )}
          {preview.estimatedTargetDate && preview.directionWarning ? (
            <p className="text-[11px] text-viora-amber">
              {preview.directionWarning}
            </p>
          ) : null}
        </div>

        {/* Water & Body Fat */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-border bg-background/60 p-3">
            <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              <Droplets className="h-3 w-3 text-viora-cyan" />
              Water
            </div>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
              {displayedWater ?? "--"}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-background/60 p-3">
            <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              <Ruler className="h-3 w-3 text-viora-amber" />
              Navy BF%
            </div>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
              {preview.navyBodyFatPct !== null
                ? `${preview.navyBodyFatPct}%`
                : "--"}
            </p>
          </div>
        </div>

        {/* Safety / Age notice */}
        {preview.safetyNote ? (
          <div className="flex items-start gap-2 rounded-xl border border-viora-amber/40 bg-viora-amber/10 px-3 py-2.5 text-[11px] leading-relaxed text-viora-amber">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{preview.safetyNote}</span>
          </div>
        ) : null}

        <p className="text-[10px] leading-relaxed text-muted-foreground">
          Mifflin-St Jeor baseline BMR &middot; switches to adaptive TDEE
          6 as weight and food logs accumulate.
          {preview.ageYears !== null ? ` Age: ${preview.ageYears}.` : ""}
        </p>
      </aside>
    </form>
  );
}
