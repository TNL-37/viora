"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  RotateCcw,
  Send,
} from "lucide-react";
import { sendFeedbackAction } from "@/app/actions/feedback";
import { SaveStatus } from "@/components/save-status";
import { Button } from "@/components/ui/button";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_META,
  FEEDBACK_PAGE_OPTIONS,
  feedbackSchema,
  type FeedbackCategory,
} from "@/lib/feedback";
import {
  readStoredDraft,
  removeStoredDraft,
  writeStoredDraft,
} from "@/lib/use-auto-save";

interface FeedbackFormProps {
  userId: string;
  hasAccountEmail: boolean;
}

interface FeedbackDraft {
  category: FeedbackCategory;
  subject: string;
  message: string;
  pageContext: string;
  allowReply: boolean;
}

const DEFAULT_DRAFT: FeedbackDraft = {
  category: "BUG",
  subject: "",
  message: "",
  pageContext: "",
  allowReply: true,
};

export function FeedbackForm({ userId, hasAccountEmail }: FeedbackFormProps) {
  const draftKey = `viora:draft:${userId}:feedback`;

  const [category, setCategory] = useState<FeedbackCategory>("BUG");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [pageContext, setPageContext] = useState("");
  const [allowReply, setAllowReply] = useState(hasAccountEmail);
  const [website, setWebsite] = useState("");

  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(false);
  const [isPending, startTransition] = useTransition();

  const hydratedRef = useRef(false);
  const lastDraftSigRef = useRef<string | null>(null);

  const draftSnapshot = useMemo<FeedbackDraft>(
    () => ({ category, subject, message, pageContext, allowReply }),
    [category, subject, message, pageContext, allowReply],
  );
  const draftSig = useMemo(() => JSON.stringify(draftSnapshot), [draftSnapshot]);

  // Strict Mode-safe local draft restore
  useEffect(() => {
    if (hydratedRef.current) return;
    const t = setTimeout(() => {
      hydratedRef.current = true;
      const saved = readStoredDraft<FeedbackDraft>(draftKey);
      if (saved && FEEDBACK_CATEGORIES.includes(saved.category)) {
        setCategory(saved.category);
        setSubject(typeof saved.subject === "string" ? saved.subject : "");
        setMessage(typeof saved.message === "string" ? saved.message : "");
        setPageContext(typeof saved.pageContext === "string" ? saved.pageContext : "");
        setAllowReply(
          hasAccountEmail ? Boolean(saved.allowReply) : false,
        );
        lastDraftSigRef.current = JSON.stringify(saved);
        if (saved.subject || saved.message) {
          setDraftSavedAt(Date.now());
        }
      } else {
        lastDraftSigRef.current = draftSig;
      }
    }, 0);
    return () => clearTimeout(t);
  }, [draftKey, draftSig, hasAccountEmail]);

  // Auto-save unfinished feedback locally so tab refreshes never lose notes
  useEffect(() => {
    if (sent) return;
    const t = setTimeout(() => {
      if (!hydratedRef.current) return;
      if (lastDraftSigRef.current === draftSig) return;
      lastDraftSigRef.current = draftSig;
      if (!subject.trim() && !message.trim() && !pageContext) {
        removeStoredDraft(draftKey);
        setDraftSavedAt(null);
        return;
      }
      writeStoredDraft(draftKey, draftSnapshot);
      setDraftSavedAt(Date.now());
    }, 300);
    return () => clearTimeout(t);
  }, [draftKey, draftSig, draftSnapshot, message, pageContext, sent, subject]);

  function handleReset() {
    removeStoredDraft(draftKey);
    setCategory(DEFAULT_DRAFT.category);
    setSubject("");
    setMessage("");
    setPageContext("");
    setAllowReply(hasAccountEmail);
    setWebsite("");
    setErrorMessage(null);
    setFieldErrors({});
    setDraftSavedAt(null);
    setSent(false);
    lastDraftSigRef.current = JSON.stringify({
      ...DEFAULT_DRAFT,
      allowReply: hasAccountEmail,
    });
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const parsed = feedbackSchema.safeParse({
      category,
      subject,
      message,
      pageContext,
      allowReply: hasAccountEmail ? allowReply : false,
      website,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key !== undefined && !nextErrors[String(key)]) {
          nextErrors[String(key)] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Check your feedback before sending.",
      );
      return;
    }

    startTransition(async () => {
      const res = await sendFeedbackAction(parsed.data);
      if (!res.ok) {
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
        setErrorMessage(res.error);
        return;
      }
      removeStoredDraft(draftKey);
      setDraftSavedAt(null);
      setSent(true);
    });
  }

  if (sent) {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-viora-emerald/40 bg-card p-6 sm:p-8">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 text-viora-emerald">
            <CheckCircle2 className="h-6 w-6 shrink-0" />
            <h2 className="text-lg font-semibold tracking-tight">
              Feedback sent privately
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Thanks for taking the time to help sharpen VIORA. Your note has been
            delivered directly to the team&apos;s inbox.
          </p>
          <Button type="button" variant="outline" onClick={handleReset}>
            <RotateCcw className="mr-1.5 h-4 w-4" />
            Send another note
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl rounded-2xl border border-border bg-card p-6 sm:p-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5 text-viora-emerald" />
          <span>Delivered privately &mdash; no email address is exposed publicly.</span>
        </div>
        <SaveStatus
          status={draftSavedAt !== null ? "saved" : "idle"}
          lastSavedAt={draftSavedAt}
          idleLabel="Draft saves locally"
        />
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {/* Hidden anti-spam honeypot */}
        <div className="sr-only" aria-hidden="true">
          <label htmlFor="feedback-website">Leave this blank</label>
          <input
            id="feedback-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-muted-foreground">
            Category
          </span>
          <div className="grid gap-2 sm:grid-cols-2">
            {FEEDBACK_CATEGORIES.map((cat) => {
              const meta = FEEDBACK_CATEGORY_META[cat];
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategory(cat)}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? "border-viora-emerald/50 bg-viora-emerald/15 text-foreground"
                      : "border-border bg-background/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <p className="text-xs font-semibold">{meta.label}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {meta.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="feedback-subject"
              className="text-xs font-medium text-muted-foreground"
            >
              Subject (optional)
            </label>
            <input
              id="feedback-subject"
              type="text"
              maxLength={100}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Short summary"
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
            />
            {fieldErrors["subject"] ? (
              <p className="text-[11px] text-viora-coral">{fieldErrors["subject"]}</p>
            ) : null}
          </div>

          <div className="space-y-1">
            <label
              htmlFor="feedback-page"
              className="text-xs font-medium text-muted-foreground"
            >
              Related screen
            </label>
            <select
              id="feedback-page"
              value={pageContext}
              onChange={(e) => setPageContext(e.target.value)}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
            >
              {FEEDBACK_PAGE_OPTIONS.map((opt) => (
                <option key={opt.value || "general"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="feedback-message"
              className="font-medium text-muted-foreground"
            >
              Message
            </label>
            <span className="font-mono text-[11px] text-muted-foreground">
              {message.length} / 2000
            </span>
          </div>
          <textarea
            id="feedback-message"
            rows={6}
            required
            maxLength={2000}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              if (fieldErrors["message"]) {
                setFieldErrors((prev) => {
                  const next = { ...prev };
                  delete next["message"];
                  return next;
                });
              }
            }}
            placeholder="Describe what happened, what you expected, or what would make VIORA more useful..."
            className={`w-full resize-y rounded-lg border bg-background px-3 py-2.5 text-sm leading-relaxed outline-none focus:ring-2 focus:ring-ring/30 ${
              fieldErrors["message"]
                ? "border-viora-coral focus:border-viora-coral"
                : "border-input focus:border-ring"
            }`}
          />
          {fieldErrors["message"] ? (
            <p className="text-[11px] text-viora-coral">{fieldErrors["message"]}</p>
          ) : null}
        </div>

        {hasAccountEmail ? (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-background/40 px-3.5 py-2.5 text-xs">
            <input
              type="checkbox"
              checked={allowReply}
              onChange={(e) => setAllowReply(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-emerald-500"
            />
            <span className="text-muted-foreground">
              Allow the team to reply to my signed-in account email (uncheck to
              keep this note reply-free).
            </span>
          </label>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-viora-coral/40 bg-viora-coral/10 px-3 py-2.5 text-xs text-viora-coral"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={handleReset}
            disabled={isPending}
            className="text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            Clear draft
          </button>

          <Button type="submit" disabled={isPending} className="min-w-[160px]">
            {isPending ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Send className="mr-1.5 h-4 w-4" />
                Send feedback
              </>
            )}
          </Button>
        </div>
      </form>
    </section>
  );
}
