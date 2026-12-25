import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { auth, signOut } from "@/auth";
import { prisma } from "@viora/db";
import { Button } from "@/components/ui/button";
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
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const showWelcome = params.welcome === "1";
  const showSaved = params.saved === "1";

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-1.5">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-viora-emerald">
            VIORA &middot; Profile Settings
          </p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Profile &amp; Targets
          </h1>
          <p className="text-sm text-muted-foreground">
            Update metrics, training preferences, dietary rules, or recovery
            targets. Changes recalculate live before saving.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/"
            className="inline-flex h-8 items-center justify-center rounded-md border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            Home
          </Link>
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

      {showWelcome ? (
        <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-viora-emerald/40 bg-viora-emerald/10 px-4 py-3 text-sm text-viora-emerald">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Onboarding complete. Your profile and starting baseline are saved to
            Neon - the full dashboard lands on Day 7, and you can adjust any
            target below anytime.
          </span>
        </div>
      ) : showSaved ? (
        <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-viora-emerald/40 bg-viora-emerald/10 px-4 py-3 text-sm text-viora-emerald">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Profile changes saved.</span>
        </div>
      ) : null}

      <ProfileForm mode="settings" initial={initial} todayIso={todayIso} />
    </main>
  );
}
