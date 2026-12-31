"use client";

import { useState } from "react";
import { kgToLb, roundTo, type UnitSystem } from "@viora/engine";
import { formatShortDateLabel, formatWeightDisplay } from "@/lib/logging";
import type {
  CalorieVsWeightPoint,
  ExerciseProgressSeries,
  MuscleVolumeSummary,
  RecoveryTrendPoint,
} from "@/lib/analytics";

const W = 820;
const H = 250;
const PAD_L = 52;
const PAD_R = 52;
const PAD_T = 22;
const PAD_B = 34;

export function CaloriesVsWeightChart({
  data,
  targetCalories,
  estimatedTdee,
  unitSystem,
}: {
  data: CalorieVsWeightPoint[];
  targetCalories: number | null;
  estimatedTdee: number | null;
  unitSystem: UnitSystem;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const hasCalories = data.some((d) => d.calories !== null);
  const hasWeight = data.some((d) => d.trendWeightKg !== null || d.weightKg !== null);

  if (!hasCalories && !hasWeight) {
    return (
      <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
        Log meals or weigh-ins to plot calorie intake against weight trend.
      </div>
    );
  }

  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;
  const stepX = data.length > 0 ? innerW / data.length : innerW;
  const barW = Math.max(2, Math.min(20, stepX * 0.65));

  const calValues = data.map((d) => d.calories ?? 0).filter((v) => v > 0);
  if (targetCalories) calValues.push(targetCalories);
  if (estimatedTdee) calValues.push(estimatedTdee);
  const maxCal = Math.max(2000, ...calValues) * 1.15;

  const weightValues = data
    .flatMap((d) => [d.weightKg, d.trendWeightKg])
    .filter((v): v is number => v !== null && v > 0);
  const minWtRaw = weightValues.length > 0 ? Math.min(...weightValues) : 60;
  const maxWtRaw = weightValues.length > 0 ? Math.max(...weightValues) : 80;
  const wtPad = Math.max(0.8, (maxWtRaw - minWtRaw) * 0.2);
  const minWt = minWtRaw - wtPad;
  const maxWt = maxWtRaw + wtPad;

  const calY = (val: number) => PAD_T + innerH - (val / maxCal) * innerH;
  const wtY = (val: number) => PAD_T + innerH - ((val - minWt) / Math.max(0.5, maxWt - minWt)) * innerH;

  const trendPath = data
    .map((d, i) => {
      if (d.trendWeightKg === null) return null;
      const x = PAD_L + i * stepX + stepX / 2;
      return `${x.toFixed(1)},${wtY(d.trendWeightKg).toFixed(1)}`;
    })
    .filter((p): p is string => p !== null)
    .join(" ");

  const active = hoverIdx !== null ? data[hoverIdx] : null;
  const tickStep = Math.max(1, Math.ceil(data.length / 7));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-muted-foreground">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/60" /> Calories
          </span>
          {targetCalories !== null ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 border-t border-dashed border-amber-400" /> Target ({targetCalories})
            </span>
          ) : null}
          {hasWeight ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 bg-cyan-400" /> Trend Weight
            </span>
          ) : null}
        </div>
        {active ? (
          <span className="rounded border border-border bg-background px-2 py-0.5 text-foreground">
            {formatShortDateLabel(active.date)}
            {active.calories !== null ? ` · ${active.calories} kcal` : ""}
            {active.trendWeightKg !== null
              ? ` · ${formatWeightDisplay(active.trendWeightKg, unitSystem)}`
              : ""}
          </span>
        ) : (
          <span>Hover chart to inspect daily values</span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full min-w-[540px]"
          role="img"
          aria-label="Daily calories compared to smoothed trend weight"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
            const y = PAD_T + innerH * (1 - pct);
            const calLabel = Math.round(maxCal * pct);
            const wtKgLabel = minWt + (maxWt - minWt) * pct;
            const wtDisplay =
              unitSystem === "IMPERIAL"
                ? `${roundTo(kgToLb(wtKgLabel), 1)}`
                : `${roundTo(wtKgLabel, 1)}`;
            return (
              <g key={pct}>
                <line x1={PAD_L} x2={W - PAD_R} y1={y} y2={y} stroke="#334155" strokeOpacity="0.35" strokeWidth="1" />
                <text x={PAD_L - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#94a3b8" className="font-mono">
                  {calLabel}
                </text>
                {hasWeight ? (
                  <text x={W - PAD_R + 8} y={y + 3} textAnchor="start" fontSize="10" fill="#22d3ee" className="font-mono">
                    {wtDisplay}
                  </text>
                ) : null}
              </g>
            );
          })}

          {targetCalories !== null ? (
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={calY(targetCalories)}
              y2={calY(targetCalories)}
              stroke="#f59e0b"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
          ) : null}

          {data.map((d, i) => {
            const x = PAD_L + i * stepX + (stepX - barW) / 2;
            const h = d.calories !== null ? Math.max(2, PAD_T + innerH - calY(d.calories)) : 0;
            const isActive = hoverIdx === i;
            return (
              <g key={d.date} onMouseEnter={() => setHoverIdx(i)}>
                <rect x={PAD_L + i * stepX} y={PAD_T} width={stepX} height={innerH} fill="transparent" />
                {d.calories !== null ? (
                  <rect
                    x={x}
                    y={PAD_T + innerH - h}
                    width={barW}
                    height={h}
                    rx="2"
                    fill="#10b981"
                    fillOpacity={isActive ? "0.95" : "0.52"}
                  />
                ) : null}
                {i % tickStep === 0 || i === data.length - 1 ? (
                  <text
                    x={PAD_L + i * stepX + stepX / 2}
                    y={H - 10}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#94a3b8"
                    className="font-mono"
                  >
                    {formatShortDateLabel(d.date)}
                  </text>
                ) : null}
              </g>
            );
          })}

          {trendPath ? (
            <polyline fill="none" stroke="#06b6d4" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={trendPath} />
          ) : null}

          {hoverIdx !== null && data[hoverIdx]?.trendWeightKg !== null ? (
            <circle
              cx={PAD_L + hoverIdx * stepX + stepX / 2}
              cy={wtY(data[hoverIdx]!.trendWeightKg as number)}
              r="4.5"
              fill="#06b6d4"
              stroke="#0f172a"
              strokeWidth="2"
            />
          ) : null}
        </svg>
      </div>
    </div>
  );
}

