"use client";

import Link from "next/link";
import {
  Activity,
  Download,
  Dumbbell,
  FileJson,
  FileSpreadsheet,
  Flame,
  HeartPulse,
  Ruler,
  Scale,
} from "lucide-react";
import {
  ANALYTICS_RANGES,
  ANALYTICS_RANGE_LABELS,
  type AnalyticsPageData,
} from "@/lib/analytics";
import {
  CaloriesVsWeightChart,
  Exercise1RmChart,
  MacroStackChart,
  MuscleVolumeBars,
  RecoveryChart,
} from "@/components/analytics-charts";
import { formatLengthDisplay, formatWaterDisplay, formatWeightDisplay } from "@/lib/logging";

const CSV_EXPORTS: Array<{ scope: string; label: string; desc: string }> = [
  { scope: "weight", label: "Weight Logs CSV", desc: "Timestamps, kg values, notes" },
  { scope: "nutrition", label: "Nutrition CSV", desc: "Meals, macros & uncertainty bands" },
  { scope: "workouts", label: "Workouts CSV", desc: "Every set, reps, RIR, PRs, e1RM" },
  { scope: "recovery", label: "Recovery CSV", desc: "Water, sleep & daily check-ins" },
  { scope: "measurements", label: "Measurements CSV", desc: "All tape measurement sites" },
];

