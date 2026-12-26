import {
  SensitivityAnalysisError,
  aviationSensitivityRequestSchema,
  type AviationSensitivityMetric,
  type AviationSensitivityRequest,
  type AviationSensitivityResult,
  type AviationWeightMethod,
  type BindingDiagnosis,
  type FeasibilityStatus,
  type RequirementCostCard,
  type SensitivityMetricSeries,
  type Uncounted,
} from "../api/sensitivity";
import type { MtowSizingRequest } from "../api/mtowSizing";
import type { SrefSizingRequest, SrefSizingResult } from "../api/srefDesign";
import {
  CONSTRAINT_KEYS,
  CONSTRAINT_LABELS,
  DEFAULT_SENSE_STATE,
  curveValueAt,
  evaluatePoint,
  type Feasibility,
} from "./srefFeasibility";
import {
  BAGGAGE_PER_PASSENGER_LB,
  PASSENGER_WEIGHT_LB,
} from "../domain/constants";
import { calculateMtowSizing } from "./mtowSizing";
import { calculateSref } from "./srefSizing";
import {
  addsOrSaves,
  formatFigure,
  roundsToZero,
  tornadoSeries,
  type Metric,
  type Outcome,
  type Parameter,
} from "./tornado";

/** The solver needs a chart range. It changes no weight, and no chart is drawn. */
const UNUSED_CHART_RANGE = [0, 1];

const WING_WEIGHT: Uncounted = {
  note: "wing weight not counted",
  reason:
    "Empty weight comes from takeoff weight alone, so a longer, heavier wing costs nothing here. The real saving is smaller, and can turn into a cost.",
};
const DRAG_WEIGHT: Uncounted = {
  note: "added weight not counted",
  reason:
    "Cutting drag can take heavier parts, such as retractable landing gear. Their weight is not counted.",
};
const ENGINE_WEIGHT: Uncounted = {
  note: "engine weight not counted",
  reason:
    "Empty weight comes from takeoff weight alone, so needing more power does not make the engine heavier here.",
};
const SPEED_FUEL: Uncounted = {
  note: "extra fuel not counted",
  reason:
    "Fuel is worked out at the same lift-to-drag ratio at every speed, so the extra drag of flying faster is left out. A heavier engine is not counted either.",
};

interface Inputs {
  mtow: MtowSizingRequest & { payloadLb: number };
  sref?: SrefSizingRequest;
}

interface State {
  takeoffWeightLb: number;
  fuelWeightLb: number;
  requiredPowerHp: number | null;
  wing: { result: SrefSizingResult; point: Feasibility } | null;
}

/** Maximum lift-to-drag of a parabolic polar, as `ldMaxAtom` works it out. */
const polarLdMax = (aspectRatio: number, cd0: number, oswald: number) =>
  Math.sqrt((Math.PI * aspectRatio * oswald) / cd0) / 2;

function evaluateState(
  { mtow, sref }: Inputs,
  method: AviationWeightMethod
): State {
  const solved = calculateMtowSizing(mtow);
  const takeoffWeightLb = solved[`${method}Intersect`]?.[0];
  const fuelFraction = solved.fuelFraction?.[method];
  const { cruiseFraction } = solved;
  if (
    takeoffWeightLb === undefined ||
    fuelFraction === undefined ||
    cruiseFraction === undefined
  )
    throw new SensitivityAnalysisError(
      "The takeoff weight method did not return a weight and a fuel share."
    );
  const weights = {
    takeoffWeightLb,
    fuelWeightLb: takeoffWeightLb * fuelFraction,
  };
  if (!sref) return { ...weights, requiredPowerHp: null, wing: null };

  const result = calculateSref({
    ...sref,
    weights: {
      ...sref.weights,
      design_weight_lb: takeoffWeightLb,
      cruise_fraction: cruiseFraction,
    },
  });
  const point = evaluatePoint(
    result.curves,
    result.stall_limit_wing_loading,
    DEFAULT_SENSE_STATE,
    sref.design_point.wing_loading_lb_per_ft2,
    sref.design_point.power_loading_lb_per_hp
  );
  return {
    ...weights,
    requiredPowerHp:
      point.ceilingWp === null ? null : takeoffWeightLb / point.ceilingWp,
    wing: { result, point },
  };
}

