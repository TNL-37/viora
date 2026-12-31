import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppNav } from "@/components/app-nav";
import { NutritionWorkspace } from "@/components/nutrition-workspace";
import { getNutritionPageData } from "@/lib/nutrition-queries";

type NutritionPageProps = {
  searchParams: Promise<{
    date?: string;
  }>;
};

export const metadata: Metadata = { title: "Nutrition" };

export default async function NutritionPage({ searchParams }: NutritionPageProps) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/nutrition");
  }

  const data = await getNutritionPageData(userId, params.date);
  if (!data) {
    redirect("/onboarding");
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <AppNav
        active="nutrition"
        eyebrow={"VIORA \u00B7 Nutrition"}
        title="Nutrition & Meals"
        description={"Search your library, millions of global foods, or estimate any cuisine with AI \u2014 with calorie uncertainty bands and deterministic allergen checks."}
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card/60 px-4 py-2.5 text-xs text-muted-foreground"><span>Planning meals for the whole week?</span><Link href="/planner" className="font-medium text-viora-cyan hover:underline">Open Weekly Meal Planner &rarr;</Link></div>
      <NutritionWorkspace data={data} />
    </main>
  );
}
