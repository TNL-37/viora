import { getGeminiApiKey, getGeminiModel, isGeminiApiConfigured } from "@/lib/ai-config";
import { coachOutputSchema, type CoachSnapshot } from "@/lib/coach";

export function isCoachAiConfigured(): boolean {
  return isGeminiApiConfigured();
}

export interface CoachHistoryTurn {
  role: "USER" | "ASSISTANT";
  content: string;
}

export type CoachReplyResult =
  | {
      ok: true;
      model: string;
      reply: string;
      evidenceBullets: string[];
      nextAction: string | null;
    }
  | {
      ok: false;
      code: "NOT_CONFIGURED" | "UPSTREAM_ERROR" | "BAD_OUTPUT";
      error: string;
    };

const COACH_RESPONSE_SCHEMA = {
  type: "OBJECT",
  required: ["reply", "evidenceBullets"],
  properties: {
    reply: { type: "STRING" },
    evidenceBullets: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    nextAction: { type: "STRING", nullable: true },
  },
};

export async function generateCoachReply(params: {
  question: string;
  snapshot: CoachSnapshot;
  history: CoachHistoryTurn[];
  medicalNotes: string | null;
}): Promise<CoachReplyResult> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      error: "AI Coach is not active on this server yet.",
    };
  }

  const model = getGeminiModel();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const snapshotContext = {
    ...params.snapshot,
    medicalNotes: params.medicalNotes ? params.medicalNotes.slice(0, 240) : null,
  };

  const systemLines = [
    "You are VIORA Coach, a grounded, evidence-based fitness and nutrition coach.",
    "You MUST base every numeric statement strictly on the USER_DATA_SNAPSHOT JSON below. Never invent missing weights, calories, PRs, lab values, or TDEE numbers.",
    "When a metric is null or missing, state clearly that more logging is needed instead of guessing.",
    "Hard safety constraints:",
    "- Strictly respect the user's dietPreference, allergies, and dislikedFoods in every food idea.",
    "- Strictly respect the user's equipment and injuries in every training suggestion.",
    "- If isMinor is true (under 18), do NOT recommend calorie deficits or aggressive cutting; keep focus on balanced nutrition, sleep, and safe habits.",
    "- Do NOT diagnose medical conditions or override doctors; flag medicalNotes cautiously when relevant.",
    "- If todayPlannedMealsSummary is non-empty, reference the user's active weekly meal plan and groceriesRemainingCount when answering meal, swap, or grocery questions.",
    "Output format:",
    "- reply: concise, practical coaching response (2-5 clear sentences, plain text without raw markdown tables).",
    "- evidenceBullets: 1-4 short bullets citing the exact numbers/constraints from USER_DATA_SNAPSHOT that drove your answer.",
    "- nextAction: one single concrete action the user can take today (or null).",
    `USER_DATA_SNAPSHOT=${JSON.stringify(snapshotContext)}`,
  ];

  const trimmedHistory = params.history.slice(-8).map((turn) => ({
    role: turn.role === "ASSISTANT" ? "model" : "user",
    parts: [{ text: turn.content.slice(0, 600) }],
  }));

  const body = {
    systemInstruction: {
      parts: [{ text: systemLines.join("\n") }],
    },
    contents: [
      ...trimmedHistory,
      {
        role: "user",
        parts: [{ text: params.question }],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: COACH_RESPONSE_SCHEMA,
    },
  };

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error("[coach-ai] Gemini HTTP error:", res.status, errBody.slice(0, 300));
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: "Could not reach the AI Coach right now. Please try again in a moment.",
      };
    }

    const raw = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: unknown; thought?: unknown }>;
        };
      }>;
    };

    const parts = raw.candidates?.[0]?.content?.parts ?? [];
    const text = parts
      .filter((part) => part.thought !== true && typeof part.text === "string")
      .map((part) => part.text as string)
      .join("")
      .trim();

    if (!text) {
      return {
        ok: false,
        code: "BAD_OUTPUT",
        error: "AI Coach returned an empty reply. Please try rephrasing your question.",
      };
    }

    const parsedJson = JSON.parse(text) as unknown;
    const validated = coachOutputSchema.safeParse(parsedJson);
    if (!validated.success) {
      console.error("[coach-ai] Invalid schema from Gemini:", validated.error.issues);
      return {
        ok: false,
        code: "BAD_OUTPUT",
        error: "AI Coach reply was incomplete. Please try again.",
      };
    }

    return {
      ok: true,
      model,
      reply: validated.data.reply,
      evidenceBullets: validated.data.evidenceBullets,
      nextAction: validated.data.nextAction ?? null,
    };
  } catch (err) {
    console.error("[coach-ai] Network/parse failure:", err);
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "Connection error while contacting AI Coach. Please try again.",
    };
  }
}
