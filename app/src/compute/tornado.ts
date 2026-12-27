import type {
  PerturbationPoint,
  SensitivityMetricSeries,
  TornadoItem,
  Uncounted,
} from "../api/sensitivity";

/** Fixed decimals below ten, so small figures line up; fewer above it. */
export const formatFigure = (value: number, decimals = 0): string =>
  new Intl.NumberFormat("en-US", {
    maximumFractionDigits: decimals,
    minimumFractionDigits: Math.abs(value) < 10 ? decimals : 0,
  }).format(value);

/** Whether a change is too small to print at this precision. */
export const roundsToZero = (value: number, decimals: number): boolean =>
  Number(Math.abs(value).toFixed(decimals)) === 0;

export function formatChange(
  value: number,
  unit: string,
  decimals = 0
): string {
  const sign = value < 0 ? "−" : "+";
  return `${sign}${formatFigure(Math.abs(value), decimals)} ${unit}`.trim();
}

/** "adds 4 lb" or "saves 4 lb". */
export const addsOrSaves = (
  value: number,
  unit: string,
  decimals = 0
): string =>
  `${value < 0 ? "saves" : "adds"} ${formatFigure(Math.abs(value), decimals)} ${unit}`;

/** A requirement that can be moved either side of its baseline. */
export interface Parameter {
  id: string;
  label: string;
  unit: string;
  decimals: number;
  baseline: number;
  /** How much of the parameter the printed rate is for. */
  rate: { per: number; label: string };
  uncounted?: Uncounted;
}

export interface Outcome<State> {
  /** Null when the design has no solution there. */
  state: State | null;
  /** What fails there that does not fail at the baseline. */
  failure: string | null;
}

export interface Tested<State> {
  parameter: Parameter;
  low: Outcome<State>;
  high: Outcome<State>;
}

export interface Metric<State, Id extends string> {
  id: Id;
  label: string;
  unit: string;
  decimals: number;
  read: (state: State) => number | null;
}

/** One metric's change under every tested requirement, largest effect first. */
export function tornadoSeries<State, Id extends string>(
  { read, ...metric }: Metric<State, Id>,
  baselineState: State,
  tested: readonly Tested<State>[],
  stepFraction: number
): SensitivityMetricSeries<Id> {
  const baseline = read(baselineState);
  if (baseline === null) return { ...metric, baseline, items: [] };
  const percent = Math.round(stepFraction * 100);

  const itemOf = ({ parameter, low, high }: Tested<State>): TornadoItem => {
    const step = parameter.baseline * stepFraction;
    const pointAt = (
      direction: "low" | "high",
      { state, failure }: Outcome<State>
    ): PerturbationPoint => {
      const metricValue = state === null ? null : read(state);
      return {
        direction,
        parameterValue:
          parameter.baseline + (direction === "high" ? step : -step),
        metricValue,
        delta: metricValue === null ? null : metricValue - baseline,
        causesFailure: failure !== null,
        failureReason: failure,
      };
    };
    const points = {
      low: pointAt("low", low),
      high: pointAt("high", high),
    };

    // Runs across both sides, or from the baseline when one has no solution.
    const solved = [
      { x: points.low.parameterValue, y: points.low.metricValue },
      { x: parameter.baseline, y: baseline },
      { x: points.high.parameterValue, y: points.high.metricValue },
    ].flatMap(({ x, y }) => (y === null ? [] : [{ x, y }]));
    const [first] = solved;
    const last = solved[solved.length - 1];
    const marginalSlope =
      solved.length > 1 ? (last.y - first.y) / (last.x - first.x) : null;

    let marginalRateLabel = "No solution";
    if (marginalSlope !== null) {
      const rate = marginalSlope * parameter.rate.per;
      const decimals =
        Math.abs(rate) < 10 ? Math.max(1, metric.decimals) : metric.decimals;
      marginalRateLabel = roundsToZero(rate, decimals)
        ? "No change"
        : `${formatChange(rate, metric.unit, decimals)} per ${parameter.rate.label}`;
    }

    return {
      id: parameter.id,
      label: parameter.label,
      uncounted: parameter.uncounted ?? null,
      parameterUnit: parameter.unit,
      baselineParameter: parameter.baseline,
      parameterDecimals: parameter.decimals,
      stepLabel: `± ${formatFigure(step, parameter.decimals)}`,
      ...points,
      maxAbsDelta: Math.max(
        ...solved.map(({ y }) => Math.abs(y - baseline))
      ),
      marginalSlope,
      marginalRateLabel,
      status: low.failure || high.failure ? "infeasible" : "feasible",
      statusNote: [
        high.failure ? `+${percent}%: ${high.failure}` : null,
        low.failure ? `−${percent}%: ${low.failure}` : null,
      ]
        .filter(Boolean)
        .join(". "),
    };
  };

  return {
    ...metric,
    baseline,
    items: tested
      .map(itemOf)
      .sort(
        (a, b) =>
          b.maxAbsDelta - a.maxAbsDelta || a.label.localeCompare(b.label)
      ),
  };
}
