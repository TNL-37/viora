"use client";

import { useState } from "react";
import { kgToLb, roundTo, type SmoothedWeightPoint, type UnitSystem } from "@viora/engine";
import {
  formatShortDateLabel,
  formatWeightDeltaDisplay,
  formatWeightDisplay,
} from "@/lib/logging";

interface WeightTrendChartProps {
  points: SmoothedWeightPoint[];
  targetWeightKg: number | null;
  unitSystem: UnitSystem;
}

const SVG_WIDTH = 860;
const SVG_HEIGHT = 270;
const PAD_LEFT = 58;
const PAD_RIGHT = 24;
const PAD_TOP = 24;
const PAD_BOTTOM = 38;
const MS_PER_DAY = 86_400_000;

function toDisplayUnit(kg: number, unitSystem: UnitSystem): number {
  return unitSystem === "IMPERIAL" ? kgToLb(kg) : kg;
}

export function WeightTrendChart({
  points,
  targetWeightKg,
  unitSystem,
}: WeightTrendChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 px-4 text-center text-sm text-muted-foreground">
        Log your first weigh-in below to start plotting your raw weight and
        gap-aware EWMA trend curve.
      </div>
    );
  }

  const unitLabel = unitSystem === "IMPERIAL" ? "lb" : "kg";
  const plotW = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotH = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;

  const dayNumbers = points.map((p) =>
    Math.round(Date.parse(`${p.date}T00:00:00Z`) / MS_PER_DAY),
  );
  const minDay = dayNumbers[0] ?? 0;
  const maxDay = dayNumbers[dayNumbers.length - 1] ?? minDay;
  const daySpan = Math.max(1, maxDay - minDay);

  const rawDisplay = points.map((p) => toDisplayUnit(p.rawWeightKg, unitSystem));
  const trendDisplay = points.map((p) => toDisplayUnit(p.trendWeightKg, unitSystem));
  const targetDisplay =
    targetWeightKg !== null ? toDisplayUnit(targetWeightKg, unitSystem) : null;

  const allSeriesValues = [...rawDisplay, ...trendDisplay];
  let dataMin = Math.min(...allSeriesValues);
  let dataMax = Math.max(...allSeriesValues);

  const includeTargetInAxis =
    targetDisplay !== null &&
    targetDisplay >= dataMin - 6 &&
    targetDisplay <= dataMax + 6;

  if (includeTargetInAxis && targetDisplay !== null) {
    dataMin = Math.min(dataMin, targetDisplay);
    dataMax = Math.max(dataMax, targetDisplay);
  }

  const valueRange = Math.max(dataMax - dataMin, 1.5);
  const paddingY = valueRange * 0.14;
  const yMin = dataMin - paddingY;
  const yMax = dataMax + paddingY;

  const scaleX = (dayNum: number): number => {
    if (points.length === 1) return PAD_LEFT + plotW / 2;
    return PAD_LEFT + ((dayNum - minDay) / daySpan) * plotW;
  };

  const scaleY = (val: number): number => {
    return PAD_TOP + plotH - ((val - yMin) / (yMax - yMin)) * plotH;
  };

  const plotted = points.map((point, i) => {
    const dayNum = dayNumbers[i] ?? minDay;
    const rawVal = rawDisplay[i] ?? 0;
    const trendVal = trendDisplay[i] ?? 0;
    return {
      point,
      x: scaleX(dayNum),
      rawY: scaleY(rawVal),
      trendY: scaleY(trendVal),
    };
  });

  const trendPath = plotted
    .map((item, idx) => `${idx === 0 ? "M" : "L"} ${item.x.toFixed(1)} ${item.trendY.toFixed(1)}`)
    .join(" ");

  const yTickCount = 4;
  const yTicks = Array.from({ length: yTickCount + 1 }, (_, i) => {
    const val = yMin + ((yMax - yMin) * i) / yTickCount;
    return { val, y: scaleY(val) };
  });

  const xTickIndices =
    plotted.length === 1
      ? [0]
      : plotted.length <= 5
        ? plotted.map((_, i) => i)
        : Array.from(
            new Set([
              0,
              Math.floor((plotted.length - 1) * 0.25),
              Math.floor((plotted.length - 1) * 0.5),
              Math.floor((plotted.length - 1) * 0.75),
              plotted.length - 1,
            ]),
          );

  const hovered = hoveredIndex !== null ? plotted[hoveredIndex] ?? null : null;
  const tooltipLeftPct = hovered ? Math.min(82, Math.max(18, (hovered.x / SVG_WIDTH) * 100)) : 50;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 rounded-full bg-viora-emerald" />
            <span>EWMA Trend</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-viora-cyan" />
            <span>Scale weigh-in</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-viora-amber bg-card" />
            <span>Flagged outlier</span>
          </span>
          {includeTargetInAxis ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 border-t border-dashed border-viora-emerald/70" />
              <span>Target</span>
            </span>
          ) : null}
        </div>
        {targetWeightKg !== null && !includeTargetInAxis ? (
          <span className="rounded-md border border-border bg-muted/40 px-2 py-0.5 font-mono text-[11px]">
            Target: {formatWeightDisplay(targetWeightKg, unitSystem)} (off-scale)
          </span>
        ) : null}
      </div>

      <div
        className="relative w-full overflow-hidden rounded-xl border border-border bg-background/50 p-2"
        onMouseLeave={() => setHoveredIndex(null)}
      >
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Weight history chart with raw weigh-ins and EWMA trend line"
        >
          {yTicks.map((tick, idx) => (
            <g key={`y-${idx}`}>
              <line
                x1={PAD_LEFT}
                y1={tick.y}
                x2={SVG_WIDTH - PAD_RIGHT}
                y2={tick.y}
                stroke="currentColor"
                className="text-border"
                strokeWidth="1"
              />
              <text
                x={PAD_LEFT - 10}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-muted-foreground font-mono text-[11px]"
              >
                {roundTo(tick.val, 1).toFixed(1)}
              </text>
            </g>
          ))}

          <text
            x={14}
            y={PAD_TOP + 4}
            className="fill-muted-foreground font-mono text-[10px] uppercase"
          >
            {unitLabel}
          </text>

          {includeTargetInAxis && targetDisplay !== null ? (
            <line
              x1={PAD_LEFT}
              y1={scaleY(targetDisplay)}
              x2={SVG_WIDTH - PAD_RIGHT}
              y2={scaleY(targetDisplay)}
              stroke="#10b981"
              strokeOpacity="0.65"
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />
          ) : null}

          {hovered ? (
            <line
              x1={hovered.x}
              y1={PAD_TOP}
              x2={hovered.x}
              y2={PAD_TOP + plotH}
              stroke="currentColor"
              className="text-muted-foreground/40"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          ) : null}

          {plotted.length >= 2 ? (
            <path
              d={trendPath}
              fill="none"
              stroke="#10b981"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {plotted.map((item, idx) => {
            const isHovered = hoveredIndex === idx;
            return (
              <g key={item.point.date}>
                <line
                  x1={item.x}
                  y1={item.rawY}
                  x2={item.x}
                  y2={item.trendY}
                  stroke={item.point.isOutlier ? "#f59e0b" : "#22d3ee"}
                  strokeOpacity={item.point.isOutlier ? 0.55 : 0.25}
                  strokeWidth="1"
                  strokeDasharray={item.point.isOutlier ? "2 2" : undefined}
                />
                {item.point.isOutlier ? (
                  <circle
                    cx={item.x}
                    cy={item.rawY}
                    r={isHovered ? 6 : 4.5}
                    fill="#131922"
                    stroke="#f59e0b"
                    strokeWidth="2"
                  />
                ) : (
                  <circle
                    cx={item.x}
                    cy={item.rawY}
                    r={isHovered ? 5 : 3.5}
                    fill="#22d3ee"
                    fillOpacity="0.9"
                  />
                )}
                <circle
                  cx={item.x}
                  cy={item.trendY}
                  r={isHovered ? 5 : 2.5}
                  fill="#10b981"
                />
                <circle
                  cx={item.x}
                  cy={item.rawY}
                  r={14}
                  fill="transparent"
                  className="cursor-pointer outline-none"
                  tabIndex={0}
                  aria-label={`${formatShortDateLabel(item.point.date)}: raw ${formatWeightDisplay(item.point.rawWeightKg, unitSystem)}, trend ${formatWeightDisplay(item.point.trendWeightKg, unitSystem)}${item.point.isOutlier ? " (outlier)" : ""}`}
                  onMouseEnter={() => setHoveredIndex(idx)}
                  onFocus={() => setHoveredIndex(idx)}
                  onBlur={() => setHoveredIndex(null)}
                />
              </g>
            );
          })}

          {xTickIndices.map((idx) => {
            const item = plotted[idx];
            if (!item) return null;
            return (
              <text
                key={`x-${item.point.date}`}
                x={item.x}
                y={SVG_HEIGHT - 12}
                textAnchor="middle"
                className="fill-muted-foreground font-mono text-[11px]"
              >
                {formatShortDateLabel(item.point.date)}
              </text>
            );
          })}
        </svg>

        {hovered ? (
          <div
            className="pointer-events-none absolute top-3 z-10 w-48 -translate-x-1/2 rounded-lg border border-border bg-popover/95 p-2.5 text-xs shadow-lg backdrop-blur"
            style={{ left: `${tooltipLeftPct}%` }}
          >
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="font-medium text-foreground">
                {formatShortDateLabel(hovered.point.date)}
              </span>
              {hovered.point.isOutlier ? (
                <span className="rounded bg-viora-amber/20 px-1.5 py-0.5 font-mono text-[10px] font-medium text-viora-amber">
                  Outlier
                </span>
              ) : null}
            </div>
            <div className="space-y-0.5 font-mono text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Scale</span>
                <span className="text-viora-cyan">
                  {formatWeightDisplay(hovered.point.rawWeightKg, unitSystem)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Trend</span>
                <span className="text-viora-emerald">
                  {formatWeightDisplay(hovered.point.trendWeightKg, unitSystem)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Delta</span>
                <span className="text-foreground">
                  {formatWeightDeltaDisplay(
                    hovered.point.deltaFromTrendKg,
                    unitSystem,
                  )}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {points.length === 1 ? (
        <p className="text-xs text-muted-foreground">
          Add one more weigh-in on a different day to start calculating your
          weekly slope.
        </p>
      ) : null}
    </div>
  );
}