export function AnalyticsWorkspace({ data }: { data: AnalyticsPageData }) {
  const { summary, unitSystem, rangeDays } = data;

  return (
    <div className="space-y-6">
      {/* Range Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-card p-1">
          {ANALYTICS_RANGES.map((days) => {
            const active = days === rangeDays;
            return (
              <Link
                key={days}
                href={`/analytics?range=${days}`}
                className={`rounded-lg px-3.5 py-1.5 font-mono text-xs font-semibold transition-colors ${
                  active
                    ? "bg-viora-emerald/15 text-viora-emerald"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {ANALYTICS_RANGE_LABELS[days]}
              </Link>
            );
          })}
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">
          Showing last {rangeDays} days ending {data.todayIso}
        </p>
      </div>

      {/* 4-Card KPI Summary */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Scale className="h-3.5 w-3.5 text-viora-cyan" />
            Weight Trend ({ANALYTICS_RANGE_LABELS[rangeDays]})
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-foreground">
            {summary.latestTrendWeightKg !== null
              ? formatWeightDisplay(summary.latestTrendWeightKg, unitSystem)
              : summary.latestWeightKg !== null
                ? formatWeightDisplay(summary.latestWeightKg, unitSystem)
                : "No logs"}
          </p>
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
            {summary.weightDeltaKg !== null
              ? `Delta: ${summary.weightDeltaKg > 0 ? "+" : ""}${formatWeightDisplay(summary.weightDeltaKg, unitSystem)}`
              : "Need 2+ weigh-in days"}
            {summary.estimatedTdee !== null ? ` · TDEE ${summary.estimatedTdee}` : ""}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Flame className="h-3.5 w-3.5 text-viora-amber" />
            Avg Daily Intake
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-foreground">
            {summary.avgCalories !== null ? `${summary.avgCalories}` : "--"}
            <span className="ml-1 text-xs font-normal text-muted-foreground">kcal</span>
          </p>
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
            {summary.calorieLoggedDays} logged &middot; {summary.calorieOnTargetDays} on target
            {summary.avgProteinG !== null ? ` · P ${summary.avgProteinG}g` : ""}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Dumbbell className="h-3.5 w-3.5 text-viora-cyan" />
            Training Volume
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-foreground">
            {summary.totalWorkouts}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">sessions</span>
          </p>
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
            {summary.totalHardSets} sets &middot; {formatWeightDisplay(summary.totalVolumeKg, unitSystem)} &middot;{" "}
            {summary.totalPrs} PRs
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <HeartPulse className="h-3.5 w-3.5 text-viora-emerald" />
            Recovery Avg
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-foreground">
            {summary.avgSleepHours !== null ? `${summary.avgSleepHours}h` : "--"}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">sleep</span>
          </p>
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
            {summary.avgReadiness !== null ? `Readiness ${summary.avgReadiness}/100` : "No check-ins"}
            {summary.avgWaterMl !== null
              ? ` · ${formatWaterDisplay(summary.avgWaterMl, unitSystem)}/d`
              : ""}
          </p>
        </div>
      </section>

      {/* Main Dual-Axis Chart */}
      <section className="space-y-3 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Activity className="h-4 w-4 text-viora-emerald" />
            Calories vs. Smoothed Weight Trend
          </h2>
          <p className="text-xs text-muted-foreground">
            Compares daily logged calories against your target band and exponential moving average weight.
          </p>
        </div>
        <CaloriesVsWeightChart
          data={data.dailySeries}
          targetCalories={summary.targetCalories}
          estimatedTdee={summary.estimatedTdee}
          unitSystem={unitSystem}
        />
      </section>

      {/* Macro Split + Muscle Volume */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Daily Macro Balance</h2>
            <p className="font-mono text-[11px] text-muted-foreground">
              Avg: P {summary.avgProteinG ?? "--"}g &middot; C {summary.avgCarbsG ?? "--"}g &middot; F{" "}
              {summary.avgFatG ?? "--"}g
            </p>
          </div>
          <MacroStackChart data={data.dailySeries} />
        </section>

        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Muscle Group Volume</h2>
            <p className="text-xs text-muted-foreground">
              Completed working sets (excluding warmups) across {ANALYTICS_RANGE_LABELS[rangeDays]}.
            </p>
          </div>
          <MuscleVolumeBars items={data.muscleVolume} unitSystem={unitSystem} />
        </section>
      </div>

      {/* Exercise 1RM Curve */}
      <section className="space-y-3 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Dumbbell className="h-4 w-4 text-viora-emerald" />
            Strength Progression (Estimated 1RM)
          </h2>
          <p className="text-xs text-muted-foreground">
            Uses recorded Epley estimated 1RM per session for your most frequently logged lifts.
          </p>
        </div>
        <Exercise1RmChart seriesList={data.exerciseSeries} unitSystem={unitSystem} />
      </section>

      {/* Recovery Chart + Measurement Deltas */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Sleep &amp; Readiness Trends</h2>
            <p className="text-xs text-muted-foreground">
              Hydration goal hit on {summary.waterTargetDays} of {summary.waterLoggedDays} logged water days.
            </p>
          </div>
          <RecoveryChart data={data.recoverySeries} targetSleepHours={data.targetSleepHours} />
        </section>

        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Ruler className="h-4 w-4 text-viora-cyan" />
              Measurement Deltas
            </h2>
            <p className="text-xs text-muted-foreground">
              Change between earliest and latest readings in this window.
            </p>
          </div>

          {data.measurementDeltas.length === 0 ? (
            <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
              No body measurements logged in this range yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border font-mono text-[10px] uppercase text-muted-foreground">
                    <th className="py-2 pr-2">Site</th>
                    <th className="py-2 pr-2">Start</th>
                    <th className="py-2 pr-2">Latest</th>
                    <th className="py-2 text-right">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono text-[11px]">
                  {data.measurementDeltas.map((row) => (
                    <tr key={row.key}>
                      <td className="py-2 pr-2 font-sans font-medium text-foreground">{row.label}</td>
                      <td className="py-2 pr-2 text-muted-foreground">
                        {formatLengthDisplay(row.earliestCm, unitSystem)}
                      </td>
                      <td className="py-2 pr-2 text-foreground">
                        {formatLengthDisplay(row.latestCm, unitSystem)}
                      </td>
                      <td
                        className={`py-2 text-right ${
                          row.deltaCm === 0
                            ? "text-muted-foreground"
                            : row.deltaCm < 0
                              ? "text-viora-emerald"
                              : "text-viora-cyan"
                        }`}
                      >
                        {row.deltaCm > 0 ? "+" : ""}
                        {formatLengthDisplay(row.deltaCm, unitSystem)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Data Export Center */}
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Download className="h-4 w-4 text-viora-emerald" />
              Export Your Data
            </h2>
            <p className="text-xs text-muted-foreground">
              Your logs belong to you. Download a full JSON backup or spreadsheet-safe CSVs anytime. No auth tokens or passwords are ever included.
            </p>
          </div>
          <a
            href="/api/export?format=json&scope=all"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-viora-emerald/40 bg-viora-emerald/15 px-4 text-xs font-semibold text-viora-emerald transition-colors hover:bg-viora-emerald/25"
          >
            <FileJson className="h-4 w-4" />
            <span>Full Backup (JSON)</span>
          </a>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {CSV_EXPORTS.map((exp) => (
            <a
              key={exp.scope}
              href={`/api/export?format=csv&scope=${exp.scope}`}
              className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-background/50 p-3 text-left transition-colors hover:border-viora-cyan/40 hover:bg-muted/40"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <FileSpreadsheet className="h-3.5 w-3.5 text-viora-cyan" />
                <span>{exp.label}</span>
              </div>
              <p className="text-[11px] text-muted-foreground">{exp.desc}</p>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
