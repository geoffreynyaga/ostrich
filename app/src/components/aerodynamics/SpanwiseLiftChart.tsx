import { useMemo, useState } from "react";

import type { VlmSolution } from "../../api/aerodynamicsLab";
import tokens from "../../design-tokens";
import { niceDomain, type Point, type Series } from "../chart/LineChart";
import { niceStep } from "../chart/niceStep";
import { Hint } from "../sheet/Hint";
import { ViewChoice } from "../scene/ViewControls";

type ChartMode = "load" | "cl";

const { colors } = tokens;
const VIEW = { width: 1000, height: 520 };
const PLOT = { left: 76, right: 815, top: 44, bottom: 452 };
const LABEL_GAP = 22;

function ticks([low, high]: Point, count: number): number[] {
  const step = niceStep((high - low) / count);
  const first = Math.ceil(low / step - 1e-9);
  const last = Math.floor(high / step + 1e-9);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) =>
    Number(((first + i) * step).toPrecision(12))
  );
}

const figure = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: 4 }).replace("-", "−");

const loadFigure = (value: number) =>
  value.toLocaleString("en-US", {
    maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 1,
  });

/** Spreads label y positions cleanly within [PLOT.top + 12, PLOT.bottom - 12] so none collide with ticks. */
function spreadWithinPlot(positions: number[]): number[] {
  const items = positions
    .map((y, index) => ({ y, index }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < items.length; i++) {
    items[i].y = Math.max(items[i].y, items[i - 1].y + LABEL_GAP);
  }
  const maxY = PLOT.bottom - 12;
  if (items.length && items[items.length - 1].y > maxY) {
    const shift = items[items.length - 1].y - maxY;
    for (let i = items.length - 1; i >= 0; i--) {
      items[i].y -= shift;
      if (i < items.length - 1) {
        items[i].y = Math.min(items[i].y, items[i + 1].y - LABEL_GAP);
      }
    }
  }
  const placed = [...positions];
  items.forEach(({ y, index }) => {
    placed[index] = Math.max(PLOT.top + 12, y);
  });
  return placed;
}

/** Lift along the half span, against an ellipse and any comparison wing. */
export function SpanwiseLiftChart({
  baseline,
  comparison = null,
  assumptions,
}: {
  baseline: VlmSolution;
  comparison?: VlmSolution | null;
  assumptions: string;
}) {
  const [mode, setMode] = useState<ChartMode>("load");

  const wingStrips = useMemo(
    () =>
      baseline.strips.filter(
        (strip) =>
          strip.surfaceId === (baseline.strips[0]?.surfaceId ?? "wing")
      ),
    [baseline.strips]
  );

  const compWingStrips = useMemo(
    () =>
      comparison
        ? comparison.strips.filter(
            (strip) =>
              strip.surfaceId === (comparison.strips[0]?.surfaceId ?? "wing")
          )
        : [],
    [comparison]
  );

  const { series, xDomain, yDomain, peakStrip, description } = useMemo(() => {
    const halfSpan = Math.max(
      baseline.referenceSpanM / 2,
      comparison ? comparison.referenceSpanM / 2 : 0,
      0.1
    );

    const toPoints = (
      strips: typeof wingStrips,
      getY: (s: (typeof wingStrips)[number]) => number,
      tipSpan: number
    ): Point[] => {
      if (!strips.length) return [];
      const first = strips[0];
      return [
        [0, getY(first)],
        ...strips.map((s): Point => [s.y, getY(s)]),
        [tipSpan, 0],
      ];
    };

    const currentPts = toPoints(
      wingStrips,
      (s) => (mode === "load" ? s.newtonsPerMetre : s.cl),
      baseline.referenceSpanM / 2
    );

    const lines: Series[] = [
      {
        label: "Design",
        points: currentPts,
        main: true,
        color: colors.chart.blue,
      },
    ];

    if (mode === "load") {
      const ellipticalPts: Point[] = [
        ...(wingStrips.length
          ? [
              [
                0,
                (2 *
                  wingStrips.reduce(
                    (sum, s) => sum + 2 * s.newtonsPerMetre * s.width,
                    0
                  )) /
                  (Math.PI * (baseline.referenceSpanM / 2)),
              ] as Point,
            ]
          : []),
        ...wingStrips.map(
          (s): Point => [s.y, s.ellipticalNewtonsPerMetre]
        ),
        [baseline.referenceSpanM / 2, 0],
      ];
      lines.push({
        label: "Ellipse",
        points: ellipticalPts,
        color: colors.chart.amber,
        dash: "7 5",
      });
    }

    if (comparison && compWingStrips.length) {
      lines.push({
        label: "Comparison wing",
        points: toPoints(
          compWingStrips,
          (s) => (mode === "load" ? s.newtonsPerMetre : s.cl),
          comparison.referenceSpanM / 2
        ),
        dash: "2 5",
        color: colors.chart.purple,
      });
    }

    const allY = lines.flatMap((line) => line.points.map(([, y]) => y));
    const minY = Math.min(0, ...allY);
    const maxY = Math.max(0.05, ...allY);
    const xDom = niceDomain(0, halfSpan, 5);
    const yDom = niceDomain(minY, maxY * 1.08, 5);

    const peak = wingStrips.reduce(
      (best, s) =>
        (mode === "load" ? s.newtonsPerMetre : s.cl) >
        (mode === "load" ? best.newtonsPerMetre : best.cl)
          ? s
          : best,
      wingStrips[0]
    );

    const shortSummary =
      mode === "load"
        ? `Span efficiency ${baseline.spanEfficiency.toFixed(3)}, peak ${
            peak ? `${loadFigure(peak.newtonsPerMetre)} N/m` : "0 N/m"
          } at y = ${peak ? peak.y.toFixed(2) : "0"} m.${
            comparison
              ? ` Comparison wing: ${comparison.spanEfficiency.toFixed(3)}.`
              : ""
          }`
        : `Peak local cl ${peak ? peak.cl.toFixed(2) : "0.00"} at y = ${
            peak ? peak.y.toFixed(2) : "0"
          } m.`;

    return {
      series: lines,
      xDomain: xDom,
      yDomain: yDom,
      peakStrip: peak,
      description: shortSummary,
    };
  }, [baseline, comparison, compWingStrips, mode, wingStrips]);

  const scaleX = (value: number) =>
    PLOT.left +
    ((value - xDomain[0]) / (xDomain[1] - xDomain[0])) *
      (PLOT.right - PLOT.left);
  const scaleY = (value: number) =>
    PLOT.bottom -
    ((value - yDomain[0]) / (yDomain[1] - yDomain[0])) *
      (PLOT.bottom - PLOT.top);

  // Anchor direct end labels at 85% span height so curves are naturally ordered and above the x-axis.
  const labelY = spreadWithinPlot(
    series.map(({ points }) => {
      const idx = Math.max(0, Math.floor((points.length - 1) * 0.78));
      const pt = points[idx] ?? points[points.length - 1];
      return pt ? scaleY(pt[1]) : PLOT.bottom - 20;
    })
  );

  let peakVal = 0;
  if (peakStrip) {
    peakVal = mode === "load" ? peakStrip.newtonsPerMetre : peakStrip.cl;
  }
  const peakX = peakStrip ? scaleX(peakStrip.y) : 0;
  const peakY = peakStrip ? scaleY(peakVal) : 0;

  return (
    <figure className="m-0 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="m-0 text-[18px] font-semibold text-ink">
            {mode === "load"
              ? "Lift across the span"
              : "Lift coefficient across the span"}
          </h2>
          <Hint
            inputId="lift-across-span"
            spec={{ label: "How this is calculated", body: assumptions }}
          />
        </div>
        <ViewChoice
          label="Spanwise chart quantity"
          value={mode}
          onChange={setMode}
          options={[
            { id: "load", label: "Load" },
            { id: "cl", label: "Coefficient" },
          ]}
        />
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
          role="img"
          aria-label={description}
          className="block w-full min-w-[600px] fill-ink-muted text-[15px]"
        >
          {ticks(yDomain, 5).map((value) => (
            <g key={value}>
              <path
                d={`M${PLOT.left} ${scaleY(value)}H${PLOT.right}`}
                stroke={colors.studio.rule}
              />
              <text x={PLOT.left - 12} y={scaleY(value) + 5} textAnchor="end">
                {figure(value)}
              </text>
            </g>
          ))}
          <path
            d={`M${PLOT.left} ${PLOT.bottom}H${PLOT.right}`}
            stroke={colors.ink.faint}
          />
          {ticks(xDomain, 6).map((value) => (
            <text
              key={value}
              x={scaleX(value)}
              y={PLOT.bottom + 24}
              textAnchor="middle"
            >
              {figure(value)}
            </text>
          ))}
          <text x={PLOT.left} y={24}>
            {mode === "load"
              ? "Lift per unit span, N/m"
              : "Lift coefficient"}
          </text>
          <text
            x={(PLOT.left + PLOT.right) / 2}
            y={PLOT.bottom + 54}
            textAnchor="middle"
          >
            Distance from the centre, m
          </text>

          {[...series]
            .sort((a, b) => Number(a.main ?? false) - Number(b.main ?? false))
            .map(({ label: name, points, main, dash, color }) => (
              <polyline
                key={name}
                points={points
                  .map(([px, py]) => `${scaleX(px)},${scaleY(py)}`)
                  .join(" ")}
                fill="none"
                stroke={color}
                strokeWidth={main ? 2.8 : 2}
                strokeDasharray={dash}
              />
            ))}

          {series.map(({ label: name, main, dash, color }, i) => (
            <g key={name}>
              <line
                x1={PLOT.right + 12}
                x2={PLOT.right + 34}
                y1={labelY[i]}
                y2={labelY[i]}
                stroke={color}
                strokeWidth={main ? 2.8 : 2}
                strokeDasharray={dash}
              />
              <text
                x={PLOT.right + 42}
                y={labelY[i] + 5}
                fill={color}
                fontWeight={600}
              >
                {name}
              </text>
            </g>
          ))}

          {peakStrip ? (
            <g fill={colors.ink.DEFAULT}>
              <circle
                cx={peakX}
                cy={peakY}
                r={7}
                stroke={colors.studio.canvas}
                strokeWidth={3}
              />
              <text
                x={peakX + 14}
                y={peakY - 12}
                textAnchor="start"
                fontWeight={600}
              >
                {mode === "load"
                  ? `Peak ${loadFigure(peakStrip.newtonsPerMetre)} N/m`
                  : `Peak cl ${peakStrip.cl.toFixed(2)}`}
              </text>
            </g>
          ) : null}
        </svg>
      </div>
    </figure>
  );
}
