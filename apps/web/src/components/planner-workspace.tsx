"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { logAiMealBatchAction } from "@/app/actions/nutrition";
import {
  addGroceryItemAction,
  clearCheckedGroceriesAction,
  deleteGroceryItemAction,
  generateWeeklyMealPlanAction,
  markPlanEntryLoggedAction,
  rebuildGroceryListAction,
  swapMealPlanEntryAction,
  toggleGroceryItemAction,
} from "@/app/actions/planner";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { DIET_LABELS, MEAL_TYPE_LABELS } from "@/lib/nutrition";
import {
  DAY_FULL_LABELS,
  DAY_LABELS,
  GROCERY_CATEGORIES,
  formatGroceryListForCopy,
  getMondayIso,
  shiftIsoDate,
  type GroceryCategory,
  type MealPlanEntryView,
  type PlannerPageData,
} from "@/lib/planner";

function getInitialDayIndex(todayIso: string, weekStartIso: string): number {
  const t = Date.parse(`${todayIso}T00:00:00Z`);
  const w = Date.parse(`${weekStartIso}T00:00:00Z`);
  if (!Number.isFinite(t) || !Number.isFinite(w)) return 0;
  const diff = Math.floor((t - w) / 86_400_000);
  if (diff >= 0 && diff <= 6) return diff;
  return 0;
}

