import { NextResponse } from "next/server";
import { prisma } from "@viora/db";
import { ENGINE_VERSION } from "@viora/engine";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json(
      {
        status: "ok",
        database: "reachable",
        engineVersion: ENGINE_VERSION,
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (err) {
    console.error("[health] Database check failed:", err instanceof Error ? err.name : "unknown");
    return NextResponse.json(
      {
        status: "degraded",
        database: "unreachable",
        engineVersion: ENGINE_VERSION,
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }
}
