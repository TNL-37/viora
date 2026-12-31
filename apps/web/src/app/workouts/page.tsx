import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppNav } from "@/components/app-nav";
import { WorkoutsWorkspace } from "@/components/workouts-workspace";
import { getWorkoutsPageData } from "@/lib/workout-queries";

type WorkoutsPageProps = {
  searchParams: Promise<{
    date?: string;
  }>;
};

export const metadata: Metadata = { title: "Workouts" };

export default async function WorkoutsPage({ searchParams }: WorkoutsPageProps) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/workouts");
  }

  const data = await getWorkoutsPageData(userId, params.date);
  if (!data) {
    redirect("/onboarding");
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <AppNav
        active="workouts"
        eyebrow={"VIORA \u00B7 Training"}
        title="Workouts & Progression"
        description={"Build templates, log sets with auto-save and PR detection, and get readiness-gated progression targets \u2014 with injury-safe exercise swaps."}
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card/60 px-4 py-2.5 text-xs text-muted-foreground"><span>Want estimated 1RM curves and muscle volume trends?</span><Link href="/analytics" className="font-medium text-viora-amber hover:underline">Open Analytics Lab &rarr;</Link></div>
      <WorkoutsWorkspace data={data} />
    </main>
  );
}
