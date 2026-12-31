"use server";

import { z } from "zod";
import { prisma } from "@viora/db";
import { auth, signOut } from "@/auth";

const deleteAccountSchema = z.object({
  confirmation: z.literal("DELETE"),
});

export type DeleteAccountResult = { ok: false; error: string };

export async function deleteAccountAction(
  rawInput: unknown,
): Promise<DeleteAccountResult> {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return { ok: false, error: "Please sign in first." };
  }

  const parsed = deleteAccountSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Type DELETE in uppercase to confirm permanent account deletion.",
    };
  }

  await prisma.user.delete({
    where: { id: userId },
  });

  await signOut({ redirectTo: "/" });
  return { ok: false, error: "Account removed. Redirecting..." };
}
