import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

export const metadata: Metadata = { title: "Terms of Use" };

export default function TermsPage() {
  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-6 py-14 text-foreground">
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to VIORA
      </Link>

      <header className="mb-8 space-y-2 border-b border-border pb-6">
        <p className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.18em] text-viora-cyan">
          <FileText className="h-3.5 w-3.5" />
          Terms &amp; Disclaimers
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">Terms of Use</h1>
        <p className="text-xs text-muted-foreground">
          Last updated: December 31, 2026 &middot; Please read before using VIORA.
        </p>
      </header>

      <div className="space-y-6 text-sm leading-relaxed text-muted-foreground">
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">1. Educational &amp; Tracking Purpose Only</h2>
          <p>
            VIORA provides fitness logging, deterministic energy/training estimates, meal planning
            ideas, and AI-assisted coaching for informational and self-tracking purposes only. It
            is not a medical device and does not provide medical diagnosis, treatment, or clinical
            nutrition therapy. Consult a qualified healthcare professional before making major
            dietary or exercise changes, especially if you have medical conditions or injuries.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">2. AI Estimates &amp; Allergen Responsibility</h2>
          <p>
            AI-generated calorie, macro, ingredient, and photo estimates carry inherent uncertainty
            and may miss hidden cooking oils, sauces, or cross-contamination. Always verify
            packaged labels and ingredients directly against severe food allergies or dietary
            restrictions before consuming any dish.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">3. Your Account &amp; Acceptable Use</h2>
          <p>
            You are responsible for keeping your Google sign-in credentials secure and entering
            accurate personal inputs. Do not abuse automated endpoints, upload non-image or
            malicious files, attempt to access another user&apos;s records, or misuse the feedback
            and AI features.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">4. Data Ownership &amp; Availability</h2>
          <p>
            You retain ownership of the logs and records you enter into VIORA and may export or
            permanently delete your account at any time from{" "}
            <code className="text-foreground">/settings</code>. The app is provided on an
            &ldquo;as-is&rdquo; basis without uptime or fitness-outcome guarantees, and external
            services (such as Gemini or Open Food Facts) may experience occasional interruptions.
          </p>
        </section>
      </div>

      <footer className="mt-10 flex items-center gap-4 border-t border-border pt-6 text-xs text-muted-foreground">
        <Link href="/privacy" className="hover:text-foreground">Privacy Policy</Link>
        <Link href="/login" className="hover:text-foreground">Sign in</Link>
      </footer>
    </main>
  );
}