export function MacroStackChart({ data }: { data: CalorieVsWeightPoint[] }) {
  const [hoverMacroIdx, setHoverMacroIdx] = useState<number | null>(null);
  const logged = data.filter((d) => (d.proteinG ?? 0) + (d.carbsG ?? 0) + (d.fatG ?? 0) > 0);
  if (logged.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
        Log meals to view daily protein, carb, and fat distribution.
      </div>
    );
  }

  const maxGrams = Math.max(
    150,
    ...logged.map((d) => (d.proteinG ?? 0) + (d.carbsG ?? 0) + (d.fatG ?? 0)),
  );
  const active = hoverMacroIdx !== null ? data[hoverMacroIdx] : null;

  return (
    <div className="space-y-3" onMouseLeave={() => setHoverMacroIdx(null)}>
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Protein
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-cyan-500" /> Carbs
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Fat
          </span>
        </div>
        {active ? (
          <span className="rounded border border-border bg-background px-2 py-0.5 text-foreground">
            {formatShortDateLabel(active.date)}: P {active.proteinG ?? 0}g &middot; C {active.carbsG ?? 0}g &middot; F {active.fatG ?? 0}g
          </span>
        ) : (
          <span>Hover a bar for daily grams</span>
        )}
      </div>

      <div className="flex h-36 items-end gap-1 overflow-x-auto pb-1">
        {data.map((d, i) => {
          const p = d.proteinG ?? 0;
          const c = d.carbsG ?? 0;
          const f = d.fatG ?? 0;
          const total = p + c + f;
          const totalPct = total > 0 ? Math.max(4, Math.round((total / maxGrams) * 100)) : 0;
          const isHover = hoverMacroIdx === i;
          return (
            <div
              key={d.date}
              onMouseEnter={() => setHoverMacroIdx(i)}
              className="flex h-full min-w-[6px] flex-1 flex-col justify-end"
            >
              {total > 0 ? (
                <div
                  className={`flex w-full flex-col overflow-hidden rounded-t-sm transition-opacity ${
                    hoverMacroIdx !== null && !isHover ? "opacity-50" : "opacity-100"
                  }`}
                  style={{ height: `${totalPct}%` }}
                >
                  <div className="bg-amber-400" style={{ flexGrow: f || 0.01 }} />
                  <div className="bg-cyan-500" style={{ flexGrow: c || 0.01 }} />
                  <div className="bg-emerald-500" style={{ flexGrow: p || 0.01 }} />
                </div>
              ) : (
                <div className="h-0.5 w-full bg-muted" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Exercise1RmChart({
  seriesList,
  unitSystem,
}: {
  seriesList: ExerciseProgressSeries[];
  unitSystem: UnitSystem;
}) {
  const [selectedKey, setSelectedKey] = useState<string>(seriesList[0]?.exerciseKey ?? "");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (seriesList.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
        Complete workouts with logged working sets to chart estimated 1RM progression.
      </div>
    );
  }

  const current = seriesList.find((s) => s.exerciseKey === selectedKey) ?? seriesList[0]!;
  const pts = current.points;
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;

  const vals = pts.map((p) => p.e1rmKg);
  const minVal = Math.max(0, Math.min(...vals) * 0.92);
  const maxVal = Math.max(minVal + 5, Math.max(...vals) * 1.06);

  const getX = (i: number) =>
    pts.length <= 1 ? PAD_L + innerW / 2 : PAD_L + (i / (pts.length - 1)) * innerW;
  const getY = (val: number) => PAD_T + innerH - ((val - minVal) / (maxVal - minVal)) * innerH;

  const polyline = pts.map((p, i) => `${getX(i).toFixed(1)},${getY(p.e1rmKg).toFixed(1)}`).join(" ");
  const active = hoverIdx !== null ? pts[hoverIdx] : pts[pts.length - 1] ?? null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <select
          aria-label="Select exercise for 1RM progression"
          value={current.exerciseKey}
          onChange={(e) => {
            setSelectedKey(e.target.value);
            setHoverIdx(null);
          }}
          className="h-9 rounded-lg border border-input bg-background px-3 text-xs font-medium outline-none focus:border-ring"
        >
          {seriesList.map((s) => (
            <option key={s.exerciseKey} value={s.exerciseKey}>
              {s.name} ({s.primaryMuscle} &middot; {s.sessionCount}x)
            </option>
          ))}
        </select>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
          <span className="text-muted-foreground">
            Best:{" "}
            <strong className="text-foreground">
              {formatWeightDisplay(current.bestE1rmKg, unitSystem)}
            </strong>
          </span>
          <span
            className={
              current.changeKg > 0
                ? "text-viora-emerald"
                : current.changeKg < 0
                  ? "text-viora-coral"
                  : "text-muted-foreground"
            }
          >
            {current.changeKg > 0 ? "+" : ""}
            {unitSystem === "IMPERIAL"
              ? `${roundTo(kgToLb(current.changeKg), 1)} lb`
              : `${roundTo(current.changeKg, 1)} kg`}
          </span>
        </div>
      </div>

      {active ? (
        <p className="font-mono text-[11px] text-muted-foreground">
          {formatShortDateLabel(active.date)}: e1RM{" "}
          <strong className="text-foreground">{formatWeightDisplay(active.e1rmKg, unitSystem)}</strong>{" "}
          &middot; Top set {formatWeightDisplay(active.topSetWeightKg, unitSystem)} &times; {active.topSetReps} reps
          &middot; Vol {formatWeightDisplay(active.volumeKg, unitSystem)}
        </p>
      ) : null}

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full min-w-[480px]"
          role="img"
          aria-label={`Estimated 1RM curve for ${current.name}`}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
            const y = PAD_T + innerH * (1 - pct);
            const kgLabel = minVal + (maxVal - minVal) * pct;
            const txt = unitSystem === "IMPERIAL" ? roundTo(kgToLb(kgLabel), 0) : roundTo(kgLabel, 0);
            return (
              <g key={pct}>
                <line x1={PAD_L} x2={W - PAD_R} y1={y} y2={y} stroke="#334155" strokeOpacity="0.35" strokeWidth="1" />
                <text x={PAD_L - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#94a3b8" className="font-mono">
                  {txt}
                </text>
              </g>
            );
          })}

          {pts.length >= 2 ? (
            <polyline fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={polyline} />
          ) : null}

          {pts.map((p, i) => {
            const cx = getX(i);
            const cy = getY(p.e1rmKg);
            const isHover = hoverIdx === i;
            return (
              <g key={p.date} onMouseEnter={() => setHoverIdx(i)}>
                <circle cx={cx} cy={cy} r={isHover ? "6" : "4"} fill="#10b981" stroke="#0f172a" strokeWidth="2" />
                <text x={cx} y={H - 10} textAnchor="middle" fontSize="10" fill="#94a3b8" className="font-mono">
                  {formatShortDateLabel(p.date)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function MuscleVolumeBars({
  items,
  unitSystem,
}: {
  items: MuscleVolumeSummary[];
  unitSystem: UnitSystem;
}) {
  if (items.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
        No completed working sets in this date range yet.
      </div>
    );
  }
  const maxSets = Math.max(1, ...items.map((i) => i.hardSets));
  return (
    <ul className="space-y-2.5">
      {items.slice(0, 8).map((item) => (
        <li key={item.muscle} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-foreground">{item.label}</span>
            <span className="font-mono text-[11px] text-muted-foreground">
              {item.hardSets} sets ({item.pctOfTotal}%) &middot; {formatWeightDisplay(item.volumeKg, unitSystem)}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-cyan-500"
              style={{ width: `${Math.round((item.hardSets / maxSets) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function RecoveryChart({
  data,
  targetSleepHours,
}: {
  data: RecoveryTrendPoint[];
  targetSleepHours: number;
}) {
  const [hoverRecIdx, setHoverRecIdx] = useState<number | null>(null);
  const hasAny = data.some((d) => d.sleepHours !== null || d.readinessScore !== null);
  if (!hasAny) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
        Log sleep or daily check-ins to track recovery trends.
      </div>
    );
  }

  const maxHrs = Math.max(10, targetSleepHours + 1.5, ...data.map((d) => d.sleepHours ?? 0));
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;
  const stepX = data.length > 0 ? innerW / data.length : innerW;
  const barW = Math.max(2, Math.min(18, stepX * 0.6));

  const sleepY = (hrs: number) => PAD_T + innerH - (hrs / maxHrs) * innerH;
  const readyY = (score: number) => PAD_T + innerH - (score / 100) * innerH;

  const readyPoints = data
    .map((d, i) => {
      if (d.readinessScore === null) return null;
      return `${(PAD_L + i * stepX + stepX / 2).toFixed(1)},${readyY(d.readinessScore).toFixed(1)}`;
    })
    .filter((s): s is string => s !== null)
    .join(" ");

  const tickStep = Math.max(1, Math.ceil(data.length / 7));
  const activeRec = hoverRecIdx !== null ? data[hoverRecIdx] : null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/60" /> Sleep Hours
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 border-t border-dashed border-emerald-400" /> Goal ({targetSleepHours}h)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 bg-amber-400" /> Readiness (0-100)
          </span>
        </div>
        {activeRec ? (
          <span className="rounded border border-border bg-background px-2 py-0.5 text-foreground">
            {formatShortDateLabel(activeRec.date)}
            {activeRec.sleepHours !== null ? ` · ${activeRec.sleepHours}h sleep` : ""}
            {activeRec.readinessScore !== null ? ` · ${activeRec.readinessScore}/100` : ""}
            {activeRec.waterMl !== null ? ` · ${activeRec.waterMl} ml` : ""}
          </span>
        ) : (
          <span>Hover chart for daily details</span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full min-w-[520px]"
          role="img"
          aria-label="Sleep hours and readiness trends"
          onMouseLeave={() => setHoverRecIdx(null)}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
            const y = PAD_T + innerH * (1 - pct);
            return (
              <g key={pct}>
                <line x1={PAD_L} x2={W - PAD_R} y1={y} y2={y} stroke="#334155" strokeOpacity="0.35" strokeWidth="1" />
                <text x={PAD_L - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#94a3b8" className="font-mono">
                  {roundTo(maxHrs * pct, 0)}h
                </text>
                <text x={W - PAD_R + 8} y={y + 3} textAnchor="start" fontSize="10" fill="#f59e0b" className="font-mono">
                  {Math.round(pct * 100)}
                </text>
              </g>
            );
          })}

          <line
            x1={PAD_L}
            x2={W - PAD_R}
            y1={sleepY(targetSleepHours)}
            y2={sleepY(targetSleepHours)}
            stroke="#10b981"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />

          {data.map((d, i) => {
            const x = PAD_L + i * stepX + (stepX - barW) / 2;
            const h = d.sleepHours !== null ? Math.max(2, PAD_T + innerH - sleepY(d.sleepHours)) : 0;
            const isHover = hoverRecIdx === i;
            return (
              <g key={d.date} onMouseEnter={() => setHoverRecIdx(i)}>
                <rect x={PAD_L + i * stepX} y={PAD_T} width={stepX} height={innerH} fill="transparent" />
                {d.sleepHours !== null ? (
                  <rect x={x} y={PAD_T + innerH - h} width={barW} height={h} rx="2" fill="#10b981" fillOpacity={isHover ? "0.95" : "0.55"} />
                ) : null}
                {i % tickStep === 0 || i === data.length - 1 ? (
                  <text x={PAD_L + i * stepX + stepX / 2} y={H - 10} textAnchor="middle" fontSize="10" fill="#94a3b8" className="font-mono">
                    {formatShortDateLabel(d.date)}
                  </text>
                ) : null}
              </g>
            );
          })}

          {readyPoints ? (
            <polyline fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" points={readyPoints} />
          ) : null}
        </svg>
      </div>
    </div>
  );
}
