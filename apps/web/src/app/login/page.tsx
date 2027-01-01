import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import Image from "next/image";
import { auth, signIn, signOut } from "@/auth";
import { Button } from "@/components/ui/button";

type LoginPageProps = {
  searchParams: Promise<{
    callbackUrl?: string;
    error?: string;
  }>;
};

function getSafeCallbackUrl(raw?: string): string {
  if (
    !raw ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.includes("\\")
  ) {
    return "/dashboard";
  }
  return raw;
}

export const metadata: Metadata = { title: "Sign In" };

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const [cookieStore, params] = await Promise.all([cookies(), searchParams]);
  const hasSessionCookie =
    cookieStore.has("authjs.session-token") ||
    cookieStore.has("__Secure-authjs.session-token");
  const session = hasSessionCookie ? await auth() : null;
  const callbackUrl = getSafeCallbackUrl(params.callbackUrl);
  const googleEnabled = Boolean(
    process.env["AUTH_GOOGLE_ID"] && process.env["AUTH_GOOGLE_SECRET"],
  );

  if (session?.user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-6 py-16 text-foreground">
        <div className="w-full max-w-md space-y-6 rounded-2xl border border-border bg-card p-8 shadow-sm">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5"><Image src="/icon-192.png" alt="VIORA" width={32} height={32} priority className="h-8 w-8 rounded-lg object-cover ring-1 ring-white/15" /><p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">VIORA</p></div>
            <h1 className="text-2xl font-semibold tracking-tight">
              You&apos;re signed in
            </h1>
            <p className="text-sm text-muted-foreground">
              Signed in as {session.user.email ?? session.user.name ?? "your account"}.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <Link
              href={callbackUrl}
              className="inline-flex h-10 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              Open Dashboard
            </Link>
            <form
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/" });
              }}
            >
              <Button type="submit" variant="outline" className="w-full">
                Sign out
              </Button>
            </form>
          </div>

        <div className="flex flex-wrap items-center justify-center gap-3 border-t border-border pt-4 text-[11px] text-muted-foreground">
          <Link href="/privacy" className="hover:text-foreground hover:underline">
            Privacy Policy
          </Link>
          <span>&middot;</span>
          <Link href="/terms" className="hover:text-foreground hover:underline">
            Terms of Use
          </Link>
        </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 py-16 text-foreground">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-border bg-card p-8 shadow-sm">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5"><Image src="/icon-192.png" alt="VIORA" width={32} height={32} priority className="h-8 w-8 rounded-lg object-cover ring-1 ring-white/15" /><p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">VIORA</p></div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Sign in to VIORA
          </h1>
          <p className="text-sm text-muted-foreground">
            Database-backed authentication is active on this workspace.
          </p>
        </div>

        {params.error ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            Sign-in could not be completed. Please try again.
          </div>
        ) : null}

        {googleEnabled ? (
          <form
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: callbackUrl });
            }}
          >
            <Button type="submit" className="w-full">
              Continue with Google
            </Button>
          </form>
        ) : (
          <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            Google sign-in is wired and will activate automatically once{" "}
            <code className="text-foreground">AUTH_GOOGLE_ID</code> and{" "}
            <code className="text-foreground">AUTH_GOOGLE_SECRET</code> are added
            to <code className="text-foreground">.env</code>.
          </div>
        )}

        <Link
          href="/"
          className="inline-flex h-10 w-full items-center justify-center rounded-md border border-border px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
        >
          Back to home
        </Link>

        <div className="flex flex-wrap items-center justify-center gap-3 border-t border-border pt-4 text-[11px] text-muted-foreground">
          <Link href="/privacy" className="hover:text-foreground hover:underline">
            Privacy Policy
          </Link>
          <span>&middot;</span>
          <Link href="/terms" className="hover:text-foreground hover:underline">
            Terms of Use
          </Link>
        </div>
      </div>
    </main>
  );
}
