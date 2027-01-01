import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { prisma } from "@viora/db";
import { Button } from "@/components/ui/button";
import {
  ProfileForm,
  type ProfileFormInitialValues,
} from "@/components/profile-form";
import { formatIsoDateInput } from "@/lib/onboarding";

export const metadata: Metadata = { title: "Onboarding" };

export default async function OnboardingPage() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/onboarding");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: true,
      bodyMeasurements: {
        orderBy: { measuredAt: "desc" },
        take: 1,
      },
    },
  });

  if (!user) {
    redirect("/login?callbackUrl=/onboarding");
  }

  if (user.profile?.onboardingCompletedAt) {
    redirect("/settings");
  }

  const profile = user.profile;
  const latestMeasurement = user.bodyMeasurements[0];

  const initial: ProfileFormInitialValues = {
    name: user.name ?? "",
    username: user.username ?? "",
    dateOfBirth: formatIsoDateInput(user.dateOfBirth),
    sex: profile?.sex ?? "",
    unitSystem: profile?.unitSystem ?? "METRIC",
    timezone: profile?.timezone ?? "UTC",
    hasSavedTimezone: Boolean(profile && profile.timezone !== "UTC"),
    heightCm: profile?.heightCm ?? null,
    startingWeightKg: profile?.startingWeightKg ?? null,
    targetWeightKg: profile?.targetWeightKg ?? null,
    activityLevel: profile?.activityLevel ?? "MODERATE",
    goal: profile?.goal ?? "MAINTAIN",
    weeklyRateKg: profile?.weeklyRateKg ?? 0.5,
    experienceLevel: profile?.experienceLevel ?? "",
    trainingDaysPerWeek: profile?.trainingDaysPerWeek ?? null,
    equipment: profile?.equipment ?? "",
    injuries: profile?.injuries ?? [],
    medicalNotes: profile?.medicalNotes ?? "",
    dietPreference: profile?.dietPreference ?? "NON_VEGETARIAN",
    allergies: profile?.allergies ?? [],
    dislikedFoods: profile?.dislikedFoods ?? [],
    cuisinePreferences: profile?.cuisinePreferences ?? [],
    mealsPerDay: profile?.mealsPerDay ?? null,
    maxCookMinutes: profile?.maxCookMinutes ?? null,
    targetSleepHours: profile?.targetSleepHours ?? null,
    customWaterMl: profile?.customWaterMl ?? null,
    waistCm: latestMeasurement?.waistCm ?? null,
    neckCm: latestMeasurement?.neckCm ?? null,
    hipCm: latestMeasurement?.hipCm ?? null,
    shouldersCm: latestMeasurement?.shouldersCm ?? null,
    chestCm: latestMeasurement?.chestCm ?? null,
    leftArmCm: latestMeasurement?.leftArmCm ?? null,
    rightArmCm: latestMeasurement?.rightArmCm ?? null,
    leftForearmCm: latestMeasurement?.leftForearmCm ?? null,
    rightForearmCm: latestMeasurement?.rightForearmCm ?? null,
    leftThighCm: latestMeasurement?.leftThighCm ?? null,
    rightThighCm: latestMeasurement?.rightThighCm ?? null,
    leftCalfCm: latestMeasurement?.leftCalfCm ?? null,
    rightCalfCm: latestMeasurement?.rightCalfCm ?? null,
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-1.5">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-viora-emerald">
            VIORA &middot; Setup
          </p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Build your athlete profile
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Fill in what you know now, or skip setup completely and jump straight in. Default preferences stay in place and everything can be updated anytime in Settings.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {user.email}
          </span>
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/" });
            }}
          >
            <Button type="submit" variant="outline" size="sm">
              Sign out
            </Button>
          </form>
        </div>
      </header>

      <ProfileForm mode="onboarding" userId={userId} initial={initial} todayIso={todayIso} />
    </main>
  );
}