export function PlannerWorkspace({ data }: { data: PlannerPageData }) {
  const router = useRouter();
  const { notifySync } = useSync();
  const { profile, plan, aiEnabled } = data;

  const currentMondayIso = getMondayIso(profile.todayIso);
  const prevWeekIso = shiftIsoDate(profile.weekStartIso, -7);
  const nextWeekIso = shiftIsoDate(profile.weekStartIso, 7);
  const isCurrentWeek = profile.weekStartIso === currentMondayIso;

  const [selectedDay, setSelectedDay] = useState<number>(() =>
    getInitialDayIndex(profile.todayIso, profile.weekStartIso),
  );
  const [focusNote, setFocusNote] = useState("");
  const [swapNoteId, setSwapNoteId] = useState<string | null>(null);
  const [swapNoteText, setSwapNoteText] = useState("");
  const [copiedGroceries, setCopiedGroceries] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [customName, setCustomName] = useState("");
  const [customQty, setCustomQty] = useState("1 pack");
  const [customCat, setCustomCat] = useState<GroceryCategory>("Produce");
  const [isPending, startTransition] = useTransition();

  const dayEntries = useMemo(
    () => (plan ? plan.entries.filter((e) => e.dayIndex === selectedDay) : []),
    [plan, selectedDay],
  );

  const dayTotals = useMemo(() => {
    return dayEntries.reduce(
      (acc, e) => ({
        calories: acc.calories + e.calories,
        proteinG: acc.proteinG + e.proteinG,
        carbsG: acc.carbsG + e.carbsG,
        fatG: acc.fatG + e.fatG,
      }),
      { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    );
  }, [dayEntries]);

  const groupedGroceries = useMemo(() => {
    const groups = new Map<GroceryCategory, NonNullable<typeof plan>["groceryItems"]>();
    for (const item of plan?.groceryItems ?? []) {
      const list = groups.get(item.category) ?? [];
      list.push(item);
      groups.set(item.category, list);
    }
    return GROCERY_CATEGORIES.map((cat) => ({
      category: cat,
      items: groups.get(cat) ?? [],
    })).filter((g) => g.items.length > 0);
  }, [plan]);

  const checkedCount = (plan?.groceryItems ?? []).filter((g) => g.checked).length;
  const totalGroceries = (plan?.groceryItems ?? []).length;

  function handleGenerate() {
    if (!aiEnabled || isPending) return;
    setBanner(null);
    setBusyKey("generate");
    startTransition(async () => {
      const res = await generateWeeklyMealPlanAction({
        weekStartIso: profile.weekStartIso,
        focusNote: focusNote.trim() || undefined,
      });
      setBusyKey(null);
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setFocusNote("");
      setBanner({
        kind: "ok",
        text: `Built ${res.mealCount} meals and ${res.groceryCount} merged grocery items for week of ${profile.weekStartIso}.`,
      });
      notifySync("planner");
      router.refresh();
    });
  }

  function handleSwap(entry: MealPlanEntryView, note?: string) {
    if (!aiEnabled || isPending) return;
    setBanner(null);
    setBusyKey(`swap-${entry.id}`);
    startTransition(async () => {
      const res = await swapMealPlanEntryAction({
        entryId: entry.id,
        note: note?.trim() || undefined,
      });
      setBusyKey(null);
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setSwapNoteId(null);
      setSwapNoteText("");
      setBanner({
        kind: "ok",
        text: `Swapped to "${res.name}" and refreshed your grocery list.`,
      });
      notifySync("planner");
      router.refresh();
    });
  }

  function handleLogMeal(entry: MealPlanEntryView) {
    if (isPending) return;
    setBanner(null);
    setBusyKey(`log-${entry.id}`);
    startTransition(async () => {
      const logRes = await logAiMealBatchAction({
        date: profile.todayIso,
        mealType: entry.mealType,
        saveToLibrary: true,
        items: [
          {
            name: entry.name,
            cuisineRegion: entry.cuisineRegion,
            servingLabel: entry.servingLabel,
            servingGrams: entry.servingGrams,
            caloriesPerServing: entry.calories,
            proteinG: entry.proteinG,
            carbsG: entry.carbsG,
            fatG: entry.fatG,
            fiberG: entry.fiberG,
            dietType: entry.dietType,
            allergens: entry.allergens,
            confidence: "MEDIUM",
            uncertaintyPct: 15,
            servings: 1,
          },
        ],
      });
      if (!logRes.ok) {
        setBusyKey(null);
        setBanner({ kind: "error", text: logRes.error });
        return;
      }
      await markPlanEntryLoggedAction({ entryId: entry.id });
      setBusyKey(null);
      setBanner({
        kind: "ok",
        text: `Logged "${entry.name}" to today's ${MEAL_TYPE_LABELS[entry.mealType]} in Nutrition.`,
      });
      notifySync("nutrition");
      notifySync("planner");
      router.refresh();
    });
  }

  function handleToggleGrocery(itemId: string, nextChecked: boolean) {
    setBusyKey(`g-${itemId}`);
    startTransition(async () => {
      const res = await toggleGroceryItemAction({ itemId, checked: nextChecked });
      setBusyKey(null);
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("planner");
      router.refresh();
    });
  }

  function handleRebuildGroceries() {
    if (!plan) return;
    setBusyKey("rebuild-grocery");
    setBanner(null);
    startTransition(async () => {
      const res = await rebuildGroceryListAction(plan.id);
      setBusyKey(null);
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setBanner({
        kind: "ok",
        text: `Re-aggregated ${res.count} grocery items from your weekly meals (custom items kept).`,
      });
      notifySync("planner");
      router.refresh();
    });
  }

  function handleClearChecked() {
    if (!plan || checkedCount === 0) return;
    setBusyKey("clear-checked");
    setBanner(null);
    startTransition(async () => {
      const res = await clearCheckedGroceriesAction({ mealPlanId: plan.id });
      setBusyKey(null);
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setBanner({
        kind: "ok",
        text: `Cleared ${res.deleted} checked grocery item(s).`,
      });
      notifySync("planner");
      router.refresh();
    });
  }

  async function handleCopyGroceries() {
    if (!plan) return;
    const text = formatGroceryListForCopy(plan.weekStartIso, plan.groceryItems);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedGroceries(true);
      window.setTimeout(() => setCopiedGroceries(false), 2200);
    } catch {
      setBanner({ kind: "error", text: "Clipboard access was blocked by your browser." });
    }
  }

  function handleAddCustomItem(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!plan || !customName.trim()) return;
    setBusyKey("add-grocery");
    setBanner(null);
    startTransition(async () => {
      const res = await addGroceryItemAction({
        mealPlanId: plan.id,
        name: customName.trim(),
        quantityLabel: customQty.trim() || "1 pack",
        category: customCat,
      });
      setBusyKey(null);
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setCustomName("");
      setCustomQty("1 pack");
      notifySync("planner");
      router.refresh();
    });
  }

  function handleDeleteGrocery(itemId: string) {
    setBusyKey(`del-${itemId}`);
    startTransition(async () => {
      const res = await deleteGroceryItemAction({ itemId });
      setBusyKey(null);
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("planner");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Targets & Generator Bar */}
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 print:hidden">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <CalendarDays className="h-4 w-4 text-viora-emerald" />
                <span>Week of {profile.weekStartIso}</span>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-background/60 p-0.5">
                <Link
                  href={`/planner?week=${prevWeekIso}`}
                  aria-label="Previous week"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Link>
                {!isCurrentWeek ? (
                  <Link
                    href="/planner"
                    className="px-2 font-mono text-[10px] font-semibold text-viora-emerald hover:underline"
                  >
                    Today
                  </Link>
                ) : (
                  <span className="px-2 font-mono text-[10px] text-muted-foreground">This week</span>
                )}
                <Link
                  href={`/planner?week=${nextWeekIso}`}
                  aria-label="Next week"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
            <p className="font-mono text-sm font-bold text-foreground">
              {profile.targetCalories} kcal/day{" "}
              <span className="font-normal text-muted-foreground">
                &middot; P {profile.targetProteinG}g &middot; C {profile.targetCarbsG}g &middot; F {profile.targetFatG}g
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-1 font-mono text-[10px]">
              <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-muted-foreground">
                {DIET_LABELS[profile.dietPreference]}
              </span>
              <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-muted-foreground">
                {profile.mealsPerDay} meals/day &middot; &le;{profile.maxCookMinutes} min
              </span>
              {profile.allergies.length > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-viora-coral/40 bg-viora-coral/10 px-2.5 py-0.5 text-viora-coral">
                  <ShieldAlert className="h-3 w-3" />
                  Avoid: {profile.allergies.join(", ")}
                </span>
              ) : null}
              {profile.targetSource === "ADAPTIVE_TDEE" ? (
                <span className="rounded-full border border-viora-emerald/40 bg-viora-emerald/10 px-2.5 py-0.5 text-viora-emerald">
                  Synced with Adaptive TDEE
                </span>
              ) : null}
              {profile.isMinor ? (
                <span className="rounded-full border border-viora-cyan/40 bg-viora-cyan/10 px-2.5 py-0.5 text-viora-cyan">
                  Youth safety active
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {!aiEnabled ? (
          <div className="flex items-start gap-2 rounded-xl border border-viora-amber/40 bg-viora-amber/10 px-3.5 py-2.5 text-xs text-viora-amber">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Meal generation requires a server-side Gemini API key.</span>
          </div>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            maxLength={240}
            value={focusNote}
            disabled={isPending || !aiEnabled}
            onChange={(e) => setFocusNote(e.target.value)}
            placeholder='Optional note (e.g., "high-protein Indian lunches, quick weekday breakfasts, prep-friendly")...'
            className="h-10 flex-1 rounded-xl border border-input bg-background px-3.5 text-sm outline-none focus:border-ring disabled:opacity-50"
          />
          <Button
            type="button"
            disabled={isPending || !aiEnabled}
            onClick={handleGenerate}
            className="h-10 gap-1.5 px-5"
          >
            {busyKey === "generate" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{plan ? "Regenerate Week" : "Generate 7-Day Plan"}</span>
          </Button>
        </div>

        {plan?.summary ? (
          <p className="rounded-xl border border-border/80 bg-background/50 px-3.5 py-2.5 text-xs text-muted-foreground">
            <strong className="text-foreground">Plan focus:</strong> {plan.summary}
          </p>
        ) : null}
      </section>

      {banner ? (
        <div
          role={banner.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs print:hidden ${
            banner.kind === "error"
              ? "border-viora-coral/40 bg-viora-coral/10 text-viora-coral"
              : "border-viora-emerald/40 bg-viora-emerald/10 text-viora-emerald"
          }`}
        >
          {banner.kind === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      ) : null}

      {!plan ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/50 px-6 py-14 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-viora-emerald/30 bg-viora-emerald/10">
            <ChefHat className="h-6 w-6 text-viora-emerald" />
          </div>
          <h2 className="text-base font-semibold text-foreground">
            No weekly plan generated for {profile.weekStartIso} yet
          </h2>
          <p className="mt-1.5 max-w-md text-xs text-muted-foreground">
            Click <strong>Generate 7-Day Plan</strong> above to build a full week tailored to your macro targets, diet, allergies, cuisines, and cook-time limit &mdash; complete with an auto-merged grocery list.
          </p>
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] print:grid-cols-1">
          {/* Left: 7-Day Meal Schedule */}
          <section className="space-y-4 rounded-2xl border border-border bg-card p-5 print:border-0 print:p-0">
            <div className="flex flex-wrap gap-1.5 print:hidden">
              {DAY_LABELS.map((label, idx) => {
                const isActive = idx === selectedDay;
                const count = plan.entries.filter((e) => e.dayIndex === idx).length;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setSelectedDay(idx)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? "border-viora-emerald/50 bg-viora-emerald/15 text-viora-emerald"
                        : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                    <span className="ml-1 font-mono text-[10px] opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  {DAY_FULL_LABELS[selectedDay]}
                </h2>
                <p className="font-mono text-[11px] text-muted-foreground">
                  {dayEntries[0]?.dateIso ?? ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="rounded-lg border border-border bg-background/60 px-3 py-1.5 font-mono text-[11px]">
                  <strong className="text-foreground">{Math.round(dayTotals.calories)}</strong>
                  <span className="text-muted-foreground">
                    /{plan.targetCalories} kcal &middot; P {Math.round(dayTotals.proteinG)}g &middot; C {Math.round(dayTotals.carbsG)}g &middot; F {Math.round(dayTotals.fatG)}g
                  </span>
                </div>
                <Link
                  href="/coach"
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-viora-emerald/35 bg-viora-emerald/10 px-2.5 text-[11px] font-medium text-viora-emerald hover:bg-viora-emerald/20 print:hidden"
                >
                  Ask Coach
                </Link>
              </div>
            </div>

            <div className="space-y-3">
              {dayEntries.map((entry) => {
                const isExpanded = expandedId === entry.id;
                const isSwapping = busyKey === `swap-${entry.id}`;
                const isLogging = busyKey === `log-${entry.id}`;
                const showSwapNote = swapNoteId === entry.id;
                return (
                  <article
                    key={entry.id}
                    className="space-y-2.5 rounded-xl border border-border/90 bg-background/40 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-viora-cyan">
                            {MEAL_TYPE_LABELS[entry.mealType]}
                          </span>
                          <span className="rounded-md border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            {entry.cuisineRegion}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
                            <Clock className="h-3 w-3" />
                            {entry.cookMinutes} min
                          </span>
                          {entry.loggedAtIso ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-viora-emerald/40 bg-viora-emerald/10 px-2 py-0.5 font-mono text-[10px] text-viora-emerald">
                              <Check className="h-3 w-3" />
                              Logged
                            </span>
                          ) : null}
                        </div>
                        <h3 className="text-sm font-semibold text-foreground">
                          {entry.name}
                        </h3>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {entry.servingLabel} ({Math.round(entry.servingGrams)}g) &middot;{" "}
                          <strong className="text-foreground">{Math.round(entry.calories)} kcal</strong> &middot; P{" "}
                          {entry.proteinG}g &middot; C {entry.carbsG}g &middot; F {entry.fatG}g
                        </p>
                      </div>
                    </div>

                    {entry.safety.warnings.length > 0 ? (
                      <div className="flex items-start gap-2 rounded-lg border border-viora-coral/40 bg-viora-coral/10 px-3 py-2 text-[11px] text-viora-coral">
                        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{entry.safety.warnings.join(" / ")}</span>
                      </div>
                    ) : null}

                    {entry.notes ? (
                      <p className="text-xs text-muted-foreground">{entry.notes}</p>
                    ) : null}

                    {isExpanded ? (
                      <div className="rounded-lg border border-border bg-card/70 px-3 py-2.5">
                        <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Ingredients
                        </p>
                        <ul className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                          {entry.ingredients.map((ing, idx) => (
                            <li key={`${ing.name}-${idx}`}>
                              {ing.name} &mdash;{" "}
                              <span className="font-mono text-[11px] text-foreground">
                                {ing.quantity} {ing.unit}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {showSwapNote ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSwap(entry, swapNoteText);
                        }}
                        className="flex flex-wrap items-center gap-2 pt-1 print:hidden"
                      >
                        <input
                          type="text"
                          maxLength={180}
                          value={swapNoteText}
                          onChange={(e) => setSwapNoteText(e.target.value)}
                          placeholder='Optional hint (e.g., "lighter, no paneer, 15 min")...'
                          className="h-8 min-w-[200px] flex-1 rounded-lg border border-input bg-background px-2.5 text-xs outline-none focus:border-ring"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          disabled={isPending || !aiEnabled}
                          className="h-8 gap-1 text-xs"
                        >
                          {isSwapping ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                          <span>Replace</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSwapNoteId(null);
                            setSwapNoteText("");
                          }}
                          className="h-8 text-xs"
                        >
                          Cancel
                        </Button>
                      </form>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2 pt-0.5 print:hidden">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isPending}
                        onClick={() => handleLogMeal(entry)}
                        className="h-8 gap-1.5 text-xs"
                      >
                        {isLogging ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <UtensilsCrossed className="h-3.5 w-3.5 text-viora-emerald" />
                        )}
                        <span>Log Today</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isPending || !aiEnabled}
                        onClick={() => {
                          setSwapNoteId(showSwapNote ? null : entry.id);
                          setSwapNoteText("");
                        }}
                        className="h-8 gap-1.5 text-xs"
                      >
                        {isSwapping ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5 text-viora-cyan" />
                        )}
                        <span>Swap</span>
                      </Button>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                        className="ml-auto text-xs text-muted-foreground hover:text-foreground"
                      >
                        {isExpanded ? "Hide ingredients" : `Ingredients (${entry.ingredients.length})`}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Right: Aggregated Auto-Grocery Checklist */}
          <section className="flex flex-col space-y-4 rounded-2xl border border-border bg-card p-5 print:border-0 print:p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-viora-emerald" />
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Grocery List
                  </h2>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {checkedCount}/{totalGroceries} checked &middot; Week of {plan.weekStartIso}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleCopyGroceries()}
                  className="h-8 gap-1 px-2.5 text-xs"
                >
                  {copiedGroceries ? (
                    <Check className="h-3.5 w-3.5 text-viora-emerald" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedGroceries ? "Copied" : "Copy"}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => window.print()}
                  className="h-8 gap-1 px-2.5 text-xs"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={handleRebuildGroceries}
                  className="h-8 gap-1 px-2.5 text-xs"
                >
                  {busyKey === "rebuild-grocery" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Sync</span>
                </Button>
              </div>
            </div>

            {checkedCount > 0 ? (
              <div className="flex items-center justify-between rounded-lg border border-border/80 bg-background/40 px-3 py-1.5 text-[11px] text-muted-foreground print:hidden">
                <span>{checkedCount} item(s) checked off</span>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleClearChecked}
                  className="font-medium text-viora-coral hover:underline disabled:opacity-50"
                >
                  {busyKey === "clear-checked" ? "Clearing..." : "Clear checked"}
                </button>
              </div>
            ) : null}

            <div className="max-h-[460px] space-y-4 overflow-y-auto pr-1 print:max-h-none print:overflow-visible">
              {groupedGroceries.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No grocery items yet.
                </p>
              ) : (
                groupedGroceries.map((group) => (
                  <div key={group.category} className="space-y-1.5">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {group.category}
                    </p>
                    <ul className="space-y-1.5">
                      {group.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-center gap-2 rounded-lg border border-border/70 bg-background/40 px-2.5 py-2 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={item.checked}
                            disabled={busyKey === `g-${item.id}`}
                            onChange={(e) => handleToggleGrocery(item.id, e.target.checked)}
                            aria-label={`Mark ${item.name} bought`}
                            className="h-4 w-4 shrink-0 accent-emerald-500"
                          />
                          <div className="min-w-0 flex-1">
                            <span
                              className={
                                item.checked
                                  ? "text-muted-foreground line-through"
                                  : "text-foreground"
                              }
                            >
                              {item.name}
                            </span>
                            {item.isCustom ? (
                              <span className="ml-1.5 rounded border border-border px-1 py-0.5 font-mono text-[9px] text-muted-foreground">
                                custom
                              </span>
                            ) : null}
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                            {item.quantityLabel}
                          </span>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDeleteGrocery(item.id)}
                            aria-label={`Remove ${item.name}`}
                            className="text-muted-foreground hover:text-viora-coral print:hidden"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleAddCustomItem}
              className="space-y-2 border-t border-border pt-3 print:hidden"
            >
              <div className="grid grid-cols-[minmax(0,1fr)_88px] gap-2">
                <input
                  type="text"
                  maxLength={100}
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Add custom item..."
                  className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs outline-none focus:border-ring"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={customQty}
                  onChange={(e) => setCustomQty(e.target.value)}
                  placeholder="Qty"
                  className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs outline-none focus:border-ring"
                />
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={customCat}
                  onChange={(e) => setCustomCat(e.target.value as GroceryCategory)}
                  className="h-9 flex-1 rounded-lg border border-input bg-background px-2.5 text-xs outline-none focus:border-ring"
                >
                  {GROCERY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isPending || !customName.trim()}
                  className="h-9 gap-1 px-3"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
