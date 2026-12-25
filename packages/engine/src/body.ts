import type { BiologicalSex } from "./types";
import { roundTo } from "./units";

export type BmiCategory =
  | "GROWTH_ADJUSTED"
  | "UNDERWEIGHT"
  | "NORMAL"
  | "OVERWEIGHT"
  | "OBESE";

export const BMI_CATEGORY_LABELS: Record<BmiCategory, string> = {
  GROWTH_ADJUSTED: "Growth-adjusted (under 18)",
  UNDERWEIGHT: "Underweight",
  NORMAL: "Normal range",
  OVERWEIGHT: "Overweight",
  OBESE: "Obesity range",
};

export function computeBmi(weightKg: number, heightCm: number): number | null {
  if (
    !Number.isFinite(weightKg) ||
    !Number.isFinite(heightCm) ||
    weightKg <= 0 ||
    heightCm <= 0
  ) {
    return null;
  }
  return roundTo(weightKg / (heightCm / 100) ** 2, 1);
}

export function getBmiCategory(bmi: number, isMinor = false): BmiCategory {
  if (isMinor) return "GROWTH_ADJUSTED";
  if (bmi < 18.5) return "UNDERWEIGHT";
  if (bmi < 25) return "NORMAL";
  if (bmi < 30) return "OVERWEIGHT";
  return "OBESE";
}

export function getBmiCategoryLabel(category: BmiCategory): string {
  return BMI_CATEGORY_LABELS[category];
}

export function computeHealthyWeightRangeKg(
  heightCm: number,
): { minKg: number; maxKg: number } | null {
  if (!Number.isFinite(heightCm) || heightCm <= 0) return null;
  const heightM2 = (heightCm / 100) ** 2;
  return {
    minKg: roundTo(18.5 * heightM2, 1),
    maxKg: roundTo(24.9 * heightM2, 1),
  };
}

export interface NavyBodyFatInput {
  sex: BiologicalSex;
  heightCm: number;
  waistCm: number | null | undefined;
  neckCm: number | null | undefined;
  hipCm?: number | null | undefined;
}

export function computeNavyBodyFatPct(input: NavyBodyFatInput): number | null {
  const { sex, heightCm, waistCm, neckCm, hipCm } = input;
  if (
    !waistCm ||
    !neckCm ||
    !Number.isFinite(heightCm) ||
    !Number.isFinite(waistCm) ||
    !Number.isFinite(neckCm) ||
    heightCm <= 0 ||
    waistCm <= 0 ||
    neckCm <= 0
  ) {
    return null;
  }

  let bf: number | null = null;
  if (sex === "FEMALE") {
    if (!hipCm || !Number.isFinite(hipCm) || hipCm <= 0) return null;
    if (waistCm + hipCm <= neckCm) return null;
    bf =
      495 /
        (1.29579 -
          0.35004 * Math.log10(waistCm + hipCm - neckCm) +
          0.221 * Math.log10(heightCm)) -
      450;
  } else if (sex === "MALE") {
    if (waistCm <= neckCm) return null;
    bf =
      495 /
        (1.0324 -
          0.19077 * Math.log10(waistCm - neckCm) +
          0.15456 * Math.log10(heightCm)) -
      450;
  } else {
    return null;
  }

  if (!Number.isFinite(bf) || bf < 3 || bf > 60) return null;
  return roundTo(bf, 1);
}

export function computeBodyComposition(
  weightKg: number,
  bodyFatPct: number,
): { fatMassKg: number; leanMassKg: number } | null {
  if (
    !Number.isFinite(weightKg) ||
    !Number.isFinite(bodyFatPct) ||
    weightKg <= 0 ||
    bodyFatPct < 3 ||
    bodyFatPct > 60
  ) {
    return null;
  }
  const fatMassKg = roundTo(weightKg * (bodyFatPct / 100), 1);
  const leanMassKg = roundTo(weightKg - fatMassKg, 1);
  return { fatMassKg, leanMassKg };
}

export function computeWaistToHeightRatio(
  waistCm: number,
  heightCm: number,
): number | null {
  if (
    !Number.isFinite(waistCm) ||
    !Number.isFinite(heightCm) ||
    waistCm <= 0 ||
    heightCm <= 0
  ) {
    return null;
  }
  return roundTo(waistCm / heightCm, 2);
}

export function computeWaistToHipRatio(
  waistCm: number,
  hipCm: number,
): number | null {
  if (
    !Number.isFinite(waistCm) ||
    !Number.isFinite(hipCm) ||
    waistCm <= 0 ||
    hipCm <= 0
  ) {
    return null;
  }
  return roundTo(waistCm / hipCm, 2);
}

export function computeFfmi(
  weightKg: number,
  heightCm: number,
  bodyFatPct: number,
): { ffmi: number; normalizedFfmi: number } | null {
  if (
    !Number.isFinite(weightKg) ||
    !Number.isFinite(heightCm) ||
    !Number.isFinite(bodyFatPct) ||
    weightKg <= 0 ||
    heightCm <= 0 ||
    bodyFatPct < 3 ||
    bodyFatPct > 60
  ) {
    return null;
  }
  const leanMassKg = weightKg * (1 - bodyFatPct / 100);
  const heightM = heightCm / 100;
  const rawFfmi = leanMassKg / (heightM * heightM);
  const normalized = rawFfmi + 6.1 * (1.8 - heightM);
  return {
    ffmi: roundTo(rawFfmi, 1),
    normalizedFfmi: roundTo(normalized, 1),
  };
}
