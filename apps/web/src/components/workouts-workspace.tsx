"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  Flame,
  History,
  ListChecks,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Trophy,
} from "lucide-react";
import {
  addExerciseToSessionAction,
  addSetToExerciseAction,
  completeWorkoutSessionAction,
  createCustomExerciseAction,
  createCustomTemplateAction,
  createStarterSplitAction,
  deleteTemplateAction,
  deleteWorkoutSessionAction,
  deleteWorkoutSetAction,
  removeSessionExerciseAction,
  startWorkoutSessionAction,
  swapSessionExerciseAction,
  updateWorkoutSetAction,
} from "@/app/actions/workouts";
import { SaveStatus } from "@/components/save-status";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { shiftIsoDate } from "@/lib/dashboard";
import { formatShortDateLabel } from "@/lib/logging";
import {
  EQUIPMENT_LABELS,
  EQUIPMENT_TYPES,
  MOVEMENT_PATTERNS,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  PATTERN_LABELS,
  REST_TIMER_OPTIONS,
  STARTER_SPLIT_BLUEPRINTS,
  formatWeight,
  fromDisplayWeight,
  toDisplayWeight,
  type EquipmentType,
  type MovementPattern,
  type MuscleGroup,
  type UnitSystem,
  type WorkoutExerciseView,
  type WorkoutSetView,
  type WorkoutSplitPreset,
  type WorkoutsPageData,
} from "@/lib/workouts";
import { useAutoSave } from "@/lib/use-auto-save";

type WorkspaceTab = "session" | "templates" | "exercises" | "history";

const READINESS_BADGE: Record<string, string> = {
  PEAK: "border-viora-emerald/40 bg-viora-emerald/15 text-viora-emerald",
  GOOD: "border-viora-cyan/40 bg-viora-cyan/15 text-viora-cyan",
  MODERATE: "border-viora-amber/40 bg-viora-amber/15 text-viora-amber",
  LOW: "border-viora-coral/40 bg-viora-coral/15 text-viora-coral",
};

const PROGRESSION_BADGE: Record<string, string> = {
  INCREASE_WEIGHT: "border-viora-emerald/35 bg-viora-emerald/10 text-viora-emerald",
  ADD_REPS: "border-viora-cyan/35 bg-viora-cyan/10 text-viora-cyan",
  CONSOLIDATE: "border-viora-amber/35 bg-viora-amber/10 text-viora-amber",
  DELOAD: "border-viora-coral/35 bg-viora-coral/10 text-viora-coral",
  START_BASELINE: "border-border bg-muted/40 text-muted-foreground",
};

const PROGRESSION_LABEL: Record<string, string> = {
  INCREASE_WEIGHT: "Add weight",
  ADD_REPS: "Push reps",
  CONSOLIDATE: "Hold & stabilize",
  DELOAD: "Lighter today",
  START_BASELINE: "Set baseline",
};

interface SetPayload {
  weightKg: number;
  reps: number;
  rir: number | null;
  isWarmup: boolean;
  isCompleted: boolean;
}

