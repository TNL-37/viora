import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppNav } from "@/components/app-nav";
import { LogsWorkspace } from "@/components/logs-workspace";
import { getLogsPageData } from "@/lib/logging-queries";

export const metadata: Metadata = { title: "Daily Logs" };

export default async function LogsPage() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/logs");
  }

  const data = await getLogsPageData(userId);
  if (!data) {
    redirect("/onboarding");
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <AppNav
        active="logs"
        eyebrow="VIORA · Daily Logs"
        title="Daily Tracking & Readiness"
        description="Log scale weight, hydration, sleep, and daily recovery signals. Trends, sleep debt, and readiness recalculate live via @viora/engine."
      />
      <LogsWorkspace data={data} />
    </main>
  );
}
