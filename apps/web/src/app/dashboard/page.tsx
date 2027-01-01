import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { auth } from "@/auth";
import { AppNav } from "@/components/app-nav";
import { DashboardWorkspace } from "@/components/dashboard-workspace";
import { getDashboardPageData } from "@/lib/dashboard-queries";

type DashboardPageProps = {
  searchParams: Promise<{
    welcome?: string;
    skipped?: string;
  }>;
};

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({
  searchParams,
}: DashboardPageProps) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/dashboard");
  }

  const data = await getDashboardPageData(userId);
  if (!data) {
    redirect("/onboarding");
  }

  const showWelcome = params.welcome === "1";
  const skippedOnboarding = params.skipped === "1";

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <AppNav
        active="dashboard"
        eyebrow={"VIORA \u00B7 Command Center"}
        title="Dashboard Overview"
        description="Unified readiness, trend weight, energy targets, body composition, and instant auto-saving quick logs."
      />

      {showWelcome ? (
        <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-viora-emerald/40 bg-viora-emerald/10 px-4 py-3 text-sm text-viora-emerald">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {skippedOnboarding ? (
              <>
                Welcome to VIORA. Setup was skipped with default preferences in
                place &mdash; fill in any details anytime in{" "}
                <Link
                  href="/settings"
                  className="font-medium underline underline-offset-2"
                >
                  Settings
                </Link>
                .
              </>
            ) : (
              <>
                Welcome to VIORA. Your onboarding baseline is synced &mdash; use
                any quick-log card below to start your streak.
              </>
            )}
          </span>
        </div>
      ) : null}

      <DashboardWorkspace data={data} />
    </main>
  );
}
