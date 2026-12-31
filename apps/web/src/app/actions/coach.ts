"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@viora/db";
import { auth } from "@/auth";
import {
  buildSnapshotSummaryLine,
  sendCoachMessageSchema,
  serializeCoachMeta,
  type CoachMessageView,
  type CoachStructuredMeta,
} from "@/lib/coach";
import { generateCoachReply } from "@/lib/coach-provider";
import { buildCoachContext } from "@/lib/coach-queries";

type SendResult =
  | {
      ok: true;
      userMessage: CoachMessageView;
      assistantMessage: CoachMessageView;
    }
  | { ok: false; error: string };

type ClearResult = { ok: true } | { ok: false; error: string };

export async function sendCoachMessageAction(
  rawInput: unknown,
): Promise<SendResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { ok: false, error: "Please sign in first." };
  }

  const parsed = sendCoachMessageSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Enter a valid question.",
    };
  }

  const [ctx, recentRows] = await Promise.all([
    buildCoachContext(userId),
    prisma.coachMessage.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { role: true, content: true },
    }),
  ]);

  if (!ctx) {
    return {
      ok: false,
      error: "Complete onboarding before chatting with the AI Coach.",
    };
  }

  const history = recentRows.reverse().map((row) => ({
    role: row.role,
    content: row.content,
  }));

  const aiResult = await generateCoachReply({
    question: parsed.data.message,
    snapshot: ctx.snapshot,
    history,
    medicalNotes: ctx.medicalNotes,
  });

  if (!aiResult.ok) {
    return { ok: false, error: aiResult.error };
  }

  const meta: CoachStructuredMeta = {
    evidenceBullets: aiResult.evidenceBullets,
    nextAction: aiResult.nextAction,
    model: aiResult.model,
    snapshotSummary: buildSnapshotSummaryLine(ctx.snapshot),
  };

  const now = new Date();
  const assistantTime = new Date(now.getTime() + 10);

  const [savedUser, savedAssistant] = await prisma.$transaction([
    prisma.coachMessage.create({
      data: {
        userId,
        role: "USER",
        content: parsed.data.message,
        contextNote: null,
        createdAt: now,
      },
      select: { id: true, role: true, content: true, createdAt: true },
    }),
    prisma.coachMessage.create({
      data: {
        userId,
        role: "ASSISTANT",
        content: aiResult.reply,
        contextNote: serializeCoachMeta(meta),
        createdAt: assistantTime,
      },
      select: { id: true, role: true, content: true, createdAt: true },
    }),
  ]);

  revalidatePath("/coach");

  return {
    ok: true,
    userMessage: {
      id: savedUser.id,
      role: savedUser.role,
      content: savedUser.content,
      meta: null,
      createdAtIso: savedUser.createdAt.toISOString(),
    },
    assistantMessage: {
      id: savedAssistant.id,
      role: savedAssistant.role,
      content: savedAssistant.content,
      meta,
      createdAtIso: savedAssistant.createdAt.toISOString(),
    },
  };
}

export async function clearCoachHistoryAction(): Promise<ClearResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { ok: false, error: "Please sign in first." };
  }

  await prisma.coachMessage.deleteMany({ where: { userId } });
  revalidatePath("/coach");
  return { ok: true };
}
