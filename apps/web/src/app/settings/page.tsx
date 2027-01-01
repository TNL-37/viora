import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { auth } from "@/auth";
import { prisma } from "@viora/db";
import { AccountControls } from "@/components/account-controls";
import { AppNav } from "@/components/app-nav";
import {
  ProfileForm,
  type ProfileFormInitialValues,
} from "@/components/profile-form";
import { formatIsoDateInput } from "@/lib/onboarding";

type SettingsPageProps = {
  searchParams: Promise<{
    welcome?: string;
    saved?: string;
  }>;
};

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({
  searchParams,
}: SettingsPageProps) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/settings");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  });

  if (!user) {
    redirect("/login?callbackUrl=/settings");
  }

  if (!user.profile?.onboardingCompletedAt) {
    redirect("/onboarding");
  }

  const profile = user.profile;

  const initial: ProfileFormInitialValues = {
    name: user.name ?? "",
    username: user.username ?? "",
    dateOfBirth: formatIsoDateInput(user.dateOfBirth),
    sex: profile.sex ?? "",
    unitSystem: profile.unitSystem,
    timezone: profile.timezone,
    hasSavedTimezone: Boolean(profile.timezone),
    heightCm: profile.heightCm,
    startingWeightKg: profile.startingWeightKg,
    targetWeightKg: profile.targetWeightKg,
    activityLevel: profile.activityLevel,
    goal: profile.goal,
    weeklyRateKg: profile.weeklyRateKg ?? 0.5,
    experienceLevel: profile.experienceLevel ?? "",
    trainingDaysPerWeek: profile.trainingDaysPerWeek,
    equipment: profile.equipment ?? "",
    injuries: profile.injuries,
    medicalNotes: profile.medicalNotes ?? "",
    dietPreference: profile.dietPreference,
    allergies: profile.allergies,
    dislikedFoods: profile.dislikedFoods,
    cuisinePreferences: profile.cuisinePreferences,
    mealsPerDay: profile.mealsPerDay,
    maxCookMinutes: profile.maxCookMinutes,
    targetSleepHours: profile.targetSleepHours,
    customWaterMl: profile.customWaterMl,
    waistCm: null,
    neckCm: null,
    hipCm: null,
    shouldersCm: null,
    chestCm: null,
    leftArmCm: null,
    rightArmCm: null,
    leftForearmCm: null,
    rightForearmCm: null,
    leftThighCm: null,
    rightThighCm: null,
    leftCalfCm: null,
    rightCalfCm: null,
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const showWelcome = params.welcome === "1";
  const showSaved = params.saved === "1";

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <AppNav
        active="settings"
        eyebrow="VIORA · Profile Settings"
        title="Profile & Targets"
        description="Update metrics, training preferences, dietary rules, or recovery targets. Changes recalculate live before saving."
      />

      {showWelcome ? (
        <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-viora-emerald/40 bg-viora-emerald/10 px-4 py-3 text-sm text-viora-emerald">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Onboarding complete. Your profile and starting baseline are saved to
            Neon &mdash; jump into Daily Logs or Measurements anytime above, or
            adjust any target below.
          </span>
        </div>
      ) : showSaved ? (
        <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-viora-emerald/40 bg-viora-emerald/10 px-4 py-3 text-sm text-viora-emerald">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Profile changes saved.</span>
        </div>
      ) : null}

      <ProfileForm mode="settings" userId={userId} initial={initial} todayIso={todayIso} />

      <div className="mt-8">
        <AccountControls userEmail={user.email ?? ""} />
      </div>
    </main>
  );
}
