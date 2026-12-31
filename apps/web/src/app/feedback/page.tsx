import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppNav } from "@/components/app-nav";
import { FeedbackForm } from "@/components/feedback-form";

export const metadata: Metadata = { title: "Feedback" };

export default async function FeedbackPage() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    redirect("/login?callbackUrl=/feedback");
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <AppNav
        active="feedback"
        eyebrow={"VIORA \u00B7 Feedback"}
        title="Share Private Feedback"
        description="Spot a bug, math question, or feature idea? Send it straight to the team without exposing anyone\u2019s email address."
      />
      <FeedbackForm
        userId={userId}
        hasAccountEmail={Boolean(session?.user?.email)}
      />
    </main>
  );
}