/** The limits one state breaks that another does not. */
function newFailures(state: State, baseline: State): string | null {
  const already = new Set(
    baseline.wing?.point.violations.map(({ key }) => key)
  );
  const labels = state.wing?.point.violations
    .filter(({ key }) => !already.has(key))
    .map(({ label }) => label);
  return labels?.length ? `${labels.join(" and ")} not met` : null;
}

interface AviationParameter extends Parameter {
  at: (value: number) => Inputs;
}

function parametersOf(
  { mtow, sref }: Inputs,
  polar: { cd0: number; oswald: number } | null,
  ldMax: number
): AviationParameter[] {
  const payloadLb =
    mtow.pax * (PASSENGER_WEIGHT_LB + BAGGAGE_PER_PASSENGER_LB) +
    mtow.payloadLb;
  const withDrag = (
    changes: Partial<SrefSizingRequest["aerodynamics"]>,
    nextLdMax: number,
    aspectRatio = mtow.aspectRatio
  ): Inputs => ({
    mtow: { ...mtow, aspectRatio, ldMax: nextLdMax },
    sref: sref && {
      ...sref,
      aerodynamics: {
        ...sref.aerodynamics,
        ...changes,
        induced_drag_factor_override: null,
        ld_max: nextLdMax,
      },
    },
  });

  const parameters: AviationParameter[] = [
    {
      id: "range",
      label: "Mission range",
      unit: "km",
      decimals: 0,
      baseline: mtow.range,
      rate: { per: 100, label: "100 km" },
      at: (range) => ({ mtow: { ...mtow, range }, sref }),
    },
    {
      id: "aspectRatio",
      label: "Aspect ratio",
      unit: "",
      decimals: 2,
      baseline: mtow.aspectRatio,
      rate: { per: 1, label: "1.0 of aspect ratio" },
      uncounted: WING_WEIGHT,
      // L/D max goes with the square root of aspect ratio on a parabolic polar.
      at: (value) =>
        withDrag(
          { aspect_ratio: value },
          ldMax * Math.sqrt(value / mtow.aspectRatio),
          value
        ),
    },
  ];
  // Nothing aboard leaves no share of it to vary.
  if (payloadLb > 0)
    parameters.push({
      id: "payload",
      label: "Payload weight",
      unit: "lb",
      decimals: 0,
      baseline: payloadLb,
      rate: { per: 1, label: "lb of payload" },
      // The solver adds people and cargo together, so all of it can be cargo.
      at: (value) => ({ mtow: { ...mtow, pax: 0, payloadLb: value }, sref }),
    });
  const { cruiseSpeedKnots } = mtow;
  if (cruiseSpeedKnots !== undefined)
    parameters.push({
      id: "cruiseSpeed",
      // Moving both keeps cruise below top speed.
      label: sref ? "Cruise and top speed" : "Cruise speed",
      unit: "kt",
      decimals: 0,
      baseline: cruiseSpeedKnots,
      rate: { per: 10, label: "10 kt" },
      uncounted: SPEED_FUEL,
      at: (value) => ({
        mtow: { ...mtow, cruiseSpeedKnots: value },
        sref: sref && {
          ...sref,
          requirements: {
            ...sref.requirements,
            vmax_knots:
              (sref.requirements.vmax_knots * value) / cruiseSpeedKnots,
          },
          weights: { ...sref.weights, cruise_speed_knots: value },
        },
      }),
    });
  if (polar)
    parameters.push({
      id: "cd0",
      label: "Zero-lift drag",
      unit: "",
      decimals: 4,
      baseline: polar.cd0,
      rate: { per: 0.001, label: "0.001 of drag coefficient" },
      uncounted: DRAG_WEIGHT,
      at: (cd0) => withDrag({ cd0 }, ldMax * Math.sqrt(polar.cd0 / cd0)),
    });
  else
    parameters.push({
      id: "ldMax",
      label: "Maximum lift-to-drag",
      unit: "",
      decimals: 1,
      baseline: ldMax,
      rate: { per: 1, label: "1.0 of lift-to-drag" },
      uncounted: DRAG_WEIGHT,
      at: (value) => ({ mtow: { ...mtow, ldMax: value }, sref }),
    });
  if (sref) {
    const require = (
      changes: Partial<SrefSizingRequest["requirements"]>
    ): Inputs => ({
      mtow,
      sref: { ...sref, requirements: { ...sref.requirements, ...changes } },
    });
    parameters.push(
      {
        id: "takeoffRun",
        label: "Takeoff run",
        unit: "ft",
        decimals: 0,
        baseline: sref.requirements.takeoff_run_ft,
        rate: { per: 100, label: "100 ft" },
        uncounted: ENGINE_WEIGHT,
        at: (value) => require({ takeoff_run_ft: value }),
      },
      {
        id: "climbRate",
        label: "Rate of climb",
        unit: "ft/min",
        decimals: 0,
        baseline: sref.requirements.rate_of_climb_fpm,
        rate: { per: 100, label: "100 ft/min" },
        uncounted: ENGINE_WEIGHT,
        at: (value) => require({ rate_of_climb_fpm: value }),
      }
    );
  }
  return parameters;
}

