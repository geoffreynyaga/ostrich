import type {
  PerturbationPoint,
  SensitivityMetricSeries,
  TornadoItem,
} from "../../api/sensitivity";
import tokens from "../../design-tokens";
import {
  formatChange,
  formatFigure,
  roundsToZero,
} from "../../compute/tornado";
import { niceStep } from "../chart/niceStep";

const { colors } = tokens;

/** The green that chart curves use, for a decrease. */
const DECREASE_FILL = "#2f7a56";
const DECREASE_TEXT = "#235c40";

const VIEW_WIDTH = 720;
const LABEL_WIDTH = 176;
const RIGHT_PAD = 4;
const PLOT_LEFT = LABEL_WIDTH + 10;
const PLOT_RIGHT = VIEW_WIDTH - RIGHT_PAD;
const ROW_HEIGHT = 54;
const TOP_PAD = 4;
const BOTTOM_PAD = 52;
const BAR_HEIGHT = 16;

function buildTicks(maxAbs: number): {
  limit: number;
  values: number[];
  /** Enough to print the step exactly. */
  decimals: number;
} {
  const safeMax = maxAbs > 0 ? maxAbs : 1;
  const step = niceStep(safeMax / 2.5);
  const steps = Math.max(2, Math.ceil((safeMax * 1.18) / step));
  const limit = Number((steps * step).toPrecision(12));
  const values: number[] = [];
  for (let i = -steps; i <= steps; i += 1) {
    values.push(Number((i * step).toPrecision(12)));
  }
  return { limit, values, decimals: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
}

/** Outlined when the change is not fully counted, so it does not read as a saving. */
function barColor(
  point: PerturbationPoint,
  counted: boolean
): {
  fill: string;
  text: string;
  stroke?: string;
} {
  if (point.causesFailure) {
    return { fill: colors.accent.DEFAULT, text: colors.accent.dark };
  }
  if (!counted) {
    return {
      fill: "none",
      text: colors.ink.muted,
      stroke: colors.ink.muted,
    };
  }
  if ((point.delta ?? 0) < 0) {
    return { fill: DECREASE_FILL, text: DECREASE_TEXT };
  }
  return { fill: colors.ink.DEFAULT, text: colors.ink.DEFAULT };
}

function describeChart({
  label,
  unit,
  decimals,
  items,
}: SensitivityMetricSeries): string {
  const [top] = items;
  const effect = roundsToZero(top.maxAbsDelta, decimals)
    ? "No requirement changes it."
    : `${top.label} has the largest effect, up to ${formatFigure(top.maxAbsDelta, decimals)} ${unit}.`;
  const failing = items
    .filter((item) => item.status === "infeasible")
    .map((item) => item.label.toLowerCase());
  const partial = items.flatMap((item) =>
    item.uncounted
      ? [`${item.label.toLowerCase()}, ${item.uncounted.note}`]
      : []
  );
  return `Tornado chart of ${label.toLowerCase()}. ${effect}${
    failing.length ? ` Limits break with ${failing.join(", ")}.` : ""
  }${partial.length ? ` Incomplete: ${partial.join("; ")}.` : ""}`;
}

export function TornadoChart({
  series,
  stepPercent,
}: {
  series: SensitivityMetricSeries;
  stepPercent: number;
}) {
  const { items } = series;
  const maxAbs = Math.max(
    0,
    ...items.flatMap((item) => [
      Math.abs(item.low.delta ?? 0),
      Math.abs(item.high.delta ?? 0),
    ])
  );
  const { limit, values: ticks, decimals: tickDecimals } = buildTicks(maxAbs);

  // Room for the labels at the ends of the longest bars.
  const INNER_LEFT = PLOT_LEFT + 84;
  const INNER_RIGHT = PLOT_RIGHT - 84;
  const CENTER_X = (INNER_LEFT + INNER_RIGHT) / 2;
  const HALF_SPAN = (INNER_RIGHT - INNER_LEFT) / 2;

  const scaleX = (delta: number) =>
    CENTER_X + (Math.max(-limit, Math.min(limit, delta)) / limit) * HALF_SPAN;

  const viewHeight = TOP_PAD + Math.max(1, items.length) * ROW_HEIGHT + BOTTOM_PAD;
  const chartBottom = TOP_PAD + Math.max(1, items.length) * ROW_HEIGHT;
  const description = describeChart(series);

  const renderBar = (
    item: TornadoItem,
    point: PerturbationPoint,
    yCenter: number,
    dirTag: string
  ) => {
    const color = barColor(point, item.uncounted === null);

    if (point.delta === null && point.causesFailure) {
      const toRight = point.direction === "high";
      const xStart = toRight ? CENTER_X : INNER_LEFT + 16;
      const width = HALF_SPAN - 16;
      const labelX = toRight ? INNER_RIGHT + 8 : INNER_LEFT - 8;
      return (
        <g key={`${item.id}-${point.direction}`}>
          <rect
            x={xStart}
            y={yCenter - BAR_HEIGHT / 2}
            width={width}
            height={BAR_HEIGHT}
            rx={3}
            fill={colors.accent.wash}
            stroke={colors.accent.DEFAULT}
            strokeWidth={1.5}
            strokeDasharray="5 3"
          />
          <text
            x={labelX}
            y={yCenter + 4.5}
            textAnchor={toRight ? "start" : "end"}
            fill={colors.accent.dark}
            fontSize={14}
            fontWeight={600}
          >
            {dirTag}: no solution
          </text>
        </g>
      );
    }

    if (point.delta === null) return null;

    const { delta } = point;
    const isTiny = roundsToZero(delta, series.decimals);
    const xVal = scaleX(delta);
    const xStart = Math.min(CENTER_X, xVal);
    const width = isTiny ? 2 : Math.max(3, Math.abs(xVal - CENTER_X));
    const onRight = delta >= 0;
    const labelX = onRight ? xStart + width + 8 : xStart - 8;
    const amount = isTiny
      ? "no change"
      : formatChange(delta, "", series.decimals);
    const endText = `${dirTag}: ${amount}${
      point.causesFailure ? ", breaks a limit" : ""
    }`;

    return (
      <g key={`${item.id}-${point.direction}`}>
        <rect
          x={isTiny ? CENTER_X - 1 : xStart}
          y={yCenter - BAR_HEIGHT / 2}
          width={width}
          height={BAR_HEIGHT}
          rx={3}
          fill={color.fill}
          stroke={color.stroke}
        />
        <text
          x={labelX}
          y={yCenter + 4.5}
          textAnchor={onRight ? "start" : "end"}
          fill={color.text}
          fontSize={14}
          fontWeight={point.causesFailure ? 600 : 500}
        >
          {endText}
        </text>
      </g>
    );
  };

  return (
    <div className="shrink-0 overflow-x-auto">
      <svg
        viewBox={`0 0 ${VIEW_WIDTH} ${viewHeight}`}
        role="img"
        aria-label={description}
        className="block w-full min-w-[640px] max-w-[900px] fill-ink-muted text-[14px]"
      >
        {ticks.map((tick) => {
          const x = scaleX(tick);
          const isZero = tick === 0;
          return (
            <g key={tick}>
              <path
                d={`M${x} ${TOP_PAD}V${chartBottom}`}
                stroke={isZero ? colors.ink.DEFAULT : colors.studio.rule}
                strokeWidth={isZero ? 1.5 : 1}
              />
              <text
                x={x}
                y={chartBottom + 20}
                textAnchor="middle"
                fill={isZero ? colors.ink.DEFAULT : colors.ink.muted}
                fontWeight={isZero ? 600 : 400}
                fontSize={14}
              >
                {tick === 0 ? "0" : formatChange(tick, "", tickDecimals)}
              </text>
            </g>
          );
        })}

        <path
          d={`M${PLOT_LEFT} ${chartBottom}H${PLOT_RIGHT}`}
          stroke={colors.ink.faint}
        />

        <text
          x={CENTER_X}
          y={chartBottom + 44}
          textAnchor="middle"
          fill={colors.ink.muted}
          fontSize={14}
        >
          Change in {series.label.toLowerCase()}
          {series.unit ? `, ${series.unit}` : ""}
        </text>

        {items.map((item, idx) => {
          const rowTop = TOP_PAD + idx * ROW_HEIGHT;
          const rowMid = rowTop + ROW_HEIGHT / 2;
          const unchanged =
            roundsToZero(item.maxAbsDelta, series.decimals) &&
            item.status === "feasible";

          return (
            <g key={item.id}>
              {idx > 0 ? (
                <path
                  d={`M0 ${rowTop}H${PLOT_RIGHT}`}
                  stroke={colors.studio.rule}
                  strokeOpacity={0.55}
                />
              ) : null}

              <text
                x={LABEL_WIDTH}
                y={item.uncounted ? rowMid - 3 : rowMid + 5}
                textAnchor="end"
                fill={colors.ink.DEFAULT}
                fontSize={15}
                fontWeight={500}
              >
                {item.label}
              </text>
              {item.uncounted ? (
                <text
                  x={LABEL_WIDTH}
                  y={rowMid + 15}
                  textAnchor="end"
                  fill={colors.ink.muted}
                  fontSize={14}
                >
                  {item.uncounted.note}
                </text>
              ) : null}
              {unchanged ? (
                <g>
                  <circle cx={CENTER_X} cy={rowMid} r={3} fill={colors.ink.muted} />
                  <text
                    x={CENTER_X + 10}
                    y={rowMid + 4.5}
                    textAnchor="start"
                    fill={colors.ink.muted}
                    fontSize={14}
                  >
                    No change
                  </text>
                </g>
              ) : (
                <>
                  {renderBar(item, item.high, rowMid - 10, `+${stepPercent}%`)}
                  {renderBar(item, item.low, rowMid + 11, `−${stepPercent}%`)}
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
