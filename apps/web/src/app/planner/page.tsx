import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppNav } from "@/components/app-nav";
import { PlannerWorkspace } from "@/components/planner-workspace";
import { getPlannerPageData } from "@/lib/planner-queries";

export default async function PlannerPage() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/planner");
  }

  const data = await getPlannerPageData(userId);
  if (!data) {
    redirect("/onboarding");
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <AppNav
        active="planner"
        eyebrow={"VIORA \u00B7 Meal Planning"}
        title="Weekly Meal Planner"
        description="Seven-day menus calibrated to your energy targets, diet, allergies, and cook time - paired with a merged, checkable grocery list."
      />
      <PlannerWorkspace data={data} />
    </main>
  );
}