function diagnose(
  { wing, takeoffWeightLb }: State,
  sref: SrefSizingRequest | undefined
): BindingDiagnosis | null {
  if (!wing || !sref) return null;
  const { result, point } = wing;
  const {
    wing_loading_lb_per_ft2: wingLoading,
    power_loading_lb_per_hp: powerLoading,
  } = sref.design_point;
  const stallLimit = result.stall_limit_wing_loading;
  const powerHp = takeoffWeightLb / powerLoading;
  const statusOf = (spare: number): FeasibilityStatus =>
    spare < 0 ? "infeasible" : "feasible";

  const stallSpare = 1 - wingLoading / stallLimit;
  const margins = [
    {
      label: "Stall speed",
      spare: stallSpare,
      detail: `${formatFigure(wingLoading, 1)} lb/ft² of ${formatFigure(stallLimit, 1)} lb/ft² allowed`,
    },
    ...CONSTRAINT_KEYS.flatMap((key) => {
      const limit = curveValueAt(result.curves, key, wingLoading);
      if (!Number.isFinite(limit)) return [];
      return {
        label: CONSTRAINT_LABELS[key],
        spare: 1 - powerLoading / limit,
        detail: `${formatFigure(takeoffWeightLb / limit)} hp needed, ${formatFigure(powerHp)} hp at your design point`,
      };
    }),
  ].sort((a, b) => a.spare - b.spare);
  const [tightest] = margins;
  const common = {
    margins: margins.map(({ label, spare, detail }) => ({
      label,
      detail,
      status: statusOf(spare),
    })),
  };

  if (!point.feasible)
    return {
      ...common,
      headline: `${tightest.label}: not met`,
      bindingLimit: tightest.label,
      status: "infeasible",
    };
  if (point.bindingKey === null)
    return {
      ...common,
      headline: `${tightest.label} has the smallest margin`,
      bindingLimit: tightest.label,
      status: "feasible",
    };
  const label = CONSTRAINT_LABELS[point.bindingKey];
  return {
    ...common,
    headline: `${label} sets required power`,
    bindingLimit: label,
    status: "feasible",
  };
}

type Series = Record<
  AviationSensitivityMetric,
  SensitivityMetricSeries<AviationSensitivityMetric>
>;

/** Only requirements whose whole cost the sizing counts get a card. */
function costCardsOf(
  metrics: Series,
  baseline: State,
  onePassengerMore: Outcome<State>
): RequirementCostCard[] {
  const find = (metric: AviationSensitivityMetric, id: string) =>
    metrics[metric].items.find((item) => item.id === id);
  const cards: RequirementCostCard[] = [];

  const range = find("takeoffWeightLb", "range");
  if (range && range.marginalSlope !== null) {
    const fuel = find("fuelWeightLb", "range")?.marginalSlope;
    const power = find("requiredPowerHp", "range")?.marginalSlope;
    const parts = [
      typeof fuel === "number" ? `${formatFigure(fuel * 100)} lb of it is fuel` : null,
      typeof power === "number" && !roundsToZero(power * 100, 0)
        ? `required power ${power < 0 ? "falls" : "rises"} by ${formatFigure(Math.abs(power * 100))} hp`
        : null,
    ].filter(Boolean);
    cards.push({
      id: "range-cost",
      headline: `100 km more range ${addsOrSaves(range.marginalSlope * 100, "lb")}`,
      detail: parts.length ? parts.join(", ") : undefined,
      severity: range.high.causesFailure ? "limit" : "neutral",
    });
  }

  const payload = find("takeoffWeightLb", "payload");
  if (payload && payload.marginalSlope !== null)
    cards.push({
      id: "payload-cost",
      headline: `100 lb more payload ${addsOrSaves(payload.marginalSlope * 100, "lb")}`,
      severity: payload.high.causesFailure ? "limit" : "neutral",
    });

  const { state, failure } = onePassengerMore;
  if (state)
    cards.push({
      id: "passenger-cost",
      headline: `One more passenger ${addsOrSaves(state.takeoffWeightLb - baseline.takeoffWeightLb, "lb")}`,
      detail: `${PASSENGER_WEIGHT_LB + BAGGAGE_PER_PASSENGER_LB} lb with baggage`,
      severity: failure ? "limit" : "neutral",
    });
  return cards;
}

