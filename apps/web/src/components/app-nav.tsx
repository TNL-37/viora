import Link from "next/link";
import { Activity, Ruler, Settings } from "lucide-react";
import { signOut } from "@/auth";
import { NavSyncBadge } from "@/components/nav-sync-badge";
import { Button } from "@/components/ui/button";

export type AppNavSection = "logs" | "measurements" | "settings";

interface AppNavProps {
  active: AppNavSection;
  eyebrow: string;
  title: string;
  description: string;
}

const NAV_ITEMS: Array<{
  key: AppNavSection;
  href: string;
  label: string;
  Icon: typeof Activity;
}> = [
  { key: "logs", href: "/logs", label: "Daily Logs", Icon: Activity },
  { key: "measurements", href: "/measurements", label: "Measurements", Icon: Ruler },
  { key: "settings", href: "/settings", label: "Settings", Icon: Settings },
];

export function AppNav({ active, eyebrow, title, description }: AppNavProps) {
  return (
    <header className="mb-6 space-y-4 border-b border-border pb-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-viora-emerald">
            {eyebrow}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {title}
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <NavSyncBadge />
          <Link
            href="/"
            className="inline-flex h-8 items-center justify-center rounded-md border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            Home
          </Link>
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/" });
            }}
          >
            <Button type="submit" variant="outline" size="sm">
              Sign out
            </Button>
          </form>
        </div>
      </div>

      <nav
        aria-label="Primary workspace navigation"
        className="flex flex-wrap items-center gap-2"
      >
        {NAV_ITEMS.map(({ key, href, label, Icon }) => {
          const isActive = key === active;
          return (
            <Link
              key={key}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors ${
                isActive
                  ? "border-viora-emerald/40 bg-viora-emerald/15 text-viora-emerald"
                  : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
