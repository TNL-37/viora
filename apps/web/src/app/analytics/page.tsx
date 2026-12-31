import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppNav } from "@/components/app-nav";
import { AnalyticsWorkspace } from "@/components/analytics-workspace";
import { parseAnalyticsRange } from "@/lib/analytics";
import { getAnalyticsPageData } from "@/lib/analytics-queries";

type AnalyticsPageProps = {
  searchParams: Promise<{ range?: string }>;
};

export const metadata: Metadata = { title: "Analytics & Export" };

export default async function AnalyticsPage({ searchParams }: AnalyticsPageProps) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/analytics");
  }

  const rangeDays = parseAnalyticsRange(params.range);
  const data = await getAnalyticsPageData(userId, rangeDays);
  if (!data) {
    redirect("/onboarding");
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <AppNav
        active="analytics"
        eyebrow={"VIORA \u00B7 Analytics Lab"}
        title="Progress & Data Export"
        description="Analyze calories against weight trends, estimated 1RM progression, muscle volume, recovery adherence, and download your complete logs."
      />
      <AnalyticsWorkspace data={data} />
    </main>
  );
}