const METRICS: Metric<State, AviationSensitivityMetric>[] = [
  {
    id: "takeoffWeightLb",
    label: "Takeoff weight",
    unit: "lb",
    decimals: 0,
    read: (state) => state.takeoffWeightLb,
  },
  {
    id: "fuelWeightLb",
    label: "Fuel weight",
    unit: "lb",
    decimals: 0,
    read: (state) => state.fuelWeightLb,
  },
  {
    id: "requiredPowerHp",
    label: "Required power",
    unit: "hp",
    decimals: 0,
    read: (state) => state.requiredPowerHp,
  },
];

/**
 * What each requirement costs a crewed design. Every requirement is moved by
 * the step either way, one at a time, and the weight and wing sizing rerun.
 */
export function analyzeAviationSensitivity(
  request: AviationSensitivityRequest
): AviationSensitivityResult {
  const parsed = aviationSensitivityRequestSchema.safeParse(request);
  if (!parsed.success)
    throw new SensitivityAnalysisError(parsed.error.issues[0].message);
  const { sref, stepFraction } = parsed.data;
  const { method, cd0, oswaldEfficiency, ...mission } = parsed.data.mtow;

  const polar =
    cd0 !== undefined && oswaldEfficiency !== undefined
      ? { cd0, oswald: oswaldEfficiency }
      : null;
  const ldMax =
    mission.ldMax ??
    (polar && polarLdMax(mission.aspectRatio, polar.cd0, polar.oswald));
  if (ldMax === null)
    throw new SensitivityAnalysisError("Enter a maximum lift-to-drag ratio.");

  const inputs: Inputs = {
    mtow: {
      ...mission,
      ldMax,
      xAxisLimits: UNUSED_CHART_RANGE,
      yAxisLimits: UNUSED_CHART_RANGE,
    },
    sref,
  };
  const messageOf = (error: unknown) =>
    error instanceof Error ? error.message : "The design has no solution.";
  let baseline: State;
  try {
    baseline = evaluateState(inputs, method);
  } catch (error) {
    throw new SensitivityAnalysisError(messageOf(error));
  }

  const outcomeOf = (next: Inputs): Outcome<State> => {
    try {
      const state = evaluateState(next, method);
      return { state, failure: newFailures(state, baseline) };
    } catch (error) {
      return { state: null, failure: messageOf(error) };
    }
  };
  const tested = parametersOf(inputs, polar, ldMax).map(
    ({ at, ...parameter }) => ({
      parameter,
      low: outcomeOf(at(parameter.baseline * (1 - stepFraction))),
      high: outcomeOf(at(parameter.baseline * (1 + stepFraction))),
    })
  );
  const metrics = Object.fromEntries(
    METRICS.map((metric) => [
      metric.id,
      tornadoSeries(metric, baseline, tested, stepFraction),
    ])
  ) as Series;

  const { takeoffWeightLb, fuelWeightLb, requiredPowerHp } = baseline;
  return {
    baseline: { takeoffWeightLb, fuelWeightLb, requiredPowerHp },
    metrics,
    costCards: costCardsOf(
      metrics,
      baseline,
      outcomeOf({ ...inputs, mtow: { ...inputs.mtow, pax: mission.pax + 1 } })
    ),
    diagnosis: diagnose(baseline, sref),
  };
}
