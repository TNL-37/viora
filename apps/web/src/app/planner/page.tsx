import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppNav } from "@/components/app-nav";
import { PlannerWorkspace } from "@/components/planner-workspace";
import { plannerIsoDateSchema } from "@/lib/planner";
import { getPlannerPageData } from "@/lib/planner-queries";

export const metadata: Metadata = { title: "Meal Planner" };

type PlannerPageProps = {
  searchParams: Promise<{ week?: string }>;
};

export default async function PlannerPage({ searchParams }: PlannerPageProps) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/planner");
  }

  const parsedWeek = plannerIsoDateSchema.safeParse(params.week);
  const data = await getPlannerPageData(userId, parsedWeek.success ? parsedWeek.data : undefined);
  if (!data) {
    redirect("/onboarding");
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="print:hidden">
        <AppNav
          active="planner"
          eyebrow={"VIORA \u00B7 Meal Planning"}
          title="Weekly Meal Planner"
          description="Seven-day menus calibrated to your energy targets, diet, allergies, and cook time - paired with a merged, checkable grocery list."
        />
      </div>
      <PlannerWorkspace data={data} />
    </main>
  );
}
