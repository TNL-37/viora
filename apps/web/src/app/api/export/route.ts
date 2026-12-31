import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { EXPORT_FORMATS, EXPORT_SCOPES } from "@/lib/analytics";
import { buildUserExportCsv, buildUserExportJson } from "@/lib/analytics-queries";

const querySchema = z.object({
  format: z.enum(EXPORT_FORMATS).optional().default("json"),
  scope: z.enum(EXPORT_SCOPES).optional().default("all"),
});

export async function GET(request: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const parsed = querySchema.safeParse({
    format: request.nextUrl.searchParams.get("format") ?? undefined,
    scope: request.nextUrl.searchParams.get("scope") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid export format or scope." }, { status: 400 });
  }

  const { format, scope } = parsed.data;
  const dateTag = new Date().toISOString().slice(0, 10);

  if (format === "csv" && scope === "all") {
    return NextResponse.json(
      { error: "CSV export requires a specific scope (weight, measurements, nutrition, workouts, or recovery). Use JSON for full backup." },
      { status: 400 },
    );
  }

  if (format === "json") {
    const payload = await buildUserExportJson(userId, scope);
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="viora-${scope}-${dateTag}.json"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const csv = await buildUserExportCsv(userId, scope as Exclude<typeof scope, "all">);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="viora-${scope}-${dateTag}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
