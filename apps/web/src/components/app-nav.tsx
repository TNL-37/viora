import Link from "next/link";
import Image from "next/image";
import {
  Activity,
  BarChart3,
  CalendarDays,
  Dumbbell,
  MessageSquareText,
  LayoutDashboard,
  MessageSquarePlus,
  Ruler,
  Settings,
  UtensilsCrossed,
} from "lucide-react";
import { signOut } from "@/auth";
import { NavSyncBadge } from "@/components/nav-sync-badge";
import { Button } from "@/components/ui/button";

export type AppNavSection =
  | "dashboard"
  | "nutrition"
  | "planner"
  | "workouts"
  | "coach"
  | "analytics"
  | "logs"
  | "measurements"
  | "settings"
  | "feedback";

interface AppNavProps {
  active: AppNavSection;
  eyebrow: string;
  title: string;
  description: string;
}

const NAV_ITEMS: Array<{
  key: Exclude<AppNavSection, "feedback">;
  href: string;
  label: string;
  Icon: typeof Activity;
}> = [
  { key: "dashboard", href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { key: "nutrition", href: "/nutrition", label: "Nutrition", Icon: UtensilsCrossed },
  { key: "planner", href: "/planner", label: "Planner", Icon: CalendarDays },
  { key: "workouts", href: "/workouts", label: "Workouts", Icon: Dumbbell },
  { key: "coach", href: "/coach", label: "Coach", Icon: MessageSquareText },
  { key: "analytics", href: "/analytics", label: "Analytics", Icon: BarChart3 },
  { key: "logs", href: "/logs", label: "Daily Logs", Icon: Activity },
  { key: "measurements", href: "/measurements", label: "Measurements", Icon: Ruler },
  { key: "settings", href: "/settings", label: "Settings", Icon: Settings },
];

export function AppNav({ active, eyebrow, title, description }: AppNavProps) {
  const feedbackActive = active === "feedback";

  return (
    <header className="mb-6 space-y-4 border-b border-border pb-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Link href="/dashboard" className="inline-flex items-center gap-2 transition-opacity hover:opacity-85"><Image src="/icon-192.png" alt="VIORA" width={24} height={24} className="h-6 w-6 rounded-md object-cover ring-1 ring-white/15" /><span className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-viora-emerald">{eyebrow}</span></Link>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {title}
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
        </div>

        <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          <NavSyncBadge />
          <Link
            href="/feedback"
            aria-current={feedbackActive ? "page" : undefined}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
              feedbackActive
                ? "border-viora-emerald/40 bg-viora-emerald/15 text-viora-emerald"
                : "border-border bg-card text-foreground hover:bg-muted"
            }`}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>Feedback</span>
          </Link>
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
        className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
      >
        {NAV_ITEMS.map(({ key, href, label, Icon }) => {
          const isActive = key === active;
          return (
            <Link
              key={key}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors ${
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