function SetRow({
  setItem,
  unitSystem,
  isBodyweight,
  onDelete,
  onCompletedRest,
  deleting,
}: {
  setItem: WorkoutSetView;
  unitSystem: UnitSystem;
  isBodyweight: boolean;
  onDelete: (id: string) => void;
  onCompletedRest: () => void;
  deleting: boolean;
}) {
  const unitLabel = unitSystem === "IMPERIAL" ? "lb" : "kg";
  const [weightText, setWeightText] = useState(
    String(toDisplayWeight(setItem.weightKg, unitSystem)),
  );
  const [repsText, setRepsText] = useState(String(setItem.reps));
  const [rirText, setRirText] = useState(
    setItem.rir !== null ? String(setItem.rir) : "",
  );
  const [isWarmup, setIsWarmup] = useState(setItem.isWarmup);
  const [isCompleted, setIsCompleted] = useState(setItem.isCompleted);
  const [live1RmKg, setLive1RmKg] = useState<number | null>(setItem.estimated1RmKg);
  const [livePr, setLivePr] = useState<boolean>(setItem.isPr);

  const saveFn = useCallback(
    async (payload: SetPayload) => {
      const res = await updateWorkoutSetAction({ id: setItem.id, ...payload });
      if (!res.ok) return res;
      setLive1RmKg(res.estimated1RmKg);
      setLivePr(res.isPr);
      return { ok: true as const, data: res.id };
    },
    [setItem.id],
  );

  const autoSave = useAutoSave<SetPayload, string>({
    saveFn,
    debounceMs: 550,
    syncScope: "workouts",
  });

  function pushUpdate(overrides?: Partial<SetPayload>) {
    const rawW = overrides?.weightKg !== undefined ? overrides.weightKg : fromDisplayWeight(Number(weightText || "0"), unitSystem);
    const rawR = overrides?.reps !== undefined ? overrides.reps : Number(repsText || "0");
    const parsedRir =
      overrides?.rir !== undefined
        ? overrides.rir
        : rirText.trim() === ""
          ? null
          : Number(rirText);

    if (!Number.isFinite(rawW) || rawW < 0 || rawW > 600) {
      autoSave.setHint("Invalid weight");
      return;
    }
    if (!Number.isFinite(rawR) || rawR < 0 || rawR > 300) {
      autoSave.setHint("Invalid reps");
      return;
    }
    if (parsedRir !== null && (!Number.isFinite(parsedRir) || parsedRir < 0 || parsedRir > 5)) {
      autoSave.setHint("RIR: 0-5");
      return;
    }

    autoSave.schedule({
      weightKg: rawW,
      reps: Math.round(rawR),
      rir: parsedRir === null ? null : Math.round(parsedRir),
      isWarmup: overrides?.isWarmup ?? isWarmup,
      isCompleted: overrides?.isCompleted ?? isCompleted,
    });
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 transition-colors ${
        isCompleted
          ? "border-viora-emerald/35 bg-viora-emerald/5"
          : "border-border/80 bg-background/40"
      }`}
    >
      <span className="w-7 font-mono text-xs font-semibold text-muted-foreground">
        {isWarmup ? "W" : `#${setItem.setNumber}`}
      </span>

      <div className="flex items-center gap-1">
        <input
          type="number"
          step={unitSystem === "IMPERIAL" ? "2.5" : "0.5"}
          min="0"
          max="1300"
          inputMode="decimal"
          aria-label={`Set ${setItem.setNumber} weight`}
          value={weightText}
          onChange={(e) => {
            setWeightText(e.target.value);
            const val = Number(e.target.value || "0");
            if (Number.isFinite(val) && val >= 0) {
              pushUpdate({ weightKg: fromDisplayWeight(val, unitSystem) });
            }
          }}
          className="h-8 w-20 rounded-md border border-input bg-background px-2 text-center font-mono text-xs outline-none focus:border-ring"
        />
        <span className="font-mono text-[10px] text-muted-foreground">
          {isBodyweight ? `+${unitLabel}` : unitLabel}
        </span>
      </div>

      <div className="flex items-center gap-1">
        <input
          type="number"
          min="0"
          max="300"
          inputMode="numeric"
          aria-label={`Set ${setItem.setNumber} reps`}
          value={repsText}
          onChange={(e) => {
            setRepsText(e.target.value);
            const val = Number(e.target.value || "0");
            if (Number.isFinite(val) && val >= 0) {
              pushUpdate({ reps: Math.round(val) });
            }
          }}
          className="h-8 w-16 rounded-md border border-input bg-background px-2 text-center font-mono text-xs outline-none focus:border-ring"
        />
        <span className="font-mono text-[10px] text-muted-foreground">reps</span>
      </div>

      <div className="flex items-center gap-1">
        <input
          type="number"
          min="0"
          max="5"
          inputMode="numeric"
          placeholder="2"
          aria-label={`Set ${setItem.setNumber} RIR`}
          value={rirText}
          onChange={(e) => {
            setRirText(e.target.value);
            const trimmed = e.target.value.trim();
            if (!trimmed) {
              pushUpdate({ rir: null });
              return;
            }
            const val = Number(trimmed);
            if (Number.isFinite(val) && val >= 0 && val <= 5) {
              pushUpdate({ rir: Math.round(val) });
            }
          }}
          className="h-8 w-12 rounded-md border border-input bg-background px-1.5 text-center font-mono text-xs outline-none focus:border-ring"
        />
        <span className="font-mono text-[10px] text-muted-foreground">RIR</span>
      </div>

      <button
        type="button"
        onClick={() => {
          const next = !isWarmup;
          setIsWarmup(next);
          pushUpdate({ isWarmup: next });
        }}
        className={`h-8 rounded-md border px-2 font-mono text-[10px] font-medium transition-colors ${
          isWarmup
            ? "border-viora-amber/40 bg-viora-amber/15 text-viora-amber"
            : "border-border text-muted-foreground hover:bg-muted"
        }`}
      >
        Warmup
      </button>

      <button
        type="button"
        onClick={() => {
          const next = !isCompleted;
          setIsCompleted(next);
          pushUpdate({ isCompleted: next });
          if (next && !isWarmup) onCompletedRest();
        }}
        aria-label={`Mark set ${setItem.setNumber} completed`}
        className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors ${
          isCompleted
            ? "border-viora-emerald/50 bg-viora-emerald/20 text-viora-emerald"
            : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
        }`}
      >
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>{isCompleted ? "Done" : "Log"}</span>
      </button>

      <div className="ml-auto flex items-center gap-2">
        {livePr && isCompleted && !isWarmup ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-viora-amber/50 bg-viora-amber/20 px-2 py-0.5 font-mono text-[10px] font-bold text-viora-amber">
            <Trophy className="h-3 w-3" />
            PR
          </span>
        ) : null}
        {live1RmKg && isCompleted && !isWarmup ? (
          <span className="font-mono text-[10px] text-muted-foreground">
            e1RM {formatWeight(live1RmKg, unitSystem)}
          </span>
        ) : null}
        <SaveStatus
          status={autoSave.status}
          lastSavedAt={autoSave.lastSavedAt}
          error={autoSave.error}
          pendingHint={autoSave.pendingHint}
          onRetry={() => void autoSave.retry()}
          idleLabel=""
        />
        <button
          type="button"
          disabled={deleting}
          onClick={() => onDelete(setItem.id)}
          aria-label={`Delete set ${setItem.setNumber}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-viora-coral disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function WorkoutsWorkspace({ data }: { data: WorkoutsPageData }) {
  const router = useRouter();
  const { notifySync } = useSync();
  const unitSystem = data.profile.unitSystem;

  const [tab, setTab] = useState<WorkspaceTab>("session");
  const [banner, setBanner] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [isMutating, startMutation] = useTransition();

  // Built-in lightweight rest timer
  const [restSecondsLeft, setRestSecondsLeft] = useState<number | null>(null);
  const [defaultRestSec, setDefaultRestSec] = useState<number>(90);

  useEffect(() => {
    if (restSecondsLeft === null) return;
    const id = window.setInterval(() => {
      setRestSecondsLeft((prev) => {
        if (prev === null || prev <= 1) return null;
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [restSecondsLeft]);

  // Swap & add exercise pickers
  const [swapOpenId, setSwapOpenId] = useState<string | null>(null);
  const [addExSessionId, setAddExSessionId] = useState<string | null>(null);
  const [exSearch, setExSearch] = useState("");
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | "ALL">("ALL");
  const [hideInjuryFlagged, setHideInjuryFlagged] = useState(false);

  // Session completion inputs keyed by sessionId
  const [completeRpe, setCompleteRpe] = useState<Record<string, string>>({});
  const [completeDur, setCompleteDur] = useState<Record<string, string>>({});
  const [completeNotes, setCompleteNotes] = useState<Record<string, string>>({});

  // Custom template form
  const [tplName, setTplName] = useState("");
  const [tplFocus, setTplFocus] = useState("");
  const [tplPickedIds, setTplPickedIds] = useState<string[]>([]);

  // Custom exercise form
  const [cxName, setCxName] = useState("");
  const [cxMuscle, setCxMuscle] = useState<MuscleGroup>("CHEST");
  const [cxPattern, setCxPattern] = useState<MovementPattern>("PUSH_HORIZONTAL");
  const [cxEquip, setCxEquip] = useState<EquipmentType[]>(["COMMERCIAL_GYM"]);
  const [cxBodyweight, setCxBodyweight] = useState(false);
  const [cxCompound, setCxCompound] = useState(false);
  const [cxRepMin, setCxRepMin] = useState("8");
  const [cxRepMax, setCxRepMax] = useState("12");
  const [cxInc, setCxInc] = useState("2.5");
  const [cxInstructions, setCxInstructions] = useState("");

  const filteredExercises = useMemo(() => {
    const q = exSearch.trim().toLowerCase();
    return data.exercises.filter((ex) => {
      if (muscleFilter !== "ALL" && ex.primaryMuscle !== muscleFilter) return false;
      if (hideInjuryFlagged && ex.injuryCheck.matchingFlags.length > 0) return false;
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        MUSCLE_LABELS[ex.primaryMuscle].toLowerCase().includes(q) ||
        PATTERN_LABELS[ex.pattern].toLowerCase().includes(q)
      );
    });
  }, [data.exercises, exSearch, hideInjuryFlagged, muscleFilter]);

  function navigateDate(nextIso: string) {
    router.push(`/workouts?date=${encodeURIComponent(nextIso)}`);
  }

  function handleStarterSplit(preset: WorkoutSplitPreset) {
    setBanner(null);
    startMutation(async () => {
      const res = await createStarterSplitAction({ preset });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("workouts");
      const swapNote =
        res.swappedCount > 0
          ? ` (${res.swappedCount} exercise(s) auto-swapped for your equipment/injuries)`
          : "";
      setBanner({
        kind: "ok",
        text: `Created ${res.createdCount} workout template(s)${swapNote}.`,
      });
    });
  }

  function handleStartSession(opts: { templateId?: string; title?: string }) {
    setBanner(null);
    startMutation(async () => {
      const res = await startWorkoutSessionAction({
        date: data.dateIso,
        templateId: opts.templateId,
        title: opts.title,
      });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("workouts");
      setTab("session");
      setBanner({ kind: "ok", text: "Workout started. Log your sets below." });
    });
  }

  function handleAddSet(workoutExerciseId: string) {
    setBanner(null);
    startMutation(async () => {
      const res = await addSetToExerciseAction({ workoutExerciseId });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("workouts");
    });
  }

  function handleDeleteSet(id: string) {
    setBanner(null);
    startMutation(async () => {
      const res = await deleteWorkoutSetAction({ id });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("workouts");
    });
  }

  function handleSwapExercise(workoutExerciseId: string, newExerciseId: string) {
    setBanner(null);
    startMutation(async () => {
      const res = await swapSessionExerciseAction({
        workoutExerciseId,
        newExerciseId,
      });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setSwapOpenId(null);
      notifySync("workouts");
      setBanner({ kind: "ok", text: "Exercise swapped cleanly." });
    });
  }

  function handleAddExerciseToSession(sessionId: string, exerciseId: string) {
    setBanner(null);
    startMutation(async () => {
      const res = await addExerciseToSessionAction({ sessionId, exerciseId });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setAddExSessionId(null);
      notifySync("workouts");
    });
  }

  function handleRemoveExercise(workoutExerciseId: string) {
    setBanner(null);
    startMutation(async () => {
      const res = await removeSessionExerciseAction({ workoutExerciseId });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("workouts");
    });
  }

  function handleCompleteSession(sessionId: string) {
    setBanner(null);
    const durRaw = (completeDur[sessionId] ?? "").trim();
    const rpeRaw = (completeRpe[sessionId] ?? "").trim();
    const durationMinutes = durRaw ? Number(durRaw) : null;
    const sessionRpe = rpeRaw ? Number(rpeRaw) : null;

    startMutation(async () => {
      const res = await completeWorkoutSessionAction({
        sessionId,
        durationMinutes:
          durationMinutes !== null && Number.isFinite(durationMinutes)
            ? Math.round(durationMinutes)
            : null,
        sessionRpe:
          sessionRpe !== null && Number.isFinite(sessionRpe)
            ? Math.round(sessionRpe)
            : null,
        notes: completeNotes[sessionId] ?? "",
      });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("workouts");
      setBanner({
        kind: "ok",
        text: "Workout completed and saved to your progression history.",
      });
    });
  }

  function handleDeleteSession(sessionId: string) {
    setBanner(null);
    startMutation(async () => {
      const res = await deleteWorkoutSessionAction({ sessionId });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("workouts");
    });
  }

  function handleCreateTemplate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBanner(null);
    const pickedExercises = tplPickedIds
      .map((id) => data.exercises.find((ex) => ex.id === id))
      .filter((ex): ex is NonNullable<typeof ex> => Boolean(ex))
      .map((ex) => ({
        exerciseId: ex.id,
        targetSets: ex.defaultSets,
        targetRepMin: ex.defaultRepMin,
        targetRepMax: ex.defaultRepMax,
        targetRir: 2,
        restSeconds: ex.defaultRestSeconds,
      }));

    startMutation(async () => {
      const res = await createCustomTemplateAction({
        name: tplName,
        focus: tplFocus,
        exercises: pickedExercises,
      });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setTplName("");
      setTplFocus("");
      setTplPickedIds([]);
      notifySync("workouts");
      setBanner({ kind: "ok", text: "Custom template saved." });
    });
  }

  function handleDeleteTemplate(templateId: string) {
    setBanner(null);
    startMutation(async () => {
      const res = await deleteTemplateAction({ templateId });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      notifySync("workouts");
    });
  }

  function handleCreateCustomExercise(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBanner(null);
    startMutation(async () => {
      const res = await createCustomExerciseAction({
        name: cxName,
        primaryMuscle: cxMuscle,
        pattern: cxPattern,
        equipment: cxEquip,
        isBodyweight: cxBodyweight,
        isCompound: cxCompound,
        injuryFlags: [],
        defaultRepMin: Number(cxRepMin || "8"),
        defaultRepMax: Number(cxRepMax || "12"),
        incrementKg: Number(cxInc || "2.5"),
        instructions: cxInstructions,
      });
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setCxName("");
      setCxInstructions("");
      notifySync("workouts");
      setBanner({ kind: "ok", text: "Custom exercise added to your library." });
    });
  }

  const maxWeeklySets = Math.max(
    12,
    ...data.weeklyVolume.map((v) => v.sets),
  );

  function renderExerciseProgression(we: WorkoutExerciseView) {
    const p = we.progression;
    const badgeClass =
      PROGRESSION_BADGE[p.action] ?? PROGRESSION_BADGE["START_BASELINE"];
    const label = PROGRESSION_LABEL[p.action] ?? "Target";
    return (
      <div className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-xs ${badgeClass}`}>
        <Sparkles className="h-3.5 w-3.5 shrink-0" />
        <span className="font-semibold">{label}:</span>
        {p.recommendedWeightKg !== null && p.recommendedWeightKg > 0 ? (
          <span className="font-mono font-bold">
            {formatWeight(p.recommendedWeightKg, unitSystem)} &times; {p.recommendedRepMin}&ndash;{p.recommendedRepMax}
          </span>
        ) : (
          <span className="font-mono font-bold">
            {p.recommendedRepMin}&ndash;{p.recommendedRepMax} reps
          </span>
        )}
        <span className="text-[11px] opacity-90">&mdash; {p.rationale}</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Bar: Date Navigation, Readiness & Rest Timer */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigateDate(shiftIsoDate(data.dateIso, -1))}
            aria-label="Previous day"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background hover:bg-muted"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 font-mono text-xs font-semibold">
            <Calendar className="h-3.5 w-3.5 text-viora-emerald" />
            <span>
              {data.dateIso === data.todayIso ? `Today (${data.dateIso})` : data.dateIso}
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigateDate(shiftIsoDate(data.dateIso, 1))}
            aria-label="Next day"
            disabled={data.dateIso >= data.todayIso}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background hover:bg-muted disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          {data.dateIso !== data.todayIso ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigateDate(data.todayIso)}
            >
              Today
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.readiness ? (
            <span
              title={data.readiness.summary}
              className={`rounded-full border px-3 py-1 font-mono text-[11px] font-semibold ${
                READINESS_BADGE[data.readiness.tier] ?? READINESS_BADGE["MODERATE"]
              }`}
            >
              Readiness: {data.readiness.score}/100 ({data.readiness.tier})
            </span>
          ) : (
            <span className="rounded-full border border-border bg-muted/40 px-3 py-1 font-mono text-[11px] text-muted-foreground">
              Log check-in on /logs for readiness targets
            </span>
          )}

          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1">
            <Clock className="h-3.5 w-3.5 text-viora-cyan" />
            {restSecondsLeft !== null ? (
              <>
                <span className="font-mono text-xs font-bold text-viora-cyan">
                  {Math.floor(restSecondsLeft / 60)}:{String(restSecondsLeft % 60).padStart(2, "0")}
                </span>
                <button
                  type="button"
                  onClick={() => setRestSecondsLeft(null)}
                  className="text-[10px] text-muted-foreground hover:text-foreground"
                >
                  Stop
                </button>
              </>
            ) : (
              <div className="flex items-center gap-1">
                <select
                  aria-label="Rest timer duration"
                  value={defaultRestSec}
                  onChange={(e) => setDefaultRestSec(Number(e.target.value))}
                  className="bg-transparent font-mono text-[11px] outline-none"
                >
                  {REST_TIMER_OPTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}s
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setRestSecondsLeft(defaultRestSec)}
                  className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] hover:bg-muted"
                >
                  Rest
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4 KPI Summary Cards */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Dumbbell className="h-3.5 w-3.5 text-viora-emerald" />
            <span>Workouts (7d)</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-foreground">
            {data.stats.workoutsThisWeek}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {data.profile.trainingDaysPerWeek
              ? `Goal: ${data.profile.trainingDaysPerWeek}/wk`
              : "Completed sessions"}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ListChecks className="h-3.5 w-3.5 text-viora-cyan" />
            <span>Hard Sets (7d)</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-foreground">
            {data.stats.hardSetsThisWeek}
          </p>
          <p className="text-[11px] text-muted-foreground">Working sets completed</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Flame className="h-3.5 w-3.5 text-viora-amber" />
            <span>Volume (7d)</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-foreground">
            {formatWeight(data.stats.volumeKgThisWeek, unitSystem)}
          </p>
          <p className="text-[11px] text-muted-foreground">Weight &times; reps total</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Trophy className="h-3.5 w-3.5 text-viora-amber" />
            <span>PRs (30d)</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-foreground">
            {data.stats.prsLast30Days}
          </p>
          <p className="text-[11px] text-muted-foreground">
            Equipment: {data.profile.equipment ? EQUIPMENT_LABELS[data.profile.equipment] : "Any"}
          </p>
        </div>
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

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "session", label: "Active Session", Icon: Play },
            { id: "templates", label: `Templates (${data.templates.length})`, Icon: ListChecks },
            { id: "exercises", label: `Exercises (${data.exercises.length})`, Icon: Dumbbell },
            { id: "history", label: "Volume & History", Icon: History },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium transition-colors ${
              tab === id
                ? "border-viora-emerald/40 bg-viora-emerald/15 text-viora-emerald"
                : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Active / Selected Date Sessions */}
      {tab === "session" ? (
        <div className="space-y-4">
          {/* Quick launch strip */}
          <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold tracking-tight">Start a Workout</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isMutating}
                onClick={() => handleStartSession({ title: "Custom Workout" })}
                className="gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Empty Session
              </Button>
            </div>

            {data.templates.length === 0 ? (
              <div className="space-y-3 rounded-xl border border-viora-emerald/30 bg-viora-emerald/5 p-4">
                <p className="text-xs font-medium text-foreground">
                  No templates yet &mdash; pick a 1-click starter split (automatically adjusted for your equipment &amp; injury notes):
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {STARTER_SPLIT_BLUEPRINTS.map((bp) => (
                    <button
                      key={bp.preset}
                      type="button"
                      disabled={isMutating}
                      onClick={() => handleStarterSplit(bp.preset)}
                      className="rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-viora-emerald/40 hover:bg-viora-emerald/10 disabled:opacity-50"
                    >
                      <p className="text-xs font-semibold text-foreground">{bp.label}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">{bp.description}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {data.templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    disabled={isMutating}
                    onClick={() => handleStartSession({ templateId: tpl.id })}
                    className="inline-flex items-center gap-2 rounded-xl border border-border bg-background/60 px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:border-viora-emerald/40 hover:bg-viora-emerald/10 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5 text-viora-emerald" />
                    <span>{tpl.name}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {tpl.exercises.length} ex
                    </span>
                    {tpl.conflictCount > 0 ? (
                      <AlertTriangle className="h-3 w-3 text-viora-coral" />
                    ) : null}
                  </button>
                ))}
              </div>
            )}
          </section>

          {data.dateSessions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/60 p-8 text-center text-xs text-muted-foreground">
              No workout logged on {data.dateIso}. Pick a template above or start an empty session.
            </div>
          ) : (
            data.dateSessions.map((ws) => (
              <section key={ws.id} className="space-y-4 rounded-2xl border border-border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold tracking-tight">{ws.title}</h3>
                      {ws.completedAtIso ? (
                        <span className="rounded-full border border-viora-emerald/40 bg-viora-emerald/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-viora-emerald">
                          Completed{ws.durationMinutes ? ` \u00B7 ${ws.durationMinutes} min` : ""}
                        </span>
                      ) : (
                        <span className="rounded-full border border-viora-cyan/40 bg-viora-cyan/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-viora-cyan">
                          In progress
                        </span>
                      )}
                      {ws.prCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-viora-amber/40 bg-viora-amber/15 px-2 py-0.5 font-mono text-[10px] font-bold text-viora-amber">
                          <Trophy className="h-3 w-3" />
                          {ws.prCount} PR
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                      {ws.hardSets} hard sets &middot; {formatWeight(ws.totalVolumeKg, unitSystem)} volume
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setAddExSessionId((prev) => (prev === ws.id ? null : ws.id))
                      }
                      className="gap-1.5"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Exercise
                    </Button>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => handleDeleteSession(ws.id)}
                      aria-label={`Delete session ${ws.title}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-viora-coral disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {addExSessionId === ws.id ? (
                  <div className="space-y-2 rounded-xl border border-viora-cyan/30 bg-viora-cyan/5 p-3">
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={exSearch}
                        onChange={(e) => setExSearch(e.target.value)}
                        placeholder="Search exercises to add..."
                        className="h-9 flex-1 rounded-lg border border-input bg-background px-3 text-xs outline-none focus:border-ring"
                      />
                      <select
                        value={muscleFilter}
                        onChange={(e) => setMuscleFilter(e.target.value as MuscleGroup | "ALL")}
                        className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs outline-none"
                      >
                        <option value="ALL">All muscles</option>
                        {MUSCLE_GROUPS.map((m) => (
                          <option key={m} value={m}>
                            {MUSCLE_LABELS[m]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid max-h-52 gap-1.5 overflow-y-auto sm:grid-cols-2">
                      {filteredExercises.slice(0, 20).map((ex) => (
                        <button
                          key={ex.id}
                          type="button"
                          disabled={isMutating}
                          onClick={() => handleAddExerciseToSession(ws.id, ex.id)}
                          className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2 text-left text-xs hover:border-viora-emerald/40"
                        >
                          <span className="truncate font-medium">{ex.name}</span>
                          <span className="ml-2 shrink-0 font-mono text-[10px] text-muted-foreground">
                            {MUSCLE_LABELS[ex.primaryMuscle]}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Exercises inside session */}
                <div className="space-y-4">
                  {ws.exercises.map((we) => (
                    <article
                      key={we.id}
                      className="space-y-3 rounded-xl border border-border/80 bg-background/30 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-semibold text-foreground">{we.name}</h4>
                            {we.primaryMuscle ? (
                              <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
                                {MUSCLE_LABELS[we.primaryMuscle]}
                              </span>
                            ) : null}
                            {we.best1RmKg > 0 ? (
                              <span className="font-mono text-[10px] text-muted-foreground">
                                Best e1RM: {formatWeight(we.best1RmKg, unitSystem)}
                              </span>
                            ) : null}
                            {we.injuryCheck.warning ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-viora-coral/40 bg-viora-coral/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-viora-coral">
                                <AlertTriangle className="h-3 w-3" />
                                {we.injuryCheck.warning}
                              </span>
                            ) : null}
                          </div>
                          <p className="font-mono text-[10px] text-muted-foreground">
                            Target: {we.targetRepMin}&ndash;{we.targetRepMax} reps @ RIR {we.targetRir}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setSwapOpenId((prev) => (prev === we.id ? null : we.id))
                            }
                            className="h-7 gap-1 px-2 text-xs"
                          >
                            <ArrowLeftRight className="h-3 w-3" />
                            Swap
                          </Button>
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() => handleRemoveExercise(we.id)}
                            aria-label={`Remove ${we.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-viora-coral"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      {renderExerciseProgression(we)}

                      {swapOpenId === we.id ? (
                        <div className="space-y-2 rounded-lg border border-border bg-card p-3">
                          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                            Suggested Swaps
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {we.substitutions.length > 0 ? (
                              we.substitutions.map((sub) => (
                                <button
                                  key={sub.id}
                                  type="button"
                                  disabled={isMutating}
                                  onClick={() => handleSwapExercise(we.id, sub.id)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs hover:border-viora-emerald/40"
                                >
                                  <span>{sub.name}</span>
                                  {sub.injuryCheck.matchingFlags.length > 0 ? (
                                    <AlertTriangle className="h-3 w-3 text-viora-coral" />
                                  ) : null}
                                </button>
                              ))
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                Pick any same-muscle alternative below:
                              </span>
                            )}
                          </div>
                          {we.primaryMuscle ? (
                            <div className="flex flex-wrap gap-1 border-t border-border pt-2">
                              {data.exercises
                                .filter(
                                  (ex) =>
                                    ex.primaryMuscle === we.primaryMuscle &&
                                    ex.id !== we.exerciseId,
                                )
                                .slice(0, 6)
                                .map((ex) => (
                                  <button
                                    key={ex.id}
                                    type="button"
                                    disabled={isMutating}
                                    onClick={() => handleSwapExercise(we.id, ex.id)}
                                    className="rounded border border-border/80 px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                                  >
                                    {ex.name}
                                  </button>
                                ))}
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="space-y-1.5">
                        {we.sets.map((st) => (
                          <SetRow
                            key={st.id}
                            setItem={st}
                            unitSystem={unitSystem}
                            isBodyweight={we.isBodyweight}
                            onDelete={handleDeleteSet}
                            onCompletedRest={() => setRestSecondsLeft(we.defaultRestSeconds)}
                            deleting={isMutating}
                          />
                        ))}
                      </div>

                      <div className="flex justify-start">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isMutating}
                          onClick={() => handleAddSet(we.id)}
                          className="h-7 gap-1 px-2.5 text-xs"
                        >
                          <Plus className="h-3 w-3" />
                          Add Set
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>

                {!ws.completedAtIso ? (
                  <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min="1"
                        max="300"
                        placeholder="Duration (min)"
                        value={completeDur[ws.id] ?? ""}
                        onChange={(e) =>
                          setCompleteDur((prev) => ({ ...prev, [ws.id]: e.target.value }))
                        }
                        className="h-9 w-32 rounded-lg border border-input bg-background px-2.5 font-mono text-xs outline-none"
                      />
                      <input
                        type="number"
                        min="1"
                        max="10"
                        placeholder="RPE (1-10)"
                        value={completeRpe[ws.id] ?? ""}
                        onChange={(e) =>
                          setCompleteRpe((prev) => ({ ...prev, [ws.id]: e.target.value }))
                        }
                        className="h-9 w-24 rounded-lg border border-input bg-background px-2.5 font-mono text-xs outline-none"
                      />
                      <input
                        type="text"
                        maxLength={400}
                        placeholder="Session notes (optional)"
                        value={completeNotes[ws.id] ?? ""}
                        onChange={(e) =>
                          setCompleteNotes((prev) => ({ ...prev, [ws.id]: e.target.value }))
                        }
                        className="h-9 w-56 rounded-lg border border-input bg-background px-2.5 text-xs outline-none"
                      />
                    </div>
                    <Button
                      type="button"
                      disabled={isMutating}
                      onClick={() => handleCompleteSession(ws.id)}
                      className="gap-1.5"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Finish Workout
                    </Button>
                  </div>
                ) : ws.notes ? (
                  <p className="border-t border-border pt-3 text-xs text-muted-foreground">
                    Notes: {ws.notes}
                  </p>
                ) : null}
              </section>
            ))
          )}
        </div>
      ) : null}

      {/* TAB 2: Templates */}
      {tab === "templates" ? (
        <div className="space-y-5">
          {data.templates.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.templates.map((tpl) => (
                <article key={tpl.id} className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold">{tpl.name}</h3>
                        {tpl.focus ? (
                          <p className="text-xs text-muted-foreground">{tpl.focus}</p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => handleDeleteTemplate(tpl.id)}
                        aria-label={`Delete template ${tpl.name}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-viora-coral"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <ul className="space-y-1 text-[11px] text-muted-foreground">
                      {tpl.exercises.map((te) => (
                        <li key={te.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">{te.name}</span>
                          <span className="shrink-0 font-mono text-[10px]">
                            {te.targetSets}&times;{te.targetRepMin}-{te.targetRepMax}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isMutating}
                    onClick={() => handleStartSession({ templateId: tpl.id })}
                    className="w-full gap-1.5"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start on {data.dateIso}
                  </Button>
                </article>
              ))}
            </div>
          ) : null}

          <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <h2 className="text-sm font-semibold">Add Starter Split</h2>
            <div className="grid gap-2 sm:grid-cols-3">
              {STARTER_SPLIT_BLUEPRINTS.map((bp) => (
                <button
                  key={bp.preset}
                  type="button"
                  disabled={isMutating}
                  onClick={() => handleStarterSplit(bp.preset)}
                  className="rounded-xl border border-border bg-background/50 p-3 text-left hover:border-viora-emerald/40 hover:bg-viora-emerald/10"
                >
                  <p className="text-xs font-semibold">{bp.label}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{bp.description}</p>
                </button>
              ))}
            </div>
          </section>

          <form onSubmit={handleCreateTemplate} className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <h2 className="text-sm font-semibold">Create Custom Template</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="Template name (e.g. Upper Power)"
                className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none"
              />
              <input
                type="text"
                value={tplFocus}
                onChange={(e) => setTplFocus(e.target.value)}
                placeholder="Focus (optional, e.g. Chest & Back)"
                className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none"
              />
            </div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Pick exercises ({tplPickedIds.length} selected)
            </p>
            <div className="grid max-h-60 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {data.exercises.map((ex) => {
                const selected = tplPickedIds.includes(ex.id);
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() =>
                      setTplPickedIds((prev) =>
                        selected ? prev.filter((id) => id !== ex.id) : [...prev, ex.id],
                      )
                    }
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs ${
                      selected
                        ? "border-viora-emerald/50 bg-viora-emerald/15 text-viora-emerald"
                        : "border-border bg-background/40 text-foreground hover:bg-muted"
                    }`}
                  >
                    <span className="truncate">{ex.name}</span>
                    <span className="ml-1.5 shrink-0 font-mono text-[9px] opacity-75">
                      {MUSCLE_LABELS[ex.primaryMuscle]}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={isMutating || tplPickedIds.length === 0} size="sm">
                Save Template
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {/* TAB 3: Exercise Library */}
      {tab === "exercises" ? (
        <div className="space-y-5">
          <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={exSearch}
                  onChange={(e) => setExSearch(e.target.value)}
                  placeholder="Search 52+ exercises by name, muscle, or pattern..."
                  className="h-10 w-full rounded-lg border border-input bg-background pr-3 pl-9 text-sm outline-none"
                />
              </div>
              <select
                value={muscleFilter}
                onChange={(e) => setMuscleFilter(e.target.value as MuscleGroup | "ALL")}
                className="h-10 rounded-lg border border-input bg-background px-3 text-xs outline-none"
              >
                <option value="ALL">All Muscles</option>
                {MUSCLE_GROUPS.map((m) => (
                  <option key={m} value={m}>
                    {MUSCLE_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={hideInjuryFlagged}
                onChange={(e) => setHideInjuryFlagged(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              Hide exercises flagged for my injury notes ({data.profile.injuries.length} saved)
            </label>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {filteredExercises.map((ex) => (
                <article
                  key={ex.id}
                  className="space-y-1.5 rounded-xl border border-border/80 bg-background/40 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-foreground">{ex.name}</h3>
                    <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
                      {MUSCLE_LABELS[ex.primaryMuscle]}
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {PATTERN_LABELS[ex.pattern]} &middot; {ex.defaultSets}&times;{ex.defaultRepMin}-{ex.defaultRepMax} &middot; +{ex.incrementKg} kg step
                    {ex.isBodyweight ? " \u00B7 Bodyweight" : ""}
                  </p>
                  {ex.injuryCheck.warning ? (
                    <p className="flex items-center gap-1 text-[10px] font-medium text-viora-coral">
                      <AlertTriangle className="h-3 w-3" />
                      {ex.injuryCheck.warning}
                    </p>
                  ) : null}
                  {ex.instructions ? (
                    <p className="text-[11px] text-muted-foreground">{ex.instructions}</p>
                  ) : null}
                </article>
              ))}
            </div>
          </section>

          <form onSubmit={handleCreateCustomExercise} className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <h2 className="text-sm font-semibold">Add Custom Exercise</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                required
                value={cxName}
                onChange={(e) => setCxName(e.target.value)}
                placeholder="Exercise name *"
                className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none"
              />
              <select
                value={cxMuscle}
                onChange={(e) => setCxMuscle(e.target.value as MuscleGroup)}
                className="h-10 rounded-lg border border-input bg-background px-3 text-xs outline-none"
              >
                {MUSCLE_GROUPS.map((m) => (
                  <option key={m} value={m}>
                    {MUSCLE_LABELS[m]}
                  </option>
                ))}
              </select>
              <select
                value={cxPattern}
                onChange={(e) => setCxPattern(e.target.value as MovementPattern)}
                className="h-10 rounded-lg border border-input bg-background px-3 text-xs outline-none"
              >
                {MOVEMENT_PATTERNS.map((pt) => (
                  <option key={pt} value={pt}>
                    {PATTERN_LABELS[pt]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="number"
                min="1"
                max="60"
                value={cxRepMin}
                onChange={(e) => setCxRepMin(e.target.value)}
                placeholder="Min reps"
                className="h-9 w-24 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
              />
              <input
                type="number"
                min="1"
                max="100"
                value={cxRepMax}
                onChange={(e) => setCxRepMax(e.target.value)}
                placeholder="Max reps"
                className="h-9 w-24 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
              />
              <input
                type="number"
                min="0.5"
                max="20"
                step="0.5"
                value={cxInc}
                onChange={(e) => setCxInc(e.target.value)}
                placeholder="Step kg"
                className="h-9 w-24 rounded-lg border border-input bg-background px-2.5 font-mono text-xs"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={cxBodyweight}
                  onChange={(e) => setCxBodyweight(e.target.checked)}
                />
                Bodyweight
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={cxCompound}
                  onChange={(e) => setCxCompound(e.target.checked)}
                />
                Compound
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EQUIPMENT_TYPES.map((eq) => {
                const active = cxEquip.includes(eq);
                return (
                  <button
                    key={eq}
                    type="button"
                    onClick={() =>
                      setCxEquip((prev) =>
                        active
                          ? prev.length > 1
                            ? prev.filter((x) => x !== eq)
                            : prev
                          : [...prev, eq],
                      )
                    }
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] ${
                      active
                        ? "border-viora-cyan/50 bg-viora-cyan/15 text-viora-cyan"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    {EQUIPMENT_LABELS[eq]}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              maxLength={400}
              value={cxInstructions}
              onChange={(e) => setCxInstructions(e.target.value)}
              placeholder="Form cue / notes (optional)"
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-xs outline-none"
            />
            <div className="flex justify-end">
              <Button type="submit" disabled={isMutating} size="sm">
                Save Custom Exercise
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {/* TAB 4: Weekly Volume & History */}
      {tab === "history" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <div>
              <h2 className="text-sm font-semibold">7-Day Muscle Volume</h2>
              <p className="text-xs text-muted-foreground">
                Counts 1.0 hard set per primary muscle &amp; 0.5 per secondary muscle.
              </p>
            </div>
            {data.weeklyVolume.length === 0 ? (
              <p className="py-4 text-xs text-muted-foreground">
                Complete a workout this week to populate your muscle volume chart.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.weeklyVolume.map((item) => {
                  const pct = Math.min(100, Math.round((item.sets / maxWeeklySets) * 100));
                  return (
                    <div key={item.muscle} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span>{item.label}</span>
                        <span className="font-mono font-semibold text-viora-emerald">
                          {item.sets} sets
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-viora-emerald"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <h2 className="text-sm font-semibold">Recent Completed Workouts</h2>
            {data.history.length === 0 ? (
              <p className="py-4 text-xs text-muted-foreground">
                Finished sessions will show up here with volume and PR badges.
              </p>
            ) : (
              <div className="space-y-2">
                {data.history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      navigateDate(item.dateIso);
                      setTab("session");
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-border/80 bg-background/40 px-3.5 py-2.5 text-left hover:border-viora-emerald/40"
                  >
                    <div>
                      <p className="text-xs font-semibold text-foreground">{item.title}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {formatShortDateLabel(item.dateIso)} &middot; {item.exerciseCount} ex &middot; {item.hardSets} sets
                        {item.durationMinutes ? ` \u00B7 ${item.durationMinutes} min` : ""}
                      </p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="text-xs font-semibold">
                        {formatWeight(item.totalVolumeKg, unitSystem)}
                      </p>
                      {item.prCount > 0 ? (
                        <p className="text-[10px] font-bold text-viora-amber">
                          {item.prCount} PR
                        </p>
                      ) : null}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
