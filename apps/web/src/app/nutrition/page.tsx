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
      <NutritionWorkspace data={data} />
    </main>
  );
}
