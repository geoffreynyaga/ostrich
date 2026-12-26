import { useMemo, useState, type MouseEvent } from "react";

import {
  LOW_CONFIDENCE_THRESHOLD,
  type SectionPoint,
} from "../../api/neuralfoil";
import { CHOICE_OPTION, CHOICE_TRACK } from "../choiceOption";

export type PolarChartMode = "lift" | "drag" | "ld" | "moment";

interface ModeMeta {
  label: string;
  xTitle: string;
  yTitle: string;
}

const MODES: Record<PolarChartMode, ModeMeta> = {
  lift: {
    label: "Lift",
    xTitle: "Angle of attack [°]",
    yTitle: "Lift coefficient, CL",
  },
  drag: {
    label: "Drag polar",
    xTitle: "Drag coefficient, CD",
    yTitle: "Lift coefficient, CL",
  },
  ld: {
    label: "Efficiency",
    xTitle: "Angle of attack [°]",
    yTitle: "Lift-to-drag ratio, L/D",
  },
  moment: {
    label: "Moment",
    xTitle: "Angle of attack [°]",
    yTitle: "Pitching moment, Cm",
  },
};

const MODE_KEYS: readonly PolarChartMode[] = ["lift", "drag", "ld", "moment"];

interface XY {
  x: number;
  y: number;
}

function pointXY(point: SectionPoint, mode: PolarChartMode): XY {
  switch (mode) {
    case "lift":
      return { x: point.alphaDeg, y: point.cl };
    case "drag":
      return { x: point.cd, y: point.cl };
    case "ld":
      return { x: point.alphaDeg, y: point.cd > 0 ? point.cl / point.cd : 0 };
    case "moment":
      return { x: point.alphaDeg, y: point.cm };
  }
}

function niceStep(rawStep: number): number {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1;
  const exponent = Math.floor(Math.log10(rawStep));
  const fraction = rawStep / 10 ** exponent;
  let niceFraction = 10;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;
  return niceFraction * 10 ** exponent;
}

function niceAxis(rawMin: number, rawMax: number, targetTicks = 4): {
  min: number;
  max: number;
  ticks: number[];
} {
  let lo = rawMin;
  let hi = rawMax;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    return { min: 0, max: 1, ticks: [0, 0.5, 1] };
  }
  if (Math.abs(hi - lo) < 1e-9) {
    const pad = Math.abs(lo) > 1e-6 ? Math.abs(lo) * 0.1 : 0.1;
    lo -= pad;
    hi += pad;
  }
  const step = niceStep((hi - lo) / targetTicks);
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  const count = Math.min(10, Math.round((max - min) / step));
  for (let i = 0; i <= count; i += 1) {
    const value = min + i * step;
    ticks.push(Math.abs(value) < step * 1e-6 ? 0 : Number(value.toPrecision(10)));
  }
  return { min, max: ticks[ticks.length - 1] ?? max, ticks };
}

function formatTick(value: number, isDragX = false): string {
  if (value === 0) return "0";
  if (isDragX) {
    if (Math.abs(value) < 0.01) return value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
    return value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  }
  if (Math.abs(value) >= 100) return value.toFixed(0);
  if (Math.abs(value) >= 10) return Number(value.toFixed(1)).toString();
  return Number(value.toFixed(3)).toString();
}

const formatAngle = (alphaDeg: number) => `${Number(alphaDeg.toPrecision(6))}°`;

const VIEW_W = 420;
const VIEW_H = 232;
const PLOT = {
  left: 54,
  right: 336,
  top: 18,
  bottom: 186,
};
const PLOT_W = PLOT.right - PLOT.left;
const PLOT_H = PLOT.bottom - PLOT.top;

export interface SectionCurveProps {
  points: SectionPoint[];
  designation: string;
  comparePoints?: SectionPoint[] | null;
  compareDesignation?: string | null;
  index: number;
  onChange: (index: number) => void;
}

/**
 * Interactive 2D polar chart supporting Lift, Drag polar, Efficiency (L/D),
 * and Moment modes with optional dashed comparison overlay and confidence cues.
 */
