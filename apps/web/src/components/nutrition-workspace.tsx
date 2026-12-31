"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Flame,
  Globe,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import {
  createCustomFoodAction,
  deleteMealItemAction,
  estimateMealWithAiAction,
  logAiMealBatchAction,
  logExternalFoodAction,
  logFoodItemAction,
  quickRelogItemAction,
  searchGlobalFoodsAction,
  updateMealItemServingsAction,
} from "@/app/actions/nutrition";
import { SaveStatus } from "@/components/save-status";
import { FoodPhotoScanner } from "@/components/food-photo-scanner";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { shiftIsoDate } from "@/lib/dashboard";
import { formatShortDateLabel } from "@/lib/logging";
import {
  ALLERGEN_OPTIONS,
  DIET_LABELS,
  DIET_TYPES,
  MEAL_TYPES,
  MEAL_TYPE_LABELS,
  computeCalorieBand,
  round1,
  type AiFoodDraftItem,
  type DietPreference,
  type FoodConfidence,
  type FoodSearchItem,
  type MealItemView,
  type MealType,
  type NutritionPageData,
} from "@/lib/nutrition";
import { useAutoSave } from "@/lib/use-auto-save";

const CONFIDENCE_BADGE: Record<FoodConfidence, string> = {
  HIGH: "border-viora-emerald/35 bg-viora-emerald/15 text-viora-emerald",
  MEDIUM: "border-viora-cyan/35 bg-viora-cyan/15 text-viora-cyan",
  LOW: "border-viora-amber/35 bg-viora-amber/15 text-viora-amber",
};

type AddTab = "search" | "ai" | "custom";

