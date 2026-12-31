"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Dumbbell,
  Flame,
  Loader2,
  MessageSquareText,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
  UtensilsCrossed,
} from "lucide-react";
import {
  clearCoachHistoryAction,
  sendCoachMessageAction,
} from "@/app/actions/coach";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { formatWeightDisplay } from "@/lib/logging";
import type { CoachMessageView, CoachPageData } from "@/lib/coach";

export function CoachWorkspace({ data }: { data: CoachPageData }) {
  const { notifySync } = useSync();
  const { snapshot } = data;
  const [localPatch, setLocalPatch] = useState<{
    baseRef: CoachMessageView[];
    cleared: boolean;
    added: CoachMessageView[];
  }>({ baseRef: data.messages, cleared: false, added: [] });
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [isPending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement | null>(null);

  const isFreshServerData = data.messages !== localPatch.baseRef;
  const baseMessages =
    !isFreshServerData && localPatch.cleared ? [] : data.messages;
  const pendingAdded = isFreshServerData ? [] : localPatch.added;
  const seenIds = new Set(baseMessages.map((m) => m.id));
  const messages =
    pendingAdded.length === 0
      ? baseMessages
      : [
          ...baseMessages,
          ...pendingAdded.filter((m) => !seenIds.has(m.id)),
        ];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, isPending]);

  function sendText(rawText: string) {
    const clean = rawText.trim();
    if (!clean || isPending || !data.aiEnabled) return;

    setError(null);
    setConfirmClear(false);
    setDraft("");

    startTransition(async () => {
      const res = await sendCoachMessageAction({ message: clean });
      if (!res.ok) {
        setError(res.error);
        setDraft(clean);
        return;
      }
      setLocalPatch((prev) => {
        const sameBase = prev.baseRef === data.messages;
        return {
          baseRef: data.messages,
          cleared: sameBase ? prev.cleared : false,
          added: sameBase
            ? [...prev.added, res.userMessage, res.assistantMessage]
            : [res.userMessage, res.assistantMessage],
        };
      });
      notifySync("coach");
    });
  }

  function handleClear() {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setError(null);
    setConfirmClear(false);
    startTransition(async () => {
      const res = await clearCoachHistoryAction();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setLocalPatch({ baseRef: data.messages, cleared: true, added: [] });
      notifySync("coach");
    });
  }

  return (
    <div className="space-y-6">
      {/* Grounded Data Snapshot Bar */}
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-viora-emerald" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Live Coaching Context ({snapshot.todayIso})
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <Link
              href="/nutrition"
              className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-muted-foreground hover:border-viora-emerald/40 hover:text-foreground"
            >
              <UtensilsCrossed className="h-3 w-3 text-viora-emerald" />
              Nutrition
            </Link>
            <Link
              href="/workouts"
              className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-muted-foreground hover:border-viora-cyan/40 hover:text-foreground"
            >
              <Dumbbell className="h-3 w-3 text-viora-cyan" />
              Workouts
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-border/80 bg-background/40 p-3">
            <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <Flame className="h-3 w-3 text-viora-amber" />
              Calories Today
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-foreground">
              {snapshot.caloriesToday}
              {snapshot.targetCalories !== null ? (
                <span className="font-normal text-muted-foreground">
                  {" / "}
                  {snapshot.targetCalories}
                </span>
              ) : null}
              <span className="ml-1 text-[10px] font-normal text-muted-foreground">kcal</span>
            </p>
            <p className="font-mono text-[10px] text-muted-foreground">
              Protein: {snapshot.proteinTodayG}g
              {snapshot.proteinTargetG !== null ? ` / ${snapshot.proteinTargetG}g` : ""}
            </p>
          </div>

          <div className="rounded-xl border border-border/80 bg-background/40 p-3">
            <p className="text-[11px] text-muted-foreground">Weight Trend</p>
            <p className="mt-1 font-mono text-sm font-bold text-foreground">
              {snapshot.trendWeightKg !== null
                ? formatWeightDisplay(snapshot.trendWeightKg, snapshot.unitSystem)
                : snapshot.latestWeightKg !== null
                  ? formatWeightDisplay(snapshot.latestWeightKg, snapshot.unitSystem)
                  : "Not logged"}
            </p>
            <p className="font-mono text-[10px] text-muted-foreground">
              Goal: {snapshot.goal}
              {snapshot.estimatedTdee !== null ? ` \u00B7 TDEE ${snapshot.estimatedTdee}` : ""}
            </p>
          </div>

          <div className="rounded-xl border border-border/80 bg-background/40 p-3">
            <p className="text-[11px] text-muted-foreground">Readiness</p>
            <p className="mt-1 font-mono text-sm font-bold text-foreground">
              {snapshot.readinessScore !== null && snapshot.readinessTier !== null
                ? `${snapshot.readinessScore}/100 (${snapshot.readinessTier})`
                : "No check-in"}
            </p>
            <p className="font-mono text-[10px] text-muted-foreground">
              Water: {Math.round(snapshot.waterTodayMl)} / {snapshot.waterTargetMl} ml
            </p>
          </div>

          <div className="rounded-xl border border-border/80 bg-background/40 p-3">
            <p className="text-[11px] text-muted-foreground">Training (7d)</p>
            <p className="mt-1 font-mono text-sm font-bold text-foreground">
              {snapshot.workoutsThisWeek} session{snapshot.workoutsThisWeek === 1 ? "" : "s"}
            </p>
            <p className="font-mono text-[10px] text-muted-foreground">
              {snapshot.hardSetsThisWeek} hard sets &middot; {snapshot.prsLast30Days} PR (30d)
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
          <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-muted-foreground">
            Diet: {snapshot.dietPreference}
          </span>
          {snapshot.allergies.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-viora-coral/40 bg-viora-coral/10 px-2.5 py-0.5 text-viora-coral">
              <ShieldAlert className="h-3 w-3" />
              Allergies: {snapshot.allergies.join(", ")}
            </span>
          ) : null}
          {snapshot.injuries.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-viora-amber/40 bg-viora-amber/10 px-2.5 py-0.5 text-viora-amber">
              <ShieldAlert className="h-3 w-3" />
              Injuries: {snapshot.injuries.join(", ")}
            </span>
          ) : null}
          {snapshot.isMinor ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-viora-cyan/40 bg-viora-cyan/10 px-2.5 py-0.5 text-viora-cyan">
              Youth safety: maintenance guidance only
            </span>
          ) : null}
        </div>
      </section>

      {!data.aiEnabled ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-viora-amber/40 bg-viora-amber/10 px-4 py-3 text-xs text-viora-amber">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            AI Coach needs a server-side Gemini API key configured before sending replies.
          </span>
        </div>
      ) : null}

      {/* Quick Prompts */}
      <section className="flex flex-wrap gap-2">
        {data.quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={isPending || !data.aiEnabled}
            onClick={() => sendText(prompt)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-left text-xs text-foreground transition-colors hover:border-viora-emerald/40 hover:bg-viora-emerald/10 disabled:opacity-50"
          >
            <Sparkles className="h-3 w-3 shrink-0 text-viora-emerald" />
            <span>{prompt}</span>
          </button>
        ))}
      </section>

      {/* Conversation Card */}
      <section className="flex flex-col rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <MessageSquareText className="h-4 w-4 text-viora-emerald" />
            <span>Coach Thread ({messages.length})</span>
          </div>
          {messages.length > 0 ? (
            <button
              type="button"
              disabled={isPending}
              onClick={handleClear}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                confirmClear
                  ? "border-viora-coral/50 bg-viora-coral/15 text-viora-coral"
                  : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Trash2 className="h-3 w-3" />
              {confirmClear ? "Click again to clear" : "Clear history"}
            </button>
          ) : null}
        </div>

        <div className="max-h-[480px] min-h-[260px] space-y-4 overflow-y-auto p-5">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-viora-emerald/30 bg-viora-emerald/10">
                <Bot className="h-5 w-5 text-viora-emerald" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                Ask anything about your meals, workouts, or recovery
              </p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Every reply reads your live numbers above and strictly honors your diet, allergies, equipment, and injury notes.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "USER";
              return (
                <div
                  key={msg.id}
                  className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                >
                  {!isUser ? (
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-viora-emerald/30 bg-viora-emerald/10">
                      <Bot className="h-4 w-4 text-viora-emerald" />
                    </div>
                  ) : null}

                  <div
                    className={`max-w-[85%] space-y-2.5 rounded-2xl border px-4 py-3 text-sm ${
                      isUser
                        ? "border-viora-cyan/35 bg-viora-cyan/10 text-foreground"
                        : "border-border bg-background/60 text-foreground"
                    }`}
                  >
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>

                    {!isUser && msg.meta && msg.meta.evidenceBullets.length > 0 ? (
                      <div className="space-y-1 rounded-xl border border-border/80 bg-card/70 px-3 py-2">
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Evidence from your data
                        </p>
                        <ul className="space-y-1 text-xs text-muted-foreground">
                          {msg.meta.evidenceBullets.map((bullet, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <ArrowRight className="mt-0.5 h-3 w-3 shrink-0 text-viora-emerald" />
                              <span>{bullet}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {!isUser && msg.meta?.nextAction ? (
                      <div className="flex items-start gap-2 rounded-xl border border-viora-emerald/35 bg-viora-emerald/10 px-3 py-2 text-xs text-viora-emerald">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          <strong>Next step:</strong> {msg.meta.nextAction}
                        </span>
                      </div>
                    ) : null}

                    {!isUser && msg.meta?.snapshotSummary ? (
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {msg.meta.snapshotSummary}
                        {msg.meta.model ? ` \u00B7 ${msg.meta.model}` : ""}
                      </p>
                    ) : null}
                  </div>

                  {isUser ? (
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-viora-cyan/30 bg-viora-cyan/10">
                      <User className="h-4 w-4 text-viora-cyan" />
                    </div>
                  ) : null}
                </div>
              );
            })
          )}

          {isPending ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-viora-emerald" />
              <span>Reading your latest logs and drafting a grounded reply...</span>
            </div>
          ) : null}
          <div ref={endRef} />
        </div>

        {error ? (
          <div className="mx-5 mb-3 flex items-start gap-2 rounded-xl border border-viora-coral/40 bg-viora-coral/10 px-3 py-2 text-xs text-viora-coral">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendText(draft);
          }}
          className="border-t border-border p-4"
        >
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              maxLength={600}
              value={draft}
              disabled={isPending || !data.aiEnabled}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendText(draft);
                }
              }}
              placeholder="Ask about calories left today, meal ideas, soreness, or progression..."
              className="min-h-[44px] flex-1 resize-none rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm outline-none focus:border-ring disabled:opacity-50"
            />
            <Button
              type="submit"
              disabled={isPending || !data.aiEnabled || draft.trim().length < 2}
              className="h-11 gap-1.5 px-4"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>Send</span>
            </Button>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
            <span>Enter to send &middot; Shift+Enter for new line</span>
            <span className="font-mono">{draft.length}/600</span>
          </div>
        </form>
      </section>
    </div>
  );
}
