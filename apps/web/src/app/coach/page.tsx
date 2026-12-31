import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppNav } from "@/components/app-nav";
import { CoachWorkspace } from "@/components/coach-workspace";
import { getCoachPageData } from "@/lib/coach-queries";

export const metadata: Metadata = { title: "AI Coach" };

export default async function CoachPage() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/coach");
  }

  const data = await getCoachPageData(userId);
  if (!data) {
    redirect("/onboarding");
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
      <AppNav
        active="coach"
        eyebrow={"VIORA \u00B7 AI Coach"}
        title="Explainable Coach"
        description={"Evidence-based answers grounded directly in your @viora/engine trends, logged meals, workouts, allergies, and injury flags."}
      />
      <CoachWorkspace data={data} />
    </main>
  );
}