function MealItemRow({
  item,
  onDelete,
  deleting,
}: {
  item: MealItemView;
  onDelete: (id: string) => void;
  deleting: boolean;
}) {
  const [servingsText, setServingsText] = useState(String(item.servings));
  const [prevServerServings, setPrevServerServings] = useState(item.servings);

  const saveFn = useCallback(
    async (servings: number) => {
      const res = await updateMealItemServingsAction({ id: item.id, servings });
      if (!res.ok) return res;
      return { ok: true as const, data: res.id };
    },
    [item.id],
  );

  const autoSave = useAutoSave<number, string>({
    saveFn,
    debounceMs: 650,
    syncScope: "nutrition",
  });

  if (item.servings !== prevServerServings) {
    setPrevServerServings(item.servings);
    if (
      !autoSave.hasUnsaved &&
      autoSave.status !== "saving" &&
      autoSave.status !== "pending"
    ) {
      setServingsText(String(item.servings));
    }
  }

  const parsedNum = Number(servingsText);
  const ratio =
    Number.isFinite(parsedNum) && parsedNum > 0 && item.servings > 0
      ? parsedNum / item.servings
      : 1;
  const shownCal = Math.round(item.calories * ratio);
  const shownBand = computeCalorieBand(shownCal, item.uncertaintyPct);

  function handleChange(raw: string) {
    setServingsText(raw);
    const val = Number(raw);
    if (!raw.trim() || !Number.isFinite(val)) {
      autoSave.setHint("Enter valid servings");
      return;
    }
    if (val < 0.05 || val > 50) {
      autoSave.setHint("Range: 0.05-50");
      return;
    }
    autoSave.schedule(Math.round(val * 100) / 100);
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-background/40 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="truncate text-xs font-semibold text-foreground">
            {item.name}
          </p>
          <span
            className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${CONFIDENCE_BADGE[item.confidence]}`}
          >
            {item.confidence} &plusmn;{item.uncertaintyPct}%
          </span>
          {item.safety.allergenMatches.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-viora-coral/40 bg-viora-coral/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-viora-coral">
              <ShieldAlert className="h-2.5 w-2.5" />
              {item.safety.allergenMatches.join(", ")}
            </span>
          ) : null}
          {item.safety.dietConflict && item.dietType ? (
            <span className="rounded-full border border-viora-amber/40 bg-viora-amber/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-viora-amber">
              {DIET_LABELS[item.dietType]}
            </span>
          ) : null}
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">
          {item.servingLabel} ({Math.round(item.grams * ratio)}g) &middot; P{" "}
          {round1(item.proteinG * ratio)}g &middot; C {round1(item.carbsG * ratio)}g &middot; F{" "}
          {round1(item.fatG * ratio)}g
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <SaveStatus
          status={autoSave.status}
          lastSavedAt={autoSave.lastSavedAt}
          error={autoSave.error}
          pendingHint={autoSave.pendingHint}
          onRetry={() => void autoSave.retry()}
          idleLabel=""
        />
        <div className="flex items-center gap-1">
          <input
            type="number"
            step="0.25"
            min="0.05"
            max="50"
            inputMode="decimal"
            aria-label={`Servings for ${item.name}`}
            value={servingsText}
            onChange={(e) => handleChange(e.target.value)}
            className="h-8 w-16 rounded-md border border-input bg-background px-2 text-center font-mono text-xs outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
          />
          <span className="font-mono text-[10px] text-muted-foreground">srv</span>
        </div>
        <div className="min-w-[82px] text-right font-mono">
          <p className="text-xs font-bold text-foreground">{shownCal} kcal</p>
          <p className="text-[10px] text-muted-foreground">
            {shownBand.caloriesMin}&ndash;{shownBand.caloriesMax}
          </p>
        </div>
        <button
          type="button"
          disabled={deleting}
          onClick={() => onDelete(item.id)}
          aria-label={`Delete ${item.name}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-viora-coral disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function NutritionWorkspace({ data }: { data: NutritionPageData }) {
  const router = useRouter();
  const { notifySync } = useSync();
  const { dateIso, todayIso, profile, targets, dayTotals, meals } = data;

  const [activeTab, setActiveTab] = useState<AddTab>("search");
  const [selectedMealType, setSelectedMealType] = useState<MealType>("LUNCH");
  const [servingsToAdd, setServingsToAdd] = useState("1");
  const [hideConflicts, setHideConflicts] = useState(false);

  const [banner, setBanner] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [isMutating, startMutation] = useTransition();

  // Search tab state (Local instant + Live Open Food Facts global lookup)
  const [query, setQuery] = useState("");
  const [globalResults, setGlobalResults] = useState<FoodSearchItem[]>([]);
  const [globalSearchedFor, setGlobalSearchedFor] = useState<string | null>(null);
  const [isSearchingGlobal, startGlobalSearch] = useTransition();

  // AI tab state (Gemini universal cuisine estimator)
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiDrafts, setAiDrafts] = useState<Array<AiFoodDraftItem & { servings: number }>>([]);
  const [aiModelUsed, setAiModelUsed] = useState<string | null>(null);
  const [aiMealSummary, setAiMealSummary] = useState<string | null>(null);
  const [aiSaveToLib, setAiSaveToLib] = useState(true);
  const [isAiPending, startAiTransition] = useTransition();

  // Custom food tab state
  const [cName, setCName] = useState("");
  const [cBrand, setCBrand] = useState("");
  const [cRegion, setCRegion] = useState("Custom");
  const [cServingLabel, setCServingLabel] = useState("1 serving");
  const [cGrams, setCGrams] = useState("100");
  const [cCalories, setCCalories] = useState("");
  const [cProtein, setCProtein] = useState("");
  const [cCarbs, setCCarbs] = useState("");
  const [cFat, setCFat] = useState("");
  const [cFiber, setCFiber] = useState("");
  const [cDiet, setCDiet] = useState<DietPreference>(profile.dietPreference);
  const [cAllergens, setCAllergens] = useState<string[]>([]);

  const filteredLocal = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.localFoods
      .filter((item) => {
        if (hideConflicts && (item.safety.allergenMatches.length > 0 || item.safety.dietConflict)) {
          return false;
        }
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          (item.brand?.toLowerCase().includes(q) ?? false) ||
          item.category.toLowerCase().includes(q) ||
          (item.region?.toLowerCase().includes(q) ?? false)
        );
      })
      .slice(0, 24);
  }, [data.localFoods, hideConflicts, query]);

  const filteredGlobal = useMemo(() => {
    if (!hideConflicts) return globalResults;
    return globalResults.filter(
      (item) => item.safety.allergenMatches.length === 0 && !item.safety.dietConflict,
    );
  }, [globalResults, hideConflicts]);

  function getAddServings(): number {
    const n = Number(servingsToAdd);
    return Number.isFinite(n) && n >= 0.05 && n <= 50 ? n : 1;
  }

  function navigateDate(nextIso: string) {
    router.push(`/nutrition?date=${encodeURIComponent(nextIso)}`);
  }

  function handleGlobalSearch() {
    const q = query.trim();
    if (q.length < 2) {
      setBanner({ kind: "error", text: "Type at least 2 characters to search worldwide foods." });
      return;
    }
    setBanner(null);
    startGlobalSearch(async () => {
      const res = await searchGlobalFoodsAction(q);
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setGlobalResults(res.global);
      setGlobalSearchedFor(q);
      if (res.global.length === 0) {
        setBanner({
          kind: "ok",
          text: `No packaged matches for "${q}" — try the AI Text & Photo tab to estimate any dish.`,
        });
      }
    });
  }

  function handleLogFood(item: FoodSearchItem) {
    setBanner(null);
    const servings = getAddServings();
    startMutation(async () => {
      const res =
        item.origin === "LOCAL" && item.localId
          ? await logFoodItemAction({
              date: dateIso,
              mealType: selectedMealType,
              foodItemId: item.localId,
              servings,
            })
          : await logExternalFoodAction({
              date: dateIso,
              mealType: selectedMealType,
              servings,
              food: {
                externalCode: item.externalCode ?? "",
                name: item.name,
                brand: item.brand,
                category: item.category,
                region: item.region,
                servingLabel: item.servingLabel,
                servingGrams: item.servingGrams,
                caloriesPerServing: item.caloriesPerServing,
                proteinG: item.proteinG,
                carbsG: item.carbsG,
                fatG: item.fatG,
                fiberG: item.fiberG,
                dietType: item.dietType,
                allergens: item.allergens,
                confidence: item.confidence,
                uncertaintyPct: item.uncertaintyPct,
              },
            });

      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("nutrition");
      setBanner({
        kind: "ok",
        text: `Logged ${servings}x ${item.name} to ${MEAL_TYPE_LABELS[selectedMealType]}.`,
      });
    });
  }

  function handleDeleteMealItem(id: string) {
    setBanner(null);
    startMutation(async () => {
      const res = await deleteMealItemAction({ id });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("nutrition");
    });
  }

  function handleQuickRelog(mealItemId: string, name: string) {
    setBanner(null);
    startMutation(async () => {
      const res = await quickRelogItemAction({
        sourceMealItemId: mealItemId,
        date: dateIso,
        mealType: selectedMealType,
      });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("nutrition");
      setBanner({
        kind: "ok",
        text: `Re-logged ${name} to ${MEAL_TYPE_LABELS[selectedMealType]}.`,
      });
    });
  }

  function handleEstimateAi(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBanner(null);
    startAiTransition(async () => {
      const res = await estimateMealWithAiAction({ prompt: aiPrompt });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setAiDrafts(res.items.map((item) => ({ ...item, servings: 1 })));
      setAiMealSummary(null);
      setAiModelUsed(res.model);
    });
  }

  function handleSaveAiDrafts() {
    if (aiDrafts.length === 0) return;
    setBanner(null);
    startMutation(async () => {
      const res = await logAiMealBatchAction({
        date: dateIso,
        mealType: selectedMealType,
        saveToLibrary: aiSaveToLib,
        items: aiDrafts.map((item) => ({
          name: item.name,
          cuisineRegion: item.cuisineRegion,
          servingLabel: item.servingLabel,
          servingGrams: item.servingGrams,
          caloriesPerServing: item.caloriesPerServing,
          proteinG: item.proteinG,
          carbsG: item.carbsG,
          fatG: item.fatG,
          fiberG: item.fiberG,
          dietType: item.dietType,
          allergens: item.allergens,
          confidence: item.confidence,
          uncertaintyPct: item.uncertaintyPct,
          servings: item.servings,
        })),
      });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("nutrition");
      setAiDrafts([]);
      setAiPrompt("");
      setAiMealSummary(null);
      setBanner({
        kind: "ok",
        text: `Logged ${res.count} AI-estimated item(s) to ${MEAL_TYPE_LABELS[selectedMealType]}.`,
      });
    });
  }

  function handleCreateCustom(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBanner(null);
    const grams = Number(cGrams);
    const cal = Number(cCalories);
    const pro = Number(cProtein || "0");
    const carb = Number(cCarbs || "0");
    const fat = Number(cFat || "0");
    const fib = cFiber.trim() ? Number(cFiber) : null;

    startMutation(async () => {
      const res = await createCustomFoodAction({
        name: cName,
        brand: cBrand,
        region: cRegion || "Custom",
        servingLabel: cServingLabel,
        servingGrams: grams,
        caloriesPerServing: cal,
        proteinG: pro,
        carbsG: carb,
        fatG: fat,
        fiberG: fib,
        dietType: cDiet,
        allergens: cAllergens,
        logNow: true,
        date: dateIso,
        mealType: selectedMealType,
        servings: getAddServings(),
      });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("nutrition");
      setCName("");
      setCBrand("");
      setCCalories("");
      setCProtein("");
      setCCarbs("");
      setCFat("");
      setCFiber("");
      setCAllergens([]);
      setBanner({
        kind: "ok",
        text: `Saved and logged custom food to ${MEAL_TYPE_LABELS[selectedMealType]}.`,
      });
    });
  }

  const calPct = targets
    ? Math.min(100, Math.round((dayTotals.calories / Math.max(1, targets.calories)) * 100))
    : 0;
  const remainingCal = targets ? targets.calories - dayTotals.calories : null;
  const maxHistoryCal = Math.max(
    targets?.calories ?? 2000,
    ...data.history14d.map((p) => p.calories),
    1,
  );

  return (
    <div className="space-y-6">
      {/* Date Navigation & Daily Calorie Summary */}
      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <article className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigateDate(shiftIsoDate(dateIso, -1))}
                aria-label="Previous day"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background hover:bg-muted"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 font-mono text-xs font-semibold">
                <Calendar className="h-3.5 w-3.5 text-viora-emerald" />
                <span>{dateIso === todayIso ? `Today (${dateIso})` : dateIso}</span>
              </div>
              <button
                type="button"
                onClick={() => navigateDate(shiftIsoDate(dateIso, 1))}
                aria-label="Next day"
                disabled={dateIso >= todayIso}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background hover:bg-muted disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              {dateIso !== todayIso ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => navigateDate(todayIso)}
                >
                  Today
                </Button>
              ) : null}
            </div>

            {targets ? (
              <span className="rounded-full border border-border bg-muted/50 px-2.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                {targets.confidenceTier === "NONE"
                  ? `Adaptive TDEE: ${targets.loggedDaysInWindow}/7 days`
                  : `Adaptive TDEE (${targets.confidenceTier})`}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <div className="flex items-baseline gap-2">
                <Flame className="h-5 w-5 self-center text-viora-amber" />
                <span className="font-mono text-4xl font-bold text-foreground">
                  {dayTotals.calories.toLocaleString("en-US")}
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  {targets ? `/ ${targets.calories.toLocaleString("en-US")} kcal` : "kcal logged"}
                </span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                Uncertainty band: {dayTotals.caloriesMin.toLocaleString("en-US")}&ndash;
                {dayTotals.caloriesMax.toLocaleString("en-US")} kcal
              </p>
            </div>

            {remainingCal !== null ? (
              <div className="text-right">
                <p
                  className={`font-mono text-lg font-semibold ${
                    remainingCal >= 0 ? "text-viora-emerald" : "text-viora-coral"
                  }`}
                >
                  {remainingCal >= 0
                    ? `${remainingCal.toLocaleString("en-US")} left`
                    : `${Math.abs(remainingCal).toLocaleString("en-US")} over`}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Target band {targets!.calorieMin}&ndash;{targets!.calorieMax}
                </p>
              </div>
            ) : null}
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full transition-all ${
                targets && dayTotals.calories > targets.calorieMax
                  ? "bg-viora-coral"
                  : "bg-viora-emerald"
              }`}
              style={{ width: `${calPct}%` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Protein", val: dayTotals.proteinG, goal: targets?.proteinG ?? null, color: "bg-viora-emerald", text: "text-viora-emerald" },
              { label: "Carbs", val: dayTotals.carbsG, goal: targets?.carbsG ?? null, color: "bg-viora-cyan", text: "text-viora-cyan" },
              { label: "Fat", val: dayTotals.fatG, goal: targets?.fatG ?? null, color: "bg-viora-amber", text: "text-viora-amber" },
              { label: "Fiber", val: dayTotals.fiberG, goal: 30, color: "bg-muted-foreground", text: "text-foreground" },
            ].map((m) => {
              const pct = m.goal ? Math.min(100, Math.round((m.val / Math.max(1, m.goal)) * 100)) : 0;
              return (
                <div key={m.label} className="space-y-1 rounded-xl border border-border bg-background/40 p-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">{m.label}</span>
                    <span className={`font-mono font-semibold ${m.text}`}>{m.val}g</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div className={`h-full rounded-full ${m.color}`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {m.goal ? `of ${m.goal}g` : "--"}
                  </p>
                </div>
              );
            })}
          </div>
          {targets?.safetyNote ? (
            <p className="text-[11px] text-viora-amber">{targets.safetyNote}</p>
          ) : null}
        </article>

        {/* 14-Day Calorie Adherence Strip */}
        <article className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div>
            <h2 className="text-sm font-semibold tracking-tight">14-Day Intake History</h2>
            <p className="text-xs text-muted-foreground">
              Completed days (&ge;500 kcal) automatically feed Adaptive TDEE.
            </p>
          </div>
          <div className="flex h-36 items-end gap-1.5 pt-2">
            {data.history14d.map((pt) => {
              const heightPct = pt.calories > 0 ? Math.max(6, Math.round((pt.calories / maxHistoryCal) * 100)) : 2;
              const isSelected = pt.date === dateIso;
              const over = targets ? pt.calories > targets.calorieMax : false;
              return (
                <button
                  key={pt.date}
                  type="button"
                  onClick={() => navigateDate(pt.date)}
                  title={`${formatShortDateLabel(pt.date)}: ${pt.calories} kcal`}
                  className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
                >
                  <div
                    className={`w-full rounded-t transition-all ${
                      pt.calories === 0
                        ? "bg-muted/60"
                        : over
                          ? "bg-viora-coral/80"
                          : isSelected
                            ? "bg-viora-emerald"
                            : "bg-viora-cyan/70 group-hover:bg-viora-emerald"
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <span
                    className={`font-mono text-[9px] ${
                      isSelected ? "font-bold text-viora-emerald" : "text-muted-foreground"
                    }`}
                  >
                    {pt.date.slice(-2)}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[11px] text-muted-foreground">
            <span>
              Diet profile:{" "}
              <strong className="text-foreground">{DIET_LABELS[profile.dietPreference]}</strong>
            </span>
            <span>
              Allergen guard:{" "}
              <strong className="text-foreground">
                {profile.allergies.length > 0 ? profile.allergies.join(", ") : "None set"}
              </strong>
            </span>
          </div>
        </article>
      </section>

      {banner ? (
        <div
          role={banner.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-xl border px-4 py-2.5 text-xs ${
            banner.kind === "ok"
              ? "border-viora-emerald/40 bg-viora-emerald/10 text-viora-emerald"
              : "border-viora-coral/40 bg-viora-coral/10 text-viora-coral"
          }`}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{banner.text}</span>
        </div>
      ) : null}

      {/* Universal 3-Tier Food Adder */}
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "search", label: "Search All Foods", Icon: Search },
                { id: "ai", label: "AI Text & Photo", Icon: Sparkles },
                { id: "custom", label: "Custom Food", Icon: Plus },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                  activeTab === id
                    ? "border-viora-emerald/40 bg-viora-emerald/15 text-viora-emerald"
                    : "border-border bg-background/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Target meal slot"
              value={selectedMealType}
              onChange={(e) => setSelectedMealType(e.target.value as MealType)}
              className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs font-medium outline-none focus:border-ring"
            >
              {MEAL_TYPES.map((mt) => (
                <option key={mt} value={mt}>
                  {MEAL_TYPE_LABELS[mt]}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1">
              <input
                type="number"
                step="0.25"
                min="0.05"
                max="50"
                inputMode="decimal"
                aria-label="Servings to add"
                value={servingsToAdd}
                onChange={(e) => setServingsToAdd(e.target.value)}
                className="h-9 w-16 rounded-lg border border-input bg-background px-2 text-center font-mono text-xs outline-none focus:border-ring"
              />
              <span className="font-mono text-[11px] text-muted-foreground">srv</span>
            </div>
          </div>
        </div>

        {/* Tab 1: Local DB + Global Open Food Facts */}
        {activeTab === "search" ? (
          <div className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleGlobalSearch();
                    }
                  }}
                  placeholder="Search roti, ramen, tacos, Greek yogurt, branded snacks..."
                  className="h-10 w-full rounded-lg border border-input bg-background pr-3 pl-9 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={isSearchingGlobal || query.trim().length < 2}
                onClick={handleGlobalSearch}
                className="h-10 gap-1.5"
              >
                {isSearchingGlobal ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Globe className="h-4 w-4 text-viora-cyan" />
                )}
                Search Global Database
              </Button>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={hideConflicts}
                onChange={(e) => setHideConflicts(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              Hide allergen &amp; diet conflicts ({profile.allergies.length} allergen guard(s))
            </label>

            <div className="space-y-2">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Your Library &amp; Cached Dishes ({filteredLocal.length})
              </p>
              <div className="grid max-h-72 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredLocal.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-background/40 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1">
                        <p className="truncate text-xs font-medium text-foreground">
                          {item.name}
                        </p>
                        {item.safety.allergenMatches.length > 0 ? (
                          <AlertTriangle className="h-3 w-3 shrink-0 text-viora-coral" />
                        ) : null}
                      </div>
                      <p className="truncate font-mono text-[10px] text-muted-foreground">
                        {item.servingLabel} &middot; {Math.round(item.caloriesPerServing)} kcal &middot; P{round1(item.proteinG)} C{round1(item.carbsG)} F{round1(item.fatG)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isMutating}
                      onClick={() => handleLogFood(item)}
                      className="h-7 shrink-0 px-2.5 text-xs"
                    >
                      <Plus className="mr-0.5 h-3 w-3" />
                      Add
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            {filteredGlobal.length > 0 ? (
              <div className="space-y-2 border-t border-border pt-3">
                <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-viora-cyan">
                  <Globe className="h-3 w-3" />
                  Global Open Food Facts Matches for &ldquo;{globalSearchedFor}&rdquo; ({filteredGlobal.length})
                </p>
                <div className="grid max-h-64 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {filteredGlobal.map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 rounded-xl border border-viora-cyan/25 bg-viora-cyan/5 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-foreground">
                          {item.name}
                          {item.brand ? (
                            <span className="ml-1 font-normal text-muted-foreground">
                              ({item.brand})
                            </span>
                          ) : null}
                        </p>
                        <p className="truncate font-mono text-[10px] text-muted-foreground">
                          {item.servingLabel} &middot; {Math.round(item.caloriesPerServing)} kcal &middot; P{round1(item.proteinG)} C{round1(item.carbsG)} F{round1(item.fatG)}
                        </p>
                        {item.safety.warnings.length > 0 ? (
                          <p className="truncate text-[10px] text-viora-coral">
                            {item.safety.warnings[0]}
                          </p>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isMutating}
                        onClick={() => handleLogFood(item)}
                        className="h-7 shrink-0 px-2.5 text-xs"
                      >
                        <Plus className="mr-0.5 h-3 w-3" />
                        Log
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Tab 2: Universal AI Estimator (Every Cuisine & Dish) */}
        {activeTab === "ai" ? (
          <div className="space-y-4">
            {!data.aiEnabled ? (
              <div className="rounded-xl border border-viora-amber/40 bg-viora-amber/10 px-4 py-3 text-xs text-viora-amber">
                AI Text & Photo is not active on this server yet. Search your library and the Global Database right now.
              </div>
            ) : null}

            <form onSubmit={handleEstimateAi} className="space-y-3">
              <textarea
                rows={2}
                maxLength={400}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder='Describe any dish in any cuisine (e.g., "2 plates Hyderabadi haleem with fried onions", "tonkotsu ramen with soft boiled egg", "2 carne asada tacos and horchata")...'
                className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground">
                  Every dish is cross-checked against your allergies &amp; diet rules in code.
                </span>
                <Button
                  type="submit"
                  disabled={isAiPending || aiPrompt.trim().length < 3}
                  className="gap-1.5"
                >
                  {isAiPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Estimate Nutrition
                </Button>
              </div>
            </form>

            <FoodPhotoScanner
              aiEnabled={data.aiEnabled}
              onEstimated={({ items, model, mealSummary }) => {
                setBanner(null);
                setAiDrafts(items.map((item) => ({ ...item, servings: 1 })));
                setAiModelUsed(model);
                setAiMealSummary(mealSummary);
              }}
            />

            {aiDrafts.length > 0 ? (
              <div className="space-y-3 rounded-xl border border-viora-emerald/30 bg-viora-emerald/5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-viora-emerald">
                    AI Draft ({aiDrafts.length} item(s)) {aiModelUsed ? `\u00B7 ${aiModelUsed}` : ""}
                  </p>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={aiSaveToLib}
                      onChange={(e) => setAiSaveToLib(e.target.checked)}
                      className="h-3.5 w-3.5 accent-emerald-500"
                    />
                    Save to my library for instant reuse
                  </label>
                </div>

                {aiMealSummary ? (
                  <p className="rounded-lg border border-border/80 bg-card/70 px-3 py-2 text-xs text-muted-foreground">
                    <strong className="text-foreground">Photo read:</strong> {aiMealSummary}
                  </p>
                ) : null}

                <div className="space-y-2">
                  {aiDrafts.map((item, idx) => {
                    const scaledCal = Math.round(item.caloriesPerServing * item.servings);
                    const band = computeCalorieBand(scaledCal, item.uncertaintyPct);
                    return (
                      <div
                        key={`${item.name}-${idx}`}
                        className="flex flex-col gap-2 rounded-lg border border-border bg-card px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-foreground">
                              {item.name}
                            </span>
                            <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
                              {item.cuisineRegion}
                            </span>
                            <span
                              className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${CONFIDENCE_BADGE[item.confidence]}`}
                            >
                              {item.confidence} &plusmn;{item.uncertaintyPct}%
                            </span>
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {DIET_LABELS[item.dietType]}
                            </span>
                          </div>
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {item.servingLabel} ({Math.round(item.servingGrams * item.servings)}g) &middot; {scaledCal} kcal ({band.caloriesMin}&ndash;{band.caloriesMax}) &middot; P{round1(item.proteinG * item.servings)} C{round1(item.carbsG * item.servings)} F{round1(item.fatG * item.servings)}
                          </p>
                          {item.safety.warnings.length > 0 ? (
                            <p className="text-[11px] font-medium text-viora-coral">
                              {item.safety.warnings.join(" \u00B7 ")}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            step="0.25"
                            min="0.05"
                            max="50"
                            value={item.servings}
                            aria-label={`Servings for ${item.name}`}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              if (!Number.isFinite(next) || next <= 0) return;
                              setAiDrafts((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, servings: next } : row)),
                              );
                            }}
                            className="h-8 w-16 rounded-md border border-input bg-background px-2 text-center font-mono text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setAiDrafts((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={`Remove ${item.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-viora-coral"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setAiDrafts([])}>
                    Discard
                  </Button>
                  <Button type="button" size="sm" disabled={isMutating} onClick={handleSaveAiDrafts}>
                    Log to {MEAL_TYPE_LABELS[selectedMealType]}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Tab 3: Custom Food Creator */}
        {activeTab === "custom" ? (
          <form onSubmit={handleCreateCustom} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="Dish or food name *"
                className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-ring"
              />
              <input
                type="text"
                value={cBrand}
                onChange={(e) => setCBrand(e.target.value)}
                placeholder="Brand (optional)"
                className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-ring"
              />
              <input
                type="text"
                value={cRegion}
                onChange={(e) => setCRegion(e.target.value)}
                placeholder="Cuisine (e.g. Japanese, Punjabi)"
                className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-ring"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <input
                type="text"
                required
                value={cServingLabel}
                onChange={(e) => setCServingLabel(e.target.value)}
                placeholder="Serving (1 bowl)"
                className="h-10 rounded-lg border border-input bg-background px-3 text-xs outline-none focus:border-ring"
              />
              <input
                type="number"
                required
                min="1"
                step="1"
                value={cGrams}
                onChange={(e) => setCGrams(e.target.value)}
                placeholder="Grams *"
                className="h-10 rounded-lg border border-input bg-background px-3 font-mono text-xs outline-none focus:border-ring"
              />
              <input
                type="number"
                required
                min="0"
                step="1"
                value={cCalories}
                onChange={(e) => setCCalories(e.target.value)}
                placeholder="kcal *"
                className="h-10 rounded-lg border border-input bg-background px-3 font-mono text-xs outline-none focus:border-ring"
              />
              <input
                type="number"
                min="0"
                step="0.1"
                value={cProtein}
                onChange={(e) => setCProtein(e.target.value)}
                placeholder="Protein g"
                className="h-10 rounded-lg border border-input bg-background px-3 font-mono text-xs outline-none focus:border-ring"
              />
              <input
                type="number"
                min="0"
                step="0.1"
                value={cCarbs}
                onChange={(e) => setCCarbs(e.target.value)}
                placeholder="Carbs g"
                className="h-10 rounded-lg border border-input bg-background px-3 font-mono text-xs outline-none focus:border-ring"
              />
              <input
                type="number"
                min="0"
                step="0.1"
                value={cFat}
                onChange={(e) => setCFat(e.target.value)}
                placeholder="Fat g"
                className="h-10 rounded-lg border border-input bg-background px-3 font-mono text-xs outline-none focus:border-ring"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <input
                type="number"
                min="0"
                step="0.1"
                value={cFiber}
                onChange={(e) => setCFiber(e.target.value)}
                placeholder="Fiber g (optional)"
                className="h-9 w-36 rounded-lg border border-input bg-background px-3 font-mono text-xs outline-none focus:border-ring"
              />
              <select
                value={cDiet}
                onChange={(e) => setCDiet(e.target.value as DietPreference)}
                className="h-9 rounded-lg border border-input bg-background px-3 text-xs outline-none focus:border-ring"
              >
                {DIET_TYPES.map((dt) => (
                  <option key={dt} value={dt}>
                    {DIET_LABELS[dt]}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGEN_OPTIONS.map((alg) => {
                  const active = cAllergens.includes(alg);
                  return (
                    <button
                      key={alg}
                      type="button"
                      onClick={() =>
                        setCAllergens((prev) =>
                          active ? prev.filter((x) => x !== alg) : [...prev, alg],
                        )
                      }
                      className={`rounded-full border px-2 py-0.5 text-[10px] transition-colors ${
                        active
                          ? "border-viora-coral/50 bg-viora-coral/15 text-viora-coral"
                          : "border-border text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {alg}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={isMutating} size="sm" className="gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                Save &amp; Log to {MEAL_TYPE_LABELS[selectedMealType]}
              </Button>
            </div>
          </form>
        ) : null}

        {/* Recent 1-tap Re-Log */}
        {data.recentItems.length > 0 ? (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              <RotateCcw className="h-3 w-3" />
              Quick Re-Log
            </p>
            <div className="flex flex-wrap gap-1.5">
              {data.recentItems.map((item) => (
                <button
                  key={item.mealItemId}
                  type="button"
                  disabled={isMutating}
                  onClick={() => handleQuickRelog(item.mealItemId, item.name)}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-background/60 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-viora-emerald/40 hover:bg-viora-emerald/10 disabled:opacity-50"
                >
                  <Plus className="h-3 w-3 text-viora-emerald" />
                  <span className="max-w-[160px] truncate">{item.name}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {Math.round(item.caloriesPerServing)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* 4 Meal Slots (Auto-Saving Servings) */}
      <section className="grid gap-4 lg:grid-cols-2">
        {meals.map((meal) => (
          <article key={meal.mealType} className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <UtensilsCrossed className="h-4 w-4 text-viora-emerald" />
                <h2 className="text-sm font-semibold tracking-tight">
                  {MEAL_TYPE_LABELS[meal.mealType]}
                </h2>
              </div>
              <div className="text-right font-mono text-[11px]">
                <span className="font-bold text-foreground">
                  {meal.totals.calories} kcal
                </span>
                {meal.items.length > 0 ? (
                  <span className="ml-1.5 text-muted-foreground">
                    ({meal.totals.caloriesMin}&ndash;{meal.totals.caloriesMax})
                  </span>
                ) : null}
              </div>
            </div>

            {meal.items.length === 0 ? (
              <p className="py-3 text-xs text-muted-foreground">
                Nothing logged for {MEAL_TYPE_LABELS[meal.mealType].toLowerCase()} yet.
              </p>
            ) : (
              <div className="space-y-2">
                {meal.items.map((item) => (
                  <MealItemRow
                    key={item.id}
                    item={item}
                    onDelete={handleDeleteMealItem}
                    deleting={isMutating}
                  />
                ))}
                <p className="pt-1 font-mono text-[10px] text-muted-foreground">
                  Subtotal: P {meal.totals.proteinG}g &middot; C {meal.totals.carbsG}g &middot; F{" "}
                  {meal.totals.fatG}g &middot; Fiber {meal.totals.fiberG}g
                </p>
              </div>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}
