import { z } from "zod";

export const FEEDBACK_CATEGORIES = [
  "BUG",
  "FEATURE",
  "DATA",
  "OTHER",
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_CATEGORY_META: Record<
  FeedbackCategory,
  { label: string; description: string }
> = {
  BUG: {
    label: "Bug report",
    description: "Something broke, hung, or looked wrong",
  },
  FEATURE: {
    label: "Feature idea",
    description: "Suggest an improvement or new tool",
  },
  DATA: {
    label: "Math or data",
    description: "Question a target, trend, or BF% estimate",
  },
  OTHER: {
    label: "General",
    description: "Anything else on your mind",
  },
};

export const FEEDBACK_PAGE_OPTIONS = [
  { value: "", label: "General / not page-specific" },
  { value: "/dashboard", label: "Dashboard" },
  { value: "/logs", label: "Daily Logs" },
  { value: "/measurements", label: "Measurements" },
  { value: "/settings", label: "Settings" },
  { value: "/onboarding", label: "Onboarding" },
] as const;

const ALLOWED_PAGES = new Set<string>(
  FEEDBACK_PAGE_OPTIONS.map((item) => item.value),
);

export const feedbackSchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES, {
    error: "Choose a feedback category.",
  }),
  subject: z
    .string()
    .trim()
    .max(100, { error: "Keep the subject to 100 characters or fewer." })
    .optional()
    .default(""),
  message: z
    .string()
    .trim()
    .min(10, { error: "Share at least 10 characters so we can act on it." })
    .max(2000, { error: "Keep your message to 2,000 characters or fewer." }),
  pageContext: z
    .string()
    .trim()
    .refine((val) => ALLOWED_PAGES.has(val), {
      error: "Select a valid page option.",
    })
    .optional()
    .default(""),
  allowReply: z.boolean().optional().default(true),
  // Honeypot anti-bot field (always empty for human users)
  website: z.string().max(200).optional().default(""),
});

export type FeedbackInput = z.infer<typeof feedbackSchema>;

export function stripControlChars(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F]+/g, " ").replace(/\s+/g, " ").trim();
}

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function isValidEmailAddress(raw: string): boolean {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(raw.trim());
}
