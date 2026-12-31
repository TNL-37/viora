import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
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
        <p className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.18em] text-viora-emerald">
          <ShieldCheck className="h-3.5 w-3.5" />
          Privacy &amp; Data Handling
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">Privacy Policy</h1>
        <p className="text-xs text-muted-foreground">
          Last updated: December 31, 2026 &middot; Applies to the VIORA web and installable mobile app.
        </p>
      </header>

      <div className="space-y-6 text-sm leading-relaxed text-muted-foreground">
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">1. What Information We Store</h2>
          <p>
            When you sign in with Google, VIORA receives your basic account details (name, email
            address, and profile image) via NextAuth to maintain your authenticated session. Any
            metrics you choose to enter &mdash; profile preferences, dietary rules, allergies, body
            measurements, daily weigh-ins, water, sleep, check-ins, meal logs, workout logs, weekly
            meal plans, grocery items, and AI Coach chat history &mdash; are stored in our
            PostgreSQL database (Neon) linked to your account.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">2. Meal Photos &amp; AI Processing</h2>
          <p>
            Meal photos uploaded on <code className="text-foreground">/nutrition</code> are resized
            and compressed inside your browser and checked server-side in memory before being sent
            to Google&apos;s Gemini API for nutritional estimation. VIORA does not save raw meal
            photos to disk or to its database. Text prompts for nutrition estimation, weekly meal
            planning, and the AI Coach are sent to Gemini solely to generate your requested output.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">3. Third-Party Services</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong className="text-foreground">Google OAuth:</strong> Handles sign-in authentication.</li>
            <li><strong className="text-foreground">Neon PostgreSQL:</strong> Stores account and fitness records.</li>
            <li><strong className="text-foreground">Google Gemini API:</strong> Powers meal estimation, photo scanning, meal planning, and coaching.</li>
            <li><strong className="text-foreground">Open Food Facts:</strong> Serves public global food search queries initiated from Nutrition.</li>
            <li><strong className="text-foreground">Resend:</strong> Delivers feedback messages you explicitly submit via <code className="text-foreground">/feedback</code>.</li>
          </ul>
          <p>VIORA does not sell your personal data or use third-party advertising trackers.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">4. Caching &amp; Security</h2>
          <p>
            Sessions use secure database-backed auth cookies. VIORA intentionally does not register
            an offline caching service worker so authenticated health data is not retained stale
            across sign-outs or device switches.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">5. Export, Deletion &amp; Contact</h2>
          <p>
            You can download a complete JSON backup (including meal plans and AI Coach history) or
            category CSVs anytime from <code className="text-foreground">/analytics</code> or{" "}
            <code className="text-foreground">/settings</code>. Deleting your account inside{" "}
            <code className="text-foreground">/settings</code> permanently cascades and removes
            your profile, logs, plans, and chat records from PostgreSQL. For privacy questions,
            sign in and send a note through <code className="text-foreground">/feedback</code>.
          </p>
        </section>
      </div>

      <footer className="mt-10 flex items-center gap-4 border-t border-border pt-6 text-xs text-muted-foreground">
        <Link href="/terms" className="hover:text-foreground">Terms of Use</Link>
        <Link href="/login" className="hover:text-foreground">Sign in</Link>
      </footer>
    </main>
  );
}
