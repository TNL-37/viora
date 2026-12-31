import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppNav } from "@/components/app-nav";
import { MeasurementsWorkspace } from "@/components/measurements-workspace";
import { getMeasurementsPageData } from "@/lib/logging-queries";

export const metadata: Metadata = { title: "Measurements" };

export default async function MeasurementsPage() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/measurements");
  }

  const data = await getMeasurementsPageData(userId);
  if (!data) {
    redirect("/onboarding");
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <AppNav
        active="measurements"
        eyebrow="VIORA · Body Measurements"
        title="Body Composition & Sites"
        description="Track 12 body sites with automatic U.S. Navy body-fat %, lean/fat mass, BMI range, FFMI, and symmetry checks via @viora/engine."
      />
      <MeasurementsWorkspace data={data} />
    </main>
  );
}
