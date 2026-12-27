import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import tokens from "../../design-tokens";
import { niceDomain } from "../chart/LineChart";
import { niceStep } from "../chart/niceStep";
import { Hint } from "../sheet/Hint";

const { colors } = tokens;

const VIEW = { width: 920, height: 420 };
const PLOT = { left: 86, right: 830, top: 34, bottom: 348 };

export interface ParetoMetric {
  id: string;
  label: string;
  unit: string;
  /** +1 when higher is better, -1 when lower is better. */
  better: 1 | -1;
  decimals: number;
}

export interface ParetoPoint {
  id: string;
  label: string;
  metrics: Record<string, number>;
  summary?: string;
}

export interface ParetoBaseline {
  metrics: Record<string, number>;
}

export interface ParetoChartProps {
  title: string;
  /** Method and limits of the search, behind the help button. */
  help: string;
  metrics: readonly ParetoMetric[];
  xMetricId: string;
  yMetricId: string;
  onChangeX: (metricId: string) => void;
  onChangeY: (metricId: string) => void;
  points: readonly ParetoPoint[];
  baseline?: ParetoBaseline | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

function formatNumber(value: number, decimals: number): string {
  return value
    .toLocaleString("en-US", {
      minimumFractionDigits: decimals > 0 && Math.abs(value) < 100 ? decimals : 0,
      maximumFractionDigits: decimals,
    })
    .replace("-", "−");
}

function formatTick(value: number): string {
  return value
    .toLocaleString("en-US", { maximumFractionDigits: 4 })
    .replace("-", "−");
}

function axisTitle(metric: ParetoMetric): string {
  return metric.unit ? `${metric.label} (${metric.unit})` : metric.label;
}

function ticksFor([low, high]: readonly [number, number], count: number): number[] {
  const span = high - low;
  if (!(span > 0)) return [low];
  const step = niceStep(span / count);
  const first = Math.ceil(low / step - 1e-9);
  const last = Math.floor(high / step + 1e-9);
  return Array.from({ length: Math.max(1, last - first + 1) }, (_, i) =>
    Number(((first + i) * step).toPrecision(12))
  );
}

/** The points nothing beats on both axes, from left to right. */
export function compute2dFrontier(
  points: readonly ParetoPoint[],
  xMetric: ParetoMetric,
  yMetric: ParetoMetric
): ParetoPoint[] {
  const valid = points.filter(
    (p) =>
      Number.isFinite(p.metrics[xMetric.id]) &&
      Number.isFinite(p.metrics[yMetric.id])
  );
  const dominated = new Set<string>();
  for (let i = 0; i < valid.length; i += 1) {
    const a = valid[i];
    const ax = a.metrics[xMetric.id];
    const ay = a.metrics[yMetric.id];
    for (let j = 0; j < valid.length; j += 1) {
      if (i === j) continue;
      const b = valid[j];
      const bx = b.metrics[xMetric.id];
      const by = b.metrics[yMetric.id];
      const dx = xMetric.better * (bx - ax);
      const dy = yMetric.better * (by - ay);
      if (dx >= 0 && dy >= 0 && (dx > 0 || dy > 0)) {
        dominated.add(a.id);
        break;
      }
    }
  }
  return valid
    .filter((p) => !dominated.has(p.id))
    .sort((a, b) => a.metrics[xMetric.id] - b.metrics[xMetric.id]);
}

const SELECT_CLASS =
  "min-h-[34px] rounded-md bg-studio-fill px-2.5 py-1.5 text-copy text-ink hover:bg-studio-rule focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/** Text for one point, such as "Takeoff weight 5,469 lb". */
const reading = (metric: ParetoMetric, metrics: Record<string, number>) =>
  `${metric.label} ${formatNumber(metrics[metric.id], metric.decimals)}${
    metric.unit ? ` ${metric.unit}` : ""
  }`;

/** Every design as a dot, with a line through the ones nothing beats. */
export function ParetoChart({
  title,
  help,
  metrics,
  xMetricId,
  yMetricId,
  onChangeX,
  onChangeY,
  points,
  baseline,
  selectedId,
  onSelect,
}: ParetoChartProps) {
  const id = useId();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const chart = useRef<SVGSVGElement>(null);
  // Selecting redraws the point on top, so the keyboard focus must follow it.
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current || selectedId === null) return;
    refocus.current = false;
    chart.current
      ?.querySelector<SVGGElement>(`[data-point="${CSS.escape(selectedId)}"]`)
      ?.focus();
  }, [selectedId]);

  const x = metrics.find((metric) => metric.id === xMetricId) ?? metrics[0];
  const y = metrics.find((metric) => metric.id === yMetricId) ?? metrics[1];
  const shown = useMemo(
    () =>
      points
        .filter(
          ({ metrics: values }) =>
            Number.isFinite(values[x.id]) && Number.isFinite(values[y.id])
        )
        .sort((a, b) => a.metrics[x.id] - b.metrics[x.id]),
    [points, x, y]
  );
  const frontier = useMemo(() => compute2dFrontier(shown, x, y), [shown, x, y]);

  const drawn = baseline ? [...shown, baseline] : shown;
  if (!drawn.length) return null;
  const domainOf = (metric: ParetoMetric) => {
    const values = drawn.map((point) => point.metrics[metric.id]);
    return niceDomain(Math.min(...values), Math.max(...values), 5);
  };
  const [xDomain, yDomain] = [domainOf(x), domainOf(y)];
  const along = (
    value: number,
    [low, high]: readonly [number, number],
    from: number,
    to: number
  ) => from + ((value - low) / (high - low || 1)) * (to - from);
  const place = (values: Record<string, number>) => ({
    cx: along(values[x.id], xDomain, PLOT.left, PLOT.right),
    cy: along(values[y.id], yDomain, PLOT.bottom, PLOT.top),
  });

  const best = new Set(frontier.map((point) => point.id));
  const selected = shown.find((point) => point.id === selectedId);
  const hovered = shown.find((point) => point.id === hoveredId);
  // Later marks sit on top.
  const layered = [
    ...shown.filter((point) => !best.has(point.id) && point !== selected),
    ...frontier.filter((point) => point !== selected),
    ...(selected ? [selected] : []),
  ];
  const tabStop = selected?.id ?? frontier[0]?.id;

  const onKeyDown = (
    event: KeyboardEvent<SVGGElement>,
    point: ParetoPoint
  ) => {
    const choose = (next: ParetoPoint | undefined) => {
      event.preventDefault();
      if (!next) return;
      refocus.current = next.id !== selectedId;
      onSelect(next.id);
    };
    if (event.key === "Enter" || event.key === " ") return choose(point);
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: 1, ArrowDown: -1 }[
      event.key
    ];
    if (!step) return;
    // Left and right follow the line. Up and down visit every design.
    const sideways = event.key === "ArrowRight" || event.key === "ArrowLeft";
    const route = sideways && best.has(point.id) ? frontier : shown;
    choose(route[route.findIndex((item) => item.id === point.id) + step]);
  };

  const pickAxis = (axis: "x" | "y", next: string) => {
    if (axis === "x") {
      if (next === y.id) onChangeY(x.id);
      onChangeX(next);
    } else {
      if (next === x.id) onChangeX(y.id);
      onChangeY(next);
    }
  };

  const label = (
    text: string,
    { cx, cy }: { cx: number; cy: number },
    below = false
  ) => {
    const left = cx > PLOT.right - 130;
    const under =
      cy < PLOT.top + 30 || (below && cy < PLOT.bottom - 45);
    return (
      <text
        x={cx + (left ? -16 : 16)}
        y={cy + (under ? 24 : -12)}
        textAnchor={left ? "end" : "start"}
        fill={colors.ink.DEFAULT}
        fontWeight={600}
        stroke={colors.studio.canvas}
        strokeWidth={4}
        paintOrder="stroke"
      >
        {text}
      </text>
    );
  };
  const end = frontier[frontier.length - 1];

  return (
    <figure className="m-0 min-w-0" aria-labelledby={`${id}-title`}>
      <figcaption className="mb-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="flex items-center gap-2">
          <h2
            id={`${id}-title`}
            className="m-0 text-[16px] font-semibold text-ink"
          >
            {title}
          </h2>
          <Hint inputId={`${id}-help`} spec={{ label: title, body: help }} />
        </span>
        <span className="flex flex-wrap items-center gap-3 text-small">
          {(["x", "y"] as const).map((axis) => (
            <label
              key={axis}
              className="flex items-center gap-1.5 text-ink-muted"
            >
              {axis === "x" ? "Across" : "Up"}
              <select
                value={axis === "x" ? x.id : y.id}
                onChange={(event) => pickAxis(axis, event.target.value)}
                className={SELECT_CLASS}
              >
                {metrics.map((metric) => (
                  <option key={metric.id} value={metric.id}>
                    {metric.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </span>
      </figcaption>
      <p id={`${id}-summary`} className="sr-only">
        {`${shown.length} designs within every limit, ${frontier.length} of them unbeaten on ${x.label.toLowerCase()} and ${y.label.toLowerCase()}.`}
        {selected
          ? ` ${selected.label} is selected: ${reading(x, selected.metrics)}, ${reading(y, selected.metrics)}.`
          : ""}
        {baseline
          ? ` The current design has ${reading(x, baseline.metrics)}, ${reading(y, baseline.metrics)}.`
          : ""}
        {" Use the arrow keys to move between designs."}
      </p>

      <div className="overflow-x-auto">
        <svg
          ref={chart}
          viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
          role="group"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-summary`}
          className="block w-full min-w-[560px] select-none fill-ink-muted text-[14px]"
        >
          {ticksFor(yDomain, 5).map((value) => {
            const { cy } = place({ [x.id]: xDomain[0], [y.id]: value });
            return (
              <g key={value}>
                <path
                  d={`M${PLOT.left} ${cy}H${PLOT.right}`}
                  stroke={colors.studio.rule}
                />
                <text x={PLOT.left - 12} y={cy + 5} textAnchor="end">
                  {formatTick(value)}
                </text>
              </g>
            );
          })}
          {ticksFor(xDomain, 5).map((value) => (
            <text
              key={value}
              x={place({ [x.id]: value, [y.id]: yDomain[0] }).cx}
              y={PLOT.bottom + 24}
              textAnchor="middle"
            >
              {formatTick(value)}
            </text>
          ))}
          <text x={PLOT.left} y={16} fill={colors.ink.body} fontWeight={500}>
            {axisTitle(y)}
          </text>
          <text
            x={PLOT.right}
            y={PLOT.bottom + 50}
            textAnchor="end"
            fill={colors.ink.body}
            fontWeight={500}
          >
            {axisTitle(x)}
          </text>

          {frontier.length > 1 ? (
            <polyline
              points={frontier
                .map(({ metrics: values }) => {
                  const { cx, cy } = place(values);
                  return `${cx},${cy}`;
                })
                .join(" ")}
              fill="none"
              stroke={colors.ink.DEFAULT}
              strokeWidth={2.5}
              strokeLinejoin="round"
            />
          ) : null}

          {baseline ? (
            <g>
              <circle
                {...place(baseline.metrics)}
                r={8}
                fill={colors.studio.canvas}
                stroke={colors.ink.muted}
                strokeWidth={2.5}
                strokeDasharray="4 2.5"
              />
              {label("Current design", place(baseline.metrics))}
            </g>
          ) : null}

          {layered.map((point) => {
            const at = place(point.metrics);
            const chosen = point === selected;
            const good = best.has(point.id);
            return (
              <g
                key={point.id}
                data-point={point.id}
                role="button"
                tabIndex={point.id === tabStop ? 0 : -1}
                aria-pressed={chosen}
                aria-label={`${point.label}${good ? ", best design" : ""}: ${reading(x, point.metrics)}, ${reading(y, point.metrics)}`}
                onClick={() => onSelect(point.id)}
                onKeyDown={(event) => onKeyDown(event, point)}
                onMouseEnter={() => setHoveredId(point.id)}
                onMouseLeave={() => setHoveredId(null)}
                className="group cursor-pointer outline-none"
              >
                <circle {...at} r={12} fill="transparent" />
                <circle
                  {...at}
                  r={13}
                  fill="none"
                  strokeWidth={2}
                  className="stroke-transparent group-hover:stroke-ink-muted group-focus-visible:stroke-ink"
                />
                {chosen ? (
                  <circle
                    {...at}
                    r={9.5}
                    fill={colors.ink.DEFAULT}
                    stroke={colors.studio.canvas}
                    strokeWidth={3}
                  />
                ) : good ? (
                  <circle
                    {...at}
                    r={6}
                    fill={colors.studio.panel}
                    stroke={colors.ink.DEFAULT}
                    strokeWidth={2.5}
                  />
                ) : (
                  <circle
                    {...at}
                    r={4}
                    fill={colors.ink.muted}
                    fillOpacity={0.35}
                  />
                )}
              </g>
            );
          })}
          <g pointerEvents="none">
            {end && end !== selected
              ? label("Best designs", place(end.metrics), true)
              : null}
            {selected ? label(selected.label, place(selected.metrics)) : null}
          </g>
        </svg>
      </div>
      <p aria-hidden className="m-0 min-h-[20px] text-small text-ink-body">
        {hovered
          ? [
              hovered.label,
              hovered.summary,
              reading(x, hovered.metrics),
              reading(y, hovered.metrics),
            ]
              .filter(Boolean)
              .join(", ")
          : null}
      </p>
    </figure>
  );
}