export function SectionCurve({
  points,
  designation,
  comparePoints,
  compareDesignation,
  index,
  onChange,
}: SectionCurveProps) {
  const [mode, setMode] = useState<PolarChartMode>("lift");
  const safeIndex = Math.max(0, Math.min(points.length - 1, index));

  const primaryXY = useMemo(
    () => points.map((point) => pointXY(point, mode)),
    [points, mode]
  );
  const compareXY = useMemo(
    () =>
      comparePoints && comparePoints.length > 0
        ? comparePoints.map((point) => pointXY(point, mode))
        : null,
    [comparePoints, mode]
  );

  const { xAxis, yAxis } = useMemo(() => {
    const all = compareXY ? [...primaryXY, ...compareXY] : primaryXY;
    const xs = all.map((p) => p.x);
    const ys = all.map((p) => p.y);
    return {
      xAxis: niceAxis(Math.min(...xs), Math.max(...xs), 4),
      yAxis: niceAxis(Math.min(...ys), Math.max(...ys), 4),
    };
  }, [primaryXY, compareXY]);

  const toSvgX = (value: number) =>
    PLOT.left +
    (xAxis.max === xAxis.min
      ? PLOT_W / 2
      : ((value - xAxis.min) / (xAxis.max - xAxis.min)) * PLOT_W);
  const toSvgY = (value: number) =>
    PLOT.bottom -
    (yAxis.max === yAxis.min
      ? PLOT_H / 2
      : ((value - yAxis.min) / (yAxis.max - yAxis.min)) * PLOT_H);

  const pathOf = (series: XY[]) =>
    series
      .map(
        (point, i) =>
          `${i === 0 ? "M" : "L"}${toSvgX(point.x).toFixed(2)} ${toSvgY(point.y).toFixed(2)}`
      )
      .join(" ");

  const primaryPath = pathOf(primaryXY);
  const comparePath = compareXY ? pathOf(compareXY) : null;

  // Compute low-confidence alpha bands for alpha-axis charts.
  const lowConfBands = useMemo(() => {
    if (mode === "drag" || points.length < 2) return [];
    const mapX = (value: number) =>
      PLOT.left +
      (xAxis.max === xAxis.min
        ? PLOT_W / 2
        : ((value - xAxis.min) / (xAxis.max - xAxis.min)) * PLOT_W);
    const bands: { id: string; x1: number; x2: number }[] = [];
    let start: number | null = null;
    for (let i = 0; i < points.length; i += 1) {
      const low = points[i].confidence < LOW_CONFIDENCE_THRESHOLD;
      if (low && start === null) start = i;
      if (!low && start !== null) {
        bands.push({
          id: `${points[start].alphaDeg}-${points[i - 1].alphaDeg}`,
          x1: mapX(points[start].alphaDeg),
          x2: mapX(points[i - 1].alphaDeg),
        });
        start = null;
      }
    }
    if (start !== null) {
      bands.push({
        id: `${points[start].alphaDeg}-${points[points.length - 1].alphaDeg}`,
        x1: mapX(points[start].alphaDeg),
        x2: mapX(points[points.length - 1].alphaDeg),
      });
    }
    return bands;
  }, [mode, points, xAxis.min, xAxis.max]);

  // Direct end-of-line label positions with collision avoidance.
  const primaryEnd = primaryXY[primaryXY.length - 1];
  const compareEnd = compareXY ? compareXY[compareXY.length - 1] : null;
  let primaryLabelY = toSvgY(primaryEnd.y);
  let compareLabelY = compareEnd ? toSvgY(compareEnd.y) : null;
  if (compareLabelY !== null && Math.abs(primaryLabelY - compareLabelY) < 15) {
    const mid = (primaryLabelY + compareLabelY) / 2;
    if (primaryLabelY <= compareLabelY) {
      primaryLabelY = mid - 8;
      compareLabelY = mid + 8;
    } else {
      primaryLabelY = mid + 8;
      compareLabelY = mid - 8;
    }
  }
  const clampLabelY = (y: number) => Math.max(PLOT.top + 8, Math.min(PLOT.bottom - 2, y));
  primaryLabelY = clampLabelY(primaryLabelY);
  if (compareLabelY !== null) compareLabelY = clampLabelY(compareLabelY);

  const selectedPoint = points[safeIndex];
  const selectedXY = primaryXY[safeIndex];
  const selectedCompareXY =
    compareXY && compareXY.length > 0
      ? compareXY[Math.min(safeIndex, compareXY.length - 1)]
      : null;
  const selectedLowConf = selectedPoint.confidence < LOW_CONFIDENCE_THRESHOLD;

  const yValues = primaryXY.map((p) => p.y);
  const yLow = Math.min(...yValues);
  const yHigh = Math.max(...yValues);
  const ariaDescription = useMemo(() => {
    const compareSuffix =
      compareDesignation && compareXY
        ? ` Compared against NACA ${compareDesignation}.`
        : "";
    if (mode === "drag") {
      const cdMin = Math.min(...points.map((p) => p.cd));
      const clMax = Math.max(...points.map((p) => p.cl));
      return `Drag polar for NACA ${designation}: minimum CD ${cdMin.toFixed(5)}, maximum CL ${clMax.toFixed(3)}.${compareSuffix}`;
    }
    return `${MODES[mode].label} for NACA ${designation} ranges from ${Number(yLow.toPrecision(4))} to ${Number(yHigh.toPrecision(4))} over ${formatAngle(points[0].alphaDeg)} to ${formatAngle(points[points.length - 1].alphaDeg)}.${compareSuffix}`;
  }, [compareDesignation, compareXY, designation, mode, points, yHigh, yLow]);

  const handleSvgClick = (event: MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * VIEW_W;
    const svgY = ((event.clientY - rect.top) / rect.height) * VIEW_H;
    let best = safeIndex;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < primaryXY.length; i += 1) {
      const dx = toSvgX(primaryXY[i].x) - svgX;
      const dy = toSvgY(primaryXY[i].y) - svgY;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    onChange(best);
  };

  return (
    <figure className="my-3 w-full">
      <div
        role="group"
        aria-label="Chart mode"
        className={`flex flex-wrap gap-1 rounded-md p-1 ${CHOICE_TRACK}`}
      >
        {MODE_KEYS.map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={key === mode}
            className={`min-h-8 flex-1 whitespace-nowrap rounded-md px-2 text-small transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink ${CHOICE_OPTION}`}
            onClick={() => setMode(key)}
          >
            {MODES[key].label}
          </button>
        ))}
      </div>

      <div className="mt-2">
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          className="block w-full cursor-crosshair select-none"
          aria-label={ariaDescription}
          onClick={handleSvgClick}
        >
          {/* Low-confidence regions for alpha-axis charts */}
          {lowConfBands.map((band) => (
            <rect
              key={`lowconf-${band.id}`}
              x={Math.min(band.x1, band.x2) - 2}
              y={PLOT.top}
              width={Math.max(4, Math.abs(band.x2 - band.x1) + 4)}
              height={PLOT_H}
              fill="#FDECE7"
            />
          ))}

          {/* Horizontal gridlines and Y ticks */}
          {yAxis.ticks.map((tick) => {
            const y = toSvgY(tick);
            const isZero = tick === 0 && yAxis.min < 0 && yAxis.max > 0;
            return (
              <g key={`y-${tick}`}>
                <line
                  x1={PLOT.left}
                  x2={PLOT.right}
                  y1={y}
                  y2={y}
                  stroke={isZero ? "#5A6068" : "#DCDAD4"}
                  strokeOpacity={isZero ? 0.45 : 1}
                  strokeWidth={1}
                />
                <text
                  x={PLOT.left - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#5A6068"
                  fontSize={10.5}
                >
                  {formatTick(tick)}
                </text>
              </g>
            );
          })}

          {/* Vertical gridlines and X ticks */}
          {xAxis.ticks.map((tick) => {
            const x = toSvgX(tick);
            const isZero = tick === 0 && xAxis.min < 0 && xAxis.max > 0;
            return (
              <g key={`x-${tick}`}>
                <line
                  x1={x}
                  x2={x}
                  y1={PLOT.top}
                  y2={PLOT.bottom}
                  stroke={isZero ? "#5A6068" : "#DCDAD4"}
                  strokeOpacity={isZero ? 0.45 : 0.75}
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={PLOT.bottom + 15}
                  textAnchor="middle"
                  fill="#5A6068"
                  fontSize={10.5}
                >
                  {formatTick(tick, mode === "drag")}
                </text>
              </g>
            );
          })}

          {/* Axis titles */}
          <text
            x={PLOT.left + PLOT_W / 2}
            y={VIEW_H - 6}
            textAnchor="middle"
            fill="#5A6068"
            fontSize={11}
          >
            {MODES[mode].xTitle}
          </text>
          <text
            x={14}
            y={PLOT.top + PLOT_H / 2}
            textAnchor="middle"
            fill="#5A6068"
            fontSize={11}
            transform={`rotate(-90 14 ${PLOT.top + PLOT_H / 2})`}
          >
            {MODES[mode].yTitle}
          </text>

          {/* Comparison curve (muted dashed 2px) */}
          {comparePath ? (
            <path
              d={comparePath}
              fill="none"
              stroke="#5A6068"
              strokeWidth={2}
              strokeDasharray="6 4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}

          {/* Primary curve (ink solid 2.5px) */}
          <path
            d={primaryPath}
            fill="none"
            stroke="#14171A"
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Low-confidence sample markers on Drag polar */}
          {mode === "drag"
            ? points.map((point, i) =>
                point.confidence < LOW_CONFIDENCE_THRESHOLD ? (
                  <circle
                    key={`drag-low-${point.alphaDeg}`}
                    cx={toSvgX(primaryXY[i].x)}
                    cy={toSvgY(primaryXY[i].y)}
                    r={2.5}
                    fill="#E8452B"
                  />
                ) : null
              )
            : null}

          {/* Direct end-of-line labels */}
          <text
            x={PLOT.right + 6}
            y={primaryLabelY + 3.5}
            fill="#14171A"
            fontSize={11}
            fontWeight={600}
          >
            NACA {designation}
          </text>
          {compareDesignation && compareLabelY !== null ? (
            <text
              x={PLOT.right + 6}
              y={compareLabelY + 3.5}
              fill="#5A6068"
              fontSize={11}
              fontWeight={500}
            >
              NACA {compareDesignation}
            </text>
          ) : null}

          {/* Selected sample marker on comparison curve */}
          {selectedCompareXY ? (
            <circle
              cx={toSvgX(selectedCompareXY.x)}
              cy={toSvgY(selectedCompareXY.y)}
              r={4}
              fill="#5A6068"
              stroke="#FDFCFA"
              strokeWidth={2}
            />
          ) : null}

          {/* Selected sample marker on primary curve */}
          <circle
            cx={toSvgX(selectedXY.x)}
            cy={toSvgY(selectedXY.y)}
            r={5.5}
            fill={selectedLowConf ? "#E8452B" : "#14171A"}
            stroke="#FDFCFA"
            strokeWidth={2.5}
          />
        </svg>
      </div>

      <figcaption className="mt-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-small">
          <span className="font-medium text-ink tabular-nums">
            Angle of attack {formatAngle(selectedPoint.alphaDeg)}
          </span>
          <span
            className={
              selectedLowConf
                ? "rounded bg-accent-wash px-2 py-0.5 font-medium text-accent-dark tabular-nums"
                : "text-ink-muted tabular-nums"
            }
          >
            {selectedLowConf
              ? `Low confidence (${selectedPoint.confidence.toFixed(2)})`
              : `Confidence ${selectedPoint.confidence.toFixed(2)}`}
          </span>
        </div>

        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous angle"
            disabled={safeIndex <= 0}
            onClick={() => onChange(Math.max(0, safeIndex - 1))}
            className="min-h-8 rounded-md bg-studio-fill px-2.5 text-small font-medium text-ink hover:bg-studio-rule disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
          >
            ←
          </button>
          <input
            type="range"
            min={0}
            max={points.length - 1}
            value={safeIndex}
            aria-label="Inspect angle of attack"
            aria-valuetext={formatAngle(selectedPoint.alphaDeg)}
            className="block min-h-8 flex-1 accent-ink focus-visible:outline-2"
            onChange={(e) => onChange(Number(e.target.value))}
          />
          <button
            type="button"
            aria-label="Next angle"
            disabled={safeIndex >= points.length - 1}
            onClick={() => onChange(Math.min(points.length - 1, safeIndex + 1))}
            className="min-h-8 rounded-md bg-studio-fill px-2.5 text-small font-medium text-ink hover:bg-studio-rule disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
          >
            →
          </button>
        </div>

        <div className="flex justify-between text-small text-ink-muted tabular-nums">
          <span>{formatAngle(points[0].alphaDeg)}</span>
          <span>{formatAngle(points[points.length - 1].alphaDeg)}</span>
        </div>
      </figcaption>
    </figure>
  );
}
