"use server";

import { auth } from "@/auth";
import {
  FEEDBACK_CATEGORY_META,
  escapeHtml,
  feedbackSchema,
  isValidEmailAddress,
  stripControlChars,
} from "@/lib/feedback";

export type SendFeedbackResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

const RATE_WINDOW_MS = 10 * 60_000;
const RATE_MAX_SUBMISSIONS = 5;

// Per-instance sliding window limiter; swap for Redis/DB table when scaling horizontally.
const submissionTimestampsByUser = new Map<string, number[]>();

function isRateLimited(userId: string, nowMs: number): boolean {
  const cutoff = nowMs - RATE_WINDOW_MS;
  const recent = (submissionTimestampsByUser.get(userId) ?? []).filter(
    (ts) => ts > cutoff,
  );
  if (recent.length >= RATE_MAX_SUBMISSIONS) {
    submissionTimestampsByUser.set(userId, recent);
    return true;
  }
  recent.push(nowMs);
  submissionTimestampsByUser.set(userId, recent);
  return false;
}

export async function sendFeedbackAction(
  rawInput: unknown,
): Promise<SendFeedbackResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { ok: false, error: "Please sign in to send feedback." };
  }

  const parsed = feedbackSchema.safeParse(rawInput);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key !== undefined && !fieldErrors[String(key)]) {
        fieldErrors[String(key)] = issue.message;
      }
    }
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check your feedback and try again.",
      fieldErrors,
    };
  }

  const data = parsed.data;

  // Quietly block automated honeypot submissions
  if (data.website.trim().length > 0) {
    return { ok: true };
  }

  if (isRateLimited(userId, Date.now())) {
    return {
      ok: false,
      error: "You have sent several notes recently. Please wait a few minutes and try again.",
    };
  }

  const apiKey = process.env["RESEND_API_KEY"]?.trim();
  const toEmail = process.env["FEEDBACK_TO_EMAIL"]?.trim();
  const fromEmail =
    process.env["FEEDBACK_FROM_EMAIL"]?.trim() ||
    "VIORA Feedback <onboarding@resend.dev>";

  if (!apiKey || !toEmail || !isValidEmailAddress(toEmail)) {
    console.error(
      "[feedback] Missing or invalid server-side email configuration (RESEND_API_KEY / FEEDBACK_TO_EMAIL).",
    );
    return {
      ok: false,
      error:
        "Feedback delivery is temporarily unavailable. Your draft is saved locally \u2014 please try again later.",
    };
  }

  const categoryLabel = FEEDBACK_CATEGORY_META[data.category].label;
  const cleanSubject = stripControlChars(data.subject).slice(0, 100);
  const emailSubject = stripControlChars(
    cleanSubject
      ? `[VIORA ${categoryLabel}] ${cleanSubject}`
      : `[VIORA ${categoryLabel}] New user feedback`,
  ).slice(0, 140);

  const userEmail = session?.user?.email?.trim() ?? "";
  const userName = stripControlChars(session?.user?.name ?? "Unknown user").slice(0, 80);
  const canReplyToUser = data.allowReply && isValidEmailAddress(userEmail);
  const pageLabel = data.pageContext || "General";
  const sentAtIso = new Date().toISOString();

  const textBody = [
    `Category: ${categoryLabel}`,
    `Page: ${pageLabel}`,
    `From: ${userName} (userId: ${userId})`,
    canReplyToUser ? `Reply email: ${userEmail}` : "Reply email: omitted by user",
    `Sent at (UTC): ${sentAtIso}`,
    "",
    "Message:",
    data.message,
  ].join("\n");

  const htmlMessage = escapeHtml(data.message).replace(/\r?\n/g, "<br />");
  const htmlBody = [
    `<div style="font-family:Inter,system-ui,-apple-system,sans-serif;line-height:1.5;color:#0f172a;max-width:600px;">`,
    `<h2 style="margin:0 0 12px;font-size:18px;">New VIORA Feedback &mdash; ${escapeHtml(categoryLabel)}</h2>`,
    `<table style="border-collapse:collapse;margin-bottom:16px;font-size:13px;color:#334155;">`,
    `<tr><td style="padding:2px 12px 2px 0;font-weight:600;">Page</td><td>${escapeHtml(pageLabel)}</td></tr>`,
    `<tr><td style="padding:2px 12px 2px 0;font-weight:600;">User</td><td>${escapeHtml(userName)} (${escapeHtml(userId)})</td></tr>`,
    `<tr><td style="padding:2px 12px 2px 0;font-weight:600;">Reply</td><td>${canReplyToUser ? escapeHtml(userEmail) : "Omitted by user"}</td></tr>`,
    `<tr><td style="padding:2px 12px 2px 0;font-weight:600;">Time</td><td>${escapeHtml(sentAtIso)}</td></tr>`,
    `</table>`,
    `<div style="padding:14px 16px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;font-size:14px;color:#0f172a;">`,
    htmlMessage,
    `</div>`,
    `</div>`,
  ].join("");

  const payload: Record<string, unknown> = {
    from: fromEmail,
    to: [toEmail],
    subject: emailSubject,
    text: textBody,
    html: htmlBody,
  };

  if (canReplyToUser) {
    payload["reply_to"] = userEmail;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "(unreadable body)");
      console.error("[feedback] Resend API error:", response.status, errText);
      return {
        ok: false,
        error:
          "Could not deliver your feedback right now. Your draft is saved locally \u2014 please try again shortly.",
      };
    }

    return { ok: true };
  } catch (err) {
    console.error("[feedback] Network error delivering feedback:", err);
    return {
      ok: false,
      error:
        "Connection error sending feedback. Your draft is saved locally \u2014 please try again.",
    };
  }
}
