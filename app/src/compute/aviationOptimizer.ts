/**
 * Searches wing loading, aspect ratio, taper, power and airfoil together: a
 * Latin hypercube start, then differential evolution (DE/rand/1/bin).
 */

import {
  AviationOptimizerError,
  aviationOptimizerRequestSchema,
  DEFAULT_AVIATION_AIRFOILS,
  type AviationAirfoilEval,
  type AviationCandidate,
  type AviationConstraintMargins,
  type AviationDesignPoint,
  type AviationObjectiveMetrics,
  type AviationOptimizerRequest,
  type AviationOptimizerResult,
  type AviationSearchBounds,
  type ValidatedAviationOptimizerRequest,
} from "../api/aviationOptimizer";
import type { SrefCurvePoint } from "../api/srefDesign";
import { getEmptyWeightConstants } from "../data/aircraftTypes";
import {
  densityKgM3,
  dynamicViscosityPaS,
  speedOfSoundMps,
} from "../domain/atmosphere";
import {
  KNOT_TO_FPS,
  LIFT_OFF_SPEED_COEFFICIENT,
  M_PER_FT,
  SEA_LEVEL_DENSITY_SLUG_FT3,
  densityAt,
} from "../domain/constants";
import { airfoilName, airfoilSection } from "../domain/airfoil";
import {
  leastUltimateLoadFactor,
  raymerWingWeightLb,
} from "../domain/wingWeight";
import { cruiseSection } from "./cruiseSection";
import { calculateMtowSizing } from "./mtowSizing";
import { calculateSref } from "./srefSizing";
import { liftingLine } from "./wingAerodynamics";

/** Repeatable PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function reflect(value: number): number {
  let v = value;
  while (v < 0 || v > 1) {
    if (v < 0) v = -v;
    if (v > 1) v = 2 - v;
  }
  return v;
}

/** Raymer, 6th ed., Eq. (12.48), straight wings. */
const straightWingOswald = (aspectRatio: number): number =>
  1.78 * (1 - 0.045 * aspectRatio ** 0.68) - 0.64;

/** Inviscid span efficiency of an untwisted straight-tapered wing. */
function taperEfficiency(aspectRatio: number, taperRatio: number): number {
  const section = { twistDeg: 0, zeroLiftDeg: 0, slopeRad: 2 * Math.PI };
  const { cl, cdi } = liftingLine({
    span: aspectRatio,
    area: aspectRatio,
    alphaDeg: 5,
    terms: 12,
    stations: [
      { eta: 0, chord: 2 / (1 + taperRatio), ...section },
      { eta: 1, chord: (2 * taperRatio) / (1 + taperRatio), ...section },
    ],
  });
  return cl ** 2 / (Math.PI * aspectRatio * cdi);
}

/**
 * The confirmed span efficiency, moved by Raymer's aspect-ratio trend and the
 * lifting-line effect of taper. The current planform returns it unchanged.
 */
function oswaldFor(
  baseline: ValidatedAviationOptimizerRequest["baseline"],
  aspectRatio: number,
  taperRatio: number
): number {
  const aspect =
    straightWingOswald(aspectRatio) / straightWingOswald(baseline.aspectRatio);
  const taper =
    taperEfficiency(aspectRatio, taperRatio) /
    taperEfficiency(aspectRatio, baseline.taperRatio);
  return Math.min(1, baseline.oswaldEfficiency * aspect * taper);
}

/** Interpolate a constraint curve at a specific wing loading. */
function interpolateCurve(
  curves: SrefCurvePoint[],
  key: "wp_vmax" | "wp_takeoff" | "wp_climb" | "wp_ceiling",
  wingLoading: number
): number {
  if (curves.length === 0) return Number.NaN;
  if (wingLoading <= curves[0].wing_loading) return curves[0][key];
  const last = curves[curves.length - 1];
  if (wingLoading >= last.wing_loading) return last[key];
  const idx = curves.findIndex((pt) => pt.wing_loading >= wingLoading);
  const lo = curves[idx - 1];
  const hi = curves[idx];
  const span = hi.wing_loading - lo.wing_loading;
  const t = span === 0 ? 0 : (wingLoading - lo.wing_loading) / span;
  return lo[key] + t * (hi[key] - lo[key]);
}

const METHODS = ["raymer", "gudmundsson", "roskam", "sadraey"] as const;
type Method = (typeof METHODS)[number];

/** Fuel and useful load by each method, as on the Takeoff weight sheet. */
function sizeWeight(
  { mission, baseline }: ValidatedAviationOptimizerRequest,
  aspectRatio: number,
  ldMax: number
) {
  const sized = calculateMtowSizing({
    aircraft_type: mission.aircraftType,
    altitude: mission.altitudeFt,
    pax: mission.pax,
    crew: mission.crew,
    payloadLb: mission.payloadLb,
    range: mission.rangeKm,
    propellerEfficiency: baseline.propEfficiencyCruise,
    ldMax,
    aspectRatio,
    xAxisLimits: [3000, 6000],
  });
  return (method: Method) => {
    const fuelFraction = sized.fuelFraction![method];
    return {
      usefulLoadLb:
        sized[`${method}Intersect`]![0] *
        (1 - fuelFraction - sized.emptyWeightFraction![method]),
      fuelFraction,
      cruiseFraction: sized.cruiseFraction!,
    };
  };
}

const bestLiftToDrag = (cd0: number, oswald: number, aspectRatio: number) =>
  1 / (2 * Math.sqrt(cd0 / (Math.PI * oswald * aspectRatio)));

/** How far each quantity may move from the current design, either way. */
const REACH = 0.4;

/** Wing loading also covers the stall limit, past which nothing can pass. */
function resolveBounds({
  baseline: b,
  requirements,
}: ValidatedAviationOptimizerRequest): AviationSearchBounds {
  const stallLimit =
    0.5 *
    SEA_LEVEL_DENSITY_SLUG_FT3 *
    b.clMax *
    (requirements.stallSpeedKcas * KNOT_TO_FPS) ** 2;
  const around = (value: number): [number, number] => [
    (1 - REACH) * value,
    (1 + REACH) * value,
  ];
  const [taperLow, taperHigh] = around(b.taperRatio);
  return {
    wingLoading: [
      (1 - REACH) * Math.min(b.wingLoadingLbPerFt2, stallLimit),
      Math.max(b.wingLoadingLbPerFt2, stallLimit),
    ],
    aspectRatio: around(b.aspectRatio),
    taperRatio: [taperLow, Math.min(1, taperHigh)],
    powerToWeight: around(b.powerToWeightHpPerLb),
  };
}

const NO_WEIGHT = "No takeoff weight closes";
/** Rounds allowed for weight and wing area to agree, and how closely. */
const MAX_ROUNDS = 50;
const SETTLED_LB = 0.01;

interface EvaluatedPoint {
  design: AviationDesignPoint;
  metrics: AviationObjectiveMetrics | null;
  margins: AviationConstraintMargins | null;
  feasible: boolean;
  violations: string[];
  violationMagnitude: number;
}

/** What every trial shares, settled once from the current design. */
interface Reference {
  method: Method;
  airfoils: Map<string, AviationAirfoilEval>;
  section: AviationAirfoilEval;
  baselineDesign: AviationDesignPoint;
  /** Drag area of everything except the wing section, held fixed. */
  otherDragAreaFt2: number;
}

const cruisePressure = ({ mission }: ValidatedAviationOptimizerRequest) =>
  0.5 *
  densityAt(mission.altitudeFt) *
  (mission.cruiseSpeedKnots * KNOT_TO_FPS) ** 2;

/**
 * Finds the takeoff weight that carries its own structure and fuel. Empty
 * weight follows the class trend through the confirmed one, plus what the
 * wing's shape adds or saves against the current wing at the same weight.
 * Null when no weight closes.
 */
function closeWeight(
  req: ValidatedAviationOptimizerRequest,
  design: AviationDesignPoint,
  oswald: number,
  { method, airfoils, baselineDesign }: Reference,
  cd0At: (mtowLb: number) => number
) {
  const { mission, baseline } = req;
  const { a, c } = getEmptyWeightConstants(mission.aircraftType)!;
  const trend = (weight: number) => a * weight ** (1 + c);
  const offsetLb =
    baseline.emptyWeightFraction * baseline.mtowLb - trend(baseline.mtowLb);
  const dynamicPressure = cruisePressure(req);
  const wing = (shape: AviationDesignPoint, weight: number, fuelLb: number) =>
    raymerWingWeightLb({
      aircraftType: mission.aircraftType,
      mtowLb: weight,
      wingAreaFt2: weight / shape.wingLoadingLbPerFt2,
      fuelWeightLb: fuelLb,
      aspectRatio: shape.aspectRatio,
      taperRatio: shape.taperRatio,
      thicknessToChord: airfoils.get(shape.airfoil)!.thicknessToChord,
      sweepQuarterDeg: baseline.sweepQuarterChordDeg,
      ultimateLoadFactor: leastUltimateLoadFactor(weight),
      dynamicPressure,
    });

  let { mtowLb } = baseline;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const cd0 = cd0At(mtowLb);
    const ldMax = bestLiftToDrag(cd0, oswald, design.aspectRatio);
    const { usefulLoadLb, fuelFraction, cruiseFraction } = sizeWeight(
      req,
      design.aspectRatio,
      ldMax
    )(method);
    const fuelLb = fuelFraction * mtowLb;
    const wingWeightLb = wing(design, mtowLb, fuelLb);
    const emptyWeightFraction =
      (trend(mtowLb) +
        offsetLb +
        wingWeightLb -
        wing(baselineDesign, mtowLb, fuelLb)) /
      mtowLb;
    const share = 1 - fuelFraction - emptyWeightFraction;
    if (share <= 0) return null;
    const next = usefulLoadLb / share;
    if (Math.abs(next - mtowLb) < SETTLED_LB)
      return {
        mtowLb: next,
        emptyWeightFraction,
        fuelFraction,
        cruiseFraction,
        wingWeightLb,
        cd0,
        ldMax,
      };
    mtowLb = next;
  }
  return null;
}

const unsolved = (
  design: AviationDesignPoint,
  reason: string
): EvaluatedPoint => ({
  design,
  metrics: null,
  margins: null,
  feasible: false,
  violations: [reason],
  violationMagnitude: Infinity,
});

function evaluateDesign(
  req: ValidatedAviationOptimizerRequest,
  design: AviationDesignPoint,
  reference: Reference
): EvaluatedPoint {
  const { mission, requirements, baseline } = req;
  const section = reference.airfoils.get(design.airfoil)!;
  // Raymer, 6th ed., Eq. (12.15): a wing keeps 0.9 of its section's lift.
  const clMax =
    baseline.clMax + 0.9 * (section.clMax - reference.section.clMax);
  const oswald = oswaldFor(baseline, design.aspectRatio, design.taperRatio);

  // Weight sets the wing area, which dilutes the fixed drag area, which sets
  // the lift-to-drag ratio and so the weight again.
  let closed: ReturnType<typeof closeWeight>;
  try {
    closed = closeWeight(
      req,
      design,
      oswald,
      reference,
      (weight) =>
        section.cdCruise +
        (reference.otherDragAreaFt2 * design.wingLoadingLbPerFt2) / weight
    );
  } catch {
    return unsolved(design, NO_WEIGHT);
  }
  if (!closed) return unsolved(design, NO_WEIGHT);
  const {
    mtowLb,
    cd0,
    ldMax,
    cruiseFraction,
    emptyWeightFraction,
    fuelFraction,
    wingWeightLb,
  } = closed;

  const powerLoadingLbPerHp = 1 / design.powerToWeightHpPerLb;
  const clTakeoff = (2 * clMax) / LIFT_OFF_SPEED_COEFFICIENT ** 2;

  let srefResult;
  try {
    srefResult = calculateSref({
      atmosphere: {
        altitude_ft: mission.altitudeFt,
        service_ceiling_ft: mission.serviceCeilingFt,
      },
      requirements: {
        cl_max: clMax,
        stall_speed_kcas: requirements.stallSpeedKcas,
        vmax_knots: requirements.vmaxKnots,
        takeoff_run_ft: requirements.takeoffRunFt,
        rate_of_climb_fpm: requirements.rateOfClimbFpm,
        ceiling_rate_of_climb_fpm: requirements.ceilingRateOfClimbFpm,
      },
      aerodynamics: {
        cd0,
        aspect_ratio: design.aspectRatio,
        oswald_efficiency: oswald,
        induced_drag_factor_override: null,
        ld_max: ldMax,
        prop_efficiency_cruise: baseline.propEfficiencyCruise,
        prop_efficiency_climb: baseline.propEfficiencyClimb,
        prop_efficiency_takeoff: baseline.propEfficiencyTakeoff,
        cl_takeoff: clTakeoff,
        takeoff_speed_knots: requirements.takeoffSpeedKnots,
        takeoff_gear_drag: baseline.takeoffGearDrag,
        rolling_friction: baseline.rollingFriction,
      },
      weights: {
        design_weight_lb: mtowLb,
        taxi_fraction: baseline.taxiFraction,
        climb_fraction: baseline.climbFraction,
        cruise_fraction: cruiseFraction,
        cruise_speed_knots: mission.cruiseSpeedKnots,
      },
      design_point: {
        wing_loading_lb_per_ft2: design.wingLoadingLbPerFt2,
        power_loading_lb_per_hp: powerLoadingLbPerHp,
        engine_count: mission.engineCount,
      },
    });
  } catch {
    return unsolved(design, "Constraint curves have no answer");
  }

  const wpTakeoff = interpolateCurve(
    srefResult.curves,
    "wp_takeoff",
    design.wingLoadingLbPerFt2
  );
  const wpClimb = interpolateCurve(
    srefResult.curves,
    "wp_climb",
    design.wingLoadingLbPerFt2
  );
  const wpCeiling = interpolateCurve(
    srefResult.curves,
    "wp_ceiling",
    design.wingLoadingLbPerFt2
  );
  const wpVmax = interpolateCurve(
    srefResult.curves,
    "wp_vmax",
    design.wingLoadingLbPerFt2
  );

  // Positive margin means the constraint is satisfied.
  const stallMarginLbPerFt2 =
    srefResult.stall_limit_wing_loading - design.wingLoadingLbPerFt2;
  const takeoffMarginWp = wpTakeoff - powerLoadingLbPerHp;
  const climbMarginWp = wpClimb - powerLoadingLbPerHp;
  const ceilingMarginWp = wpCeiling - powerLoadingLbPerHp;
  const vmaxMarginWp = wpVmax - powerLoadingLbPerHp;

  const violations: string[] = [];
  let violationMagnitude = 0;

  if (stallMarginLbPerFt2 < -1e-6) {
    violations.push("Stall speed too high");
    violationMagnitude +=
      Math.abs(stallMarginLbPerFt2) /
      Math.max(srefResult.stall_limit_wing_loading, 1);
  }
  if (
    !Number.isFinite(wpTakeoff) ||
    wpTakeoff <= 0 ||
    takeoffMarginWp < -1e-6
  ) {
    violations.push("Takeoff run too long");
    violationMagnitude +=
      !Number.isFinite(wpTakeoff) || wpTakeoff <= 0
        ? Infinity
        : Math.abs(takeoffMarginWp) / Math.max(wpTakeoff, 1);
  }
  if (!Number.isFinite(wpClimb) || wpClimb <= 0 || climbMarginWp < -1e-6) {
    violations.push("Climb rate too low");
    violationMagnitude +=
      !Number.isFinite(wpClimb) || wpClimb <= 0
        ? Infinity
        : Math.abs(climbMarginWp) / Math.max(wpClimb, 1);
  }
  if (
    !Number.isFinite(wpCeiling) ||
    wpCeiling <= 0 ||
    ceilingMarginWp < -1e-6
  ) {
    violations.push("Service ceiling too low");
    violationMagnitude +=
      !Number.isFinite(wpCeiling) || wpCeiling <= 0
        ? Infinity
        : Math.abs(ceilingMarginWp) / Math.max(wpCeiling, 1);
  }
  if (!Number.isFinite(wpVmax) || wpVmax <= 0 || vmaxMarginWp < -1e-6) {
    violations.push("Top speed too low");
    violationMagnitude +=
      !Number.isFinite(wpVmax) || wpVmax <= 0
        ? Infinity
        : Math.abs(vmaxMarginWp) / Math.max(wpVmax, 1);
  }
  if (srefResult.sizing.cruise_cl > clMax) {
    violations.push("Cruise is below the stall speed");
    violationMagnitude += (srefResult.sizing.cruise_cl - clMax) / clMax;
  }

  const wingAreaFt2 = srefResult.sizing.wing_area_ft2;
  const wingspanFt = Math.sqrt(wingAreaFt2 * design.aspectRatio);
  const fuelWeightLb = mtowLb * fuelFraction;
  const stallSpeedKcas =
    Math.sqrt(
      (2 * design.wingLoadingLbPerFt2) / (SEA_LEVEL_DENSITY_SLUG_FT3 * clMax)
    ) / KNOT_TO_FPS;

  return {
    design,
    metrics: {
      mtowLb,
      emptyWeightFraction,
      fuelFraction,
      cruiseFraction,
      requiredPowerHp: srefResult.sizing.power_required_hp,
      fuelWeightLb,
      wingWeightLb,
      ldMax,
      wingspanFt,
      wingAreaFt2,
      cruiseCl: srefResult.sizing.cruise_cl,
      stallSpeedKcas,
      oswaldEfficiency: oswald,
      cd0,
      clMax,
    },
    margins: {
      stallMarginLbPerFt2,
      takeoffMarginWp,
      climbMarginWp,
      ceilingMarginWp,
      vmaxMarginWp,
    },
    feasible: violations.length === 0,
    violations,
    violationMagnitude,
  };
}

/** Whether `a` is at least as good on every objective and better on one. */
function dominates(
  a: AviationObjectiveMetrics,
  b: AviationObjectiveMetrics
): boolean {
  const diffs = [
    b.mtowLb - a.mtowLb,
    b.requiredPowerHp - a.requiredPowerHp,
    b.fuelWeightLb - a.fuelWeightLb,
    a.ldMax - b.ldMax,
    b.wingspanFt - a.wingspanFt,
  ];
  return diffs.every((d) => d >= -1e-9) && diffs.some((d) => d > 1e-6);
}

/** Latin hypercube sampling in [0, 1]^dims. */
function latinHypercube(
  count: number,
  dims: number,
  rng: () => number
): number[][] {
  const samples = Array.from({ length: count }, () => new Array<number>(dims));
  for (let d = 0; d < dims; d += 1) {
    const order = Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let i = 0; i < count; i += 1) {
      samples[i][d] = (order[i] + rng()) / count;
    }
  }
  return samples;
}

function decodePoint(
  unit: number[],
  bounds: AviationSearchBounds,
  airfoils: string[]
): AviationDesignPoint {
  const wingLoadingLbPerFt2 =
    bounds.wingLoading[0] +
    clamp(unit[0], 0, 1) * (bounds.wingLoading[1] - bounds.wingLoading[0]);
  const aspectRatio =
    bounds.aspectRatio[0] +
    clamp(unit[1], 0, 1) * (bounds.aspectRatio[1] - bounds.aspectRatio[0]);
  const taperRatio =
    bounds.taperRatio[0] +
    clamp(unit[2], 0, 1) * (bounds.taperRatio[1] - bounds.taperRatio[0]);
  const powerToWeightHpPerLb =
    bounds.powerToWeight[0] +
    clamp(unit[3], 0, 1) * (bounds.powerToWeight[1] - bounds.powerToWeight[0]);
  const airfoilIdx = Math.min(
    airfoils.length - 1,
    Math.floor(clamp(unit[4], 0, 0.999999) * airfoils.length)
  );
  return {
    wingLoadingLbPerFt2,
    aspectRatio,
    taperRatio,
    powerToWeightHpPerLb,
    powerLoadingLbPerHp: 1 / powerToWeightHpPerLb,
    airfoil: airfoils[airfoilIdx],
  };
}

/** Step length, crossover share and members per variable, as in Storn and Price. */
const STEP = 0.5;
const CROSSOVER = 0.9;
const MEMBERS_PER_VARIABLE = 5;
/** Wing loading, aspect ratio, taper, power and airfoil. */
const VARIABLES = 5;

/** Looks for lighter, less powerful or shorter designs that meet every limit. */
export function optimizeAviationDesign(
  rawRequest: AviationOptimizerRequest
): AviationOptimizerResult {
  const parsed = aviationOptimizerRequestSchema.safeParse(rawRequest);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AviationOptimizerError(
      issue?.message ?? "Check the optimizer inputs and try again."
    );
  }
  const req = parsed.data;
  const { baseline, mission } = req;
  const rng = mulberry32(req.seed);

  let sized: ReturnType<typeof sizeWeight>;
  try {
    sized = sizeWeight(
      req,
      baseline.aspectRatio,
      bestLiftToDrag(
        baseline.cd0,
        baseline.oswaldEfficiency,
        baseline.aspectRatio
      )
    );
  } catch {
    throw new AviationOptimizerError(
      "This mission has no takeoff weight that closes. Review it on Takeoff weight."
    );
  }
  const offset = (method: Method) =>
    Math.abs(sized(method).fuelFraction - baseline.fuelFraction);
  const method = METHODS.reduce((best, next) =>
    offset(next) < offset(best) ? next : best
  );
  const current = sized(method);
  const areaFt2 = baseline.mtowLb / baseline.wingLoadingLbPerFt2;

  const density = densityAt(mission.altitudeFt);
  const speedFps = mission.cruiseSpeedKnots * KNOT_TO_FPS;
  const altitudeM = mission.altitudeFt * M_PER_FT;
  const speedMps = speedFps * M_PER_FT;
  const meanChordM = Math.sqrt(areaFt2 / baseline.aspectRatio) * M_PER_FT;
  const midCruiseShare =
    (baseline.taxiFraction *
      baseline.climbFraction *
      (1 + current.cruiseFraction)) /
    2;
  const flow = {
    reynolds:
      (densityKgM3(altitudeM) * speedMps * meanChordM) /
      dynamicViscosityPaS(altitudeM),
    mach: speedMps / speedOfSoundMps(altitudeM),
    cruiseCl:
      (midCruiseShare * baseline.wingLoadingLbPerFt2) /
      (0.5 * density * speedFps ** 2),
  };
  const baseSection = airfoilSection(baseline.airfoil).designation;
  const section = cruiseSection(baseSection, flow);
  if (!section)
    throw new AviationOptimizerError(
      `${airfoilName(baseSection)} cannot hold the cruise lift. Choose another section on Wing and airfoil.`
    );
  if (section.cdCruise >= baseline.cd0)
    throw new AviationOptimizerError(
      "The zero-lift drag is less than the wing section's own drag. Review it on Wing area."
    );
  const airfoilMap = new Map([[baseSection, section]]);
  if (req.varyAirfoil)
    for (const candidate of req.airfoilCandidates ??
      DEFAULT_AVIATION_AIRFOILS) {
      const { designation } = airfoilSection(candidate);
      const found =
        airfoilMap.get(designation) ?? cruiseSection(designation, flow);
      if (found) airfoilMap.set(designation, found);
    }
  const airfoils = [...airfoilMap.keys()];
  const baselineDesign: AviationDesignPoint = {
    wingLoadingLbPerFt2: baseline.wingLoadingLbPerFt2,
    aspectRatio: baseline.aspectRatio,
    taperRatio: baseline.taperRatio,
    powerToWeightHpPerLb: baseline.powerToWeightHpPerLb,
    powerLoadingLbPerHp: 1 / baseline.powerToWeightHpPerLb,
    airfoil: baseSection,
  };
  const reference: Reference = {
    method,
    airfoils: airfoilMap,
    section,
    baselineDesign,
    otherDragAreaFt2: (baseline.cd0 - section.cdCruise) * areaFt2,
  };
  const baselineEval = evaluateDesign(req, baselineDesign, reference);
  if (!baselineEval.metrics || !baselineEval.margins)
    throw new AviationOptimizerError(
      "The current design could not be evaluated. Review it on Wing area."
    );
  const baselineMetrics = baselineEval.metrics;

  const bounds = resolveBounds(req);
  const refused: Record<string, number> = {};
  const feasibleRaw: {
    index: number;
    design: AviationDesignPoint;
    metrics: AviationObjectiveMetrics;
    margins: AviationConstraintMargins;
  }[] = [];

  interface PopMember {
    unit: number[];
    eval: EvaluatedPoint;
    focusWeight: number[];
  }

  const budget = req.evaluations;
  const popSize = Math.min(budget, MEMBERS_PER_VARIABLE * VARIABLES);
  const lhsPoints = latinHypercube(popSize, VARIABLES, rng);

  const population: PopMember[] = [];
  let tried = 0;

  const recordTrial = (ev: EvaluatedPoint) => {
    tried += 1;
    if (!ev.feasible || !ev.metrics || !ev.margins) {
      const reason = ev.violations[0] ?? "Infeasible design";
      refused[reason] = (refused[reason] ?? 0) + 1;
      return;
    }
    feasibleRaw.push({
      index: tried,
      design: ev.design,
      metrics: ev.metrics,
      margins: ev.margins,
    });
  };

  for (let i = 0; i < popSize; i += 1) {
    const unit = lhsPoints[i];
    const design = decodePoint(unit, bounds, airfoils);
    const ev = evaluateDesign(req, design, reference);
    recordTrial(ev);
    population.push({
      unit,
      eval: ev,
      // Each member favours its own mix of objectives, to spread them out.
      focusWeight: [rng(), rng(), rng(), rng()],
    });
  }

  const focusedScore = (
    m: AviationObjectiveMetrics,
    [weight, power, glide, span]: number[]
  ) =>
    weight * Math.log(baselineMetrics.mtowLb / m.mtowLb) +
    power * Math.log(baselineMetrics.requiredPowerHp / m.requiredPowerHp) +
    glide * Math.log(m.ldMax / baselineMetrics.ldMax) +
    span * Math.log(baselineMetrics.wingspanFt / m.wingspanFt);

  const pickDistinct = (exclude: number[]): number => {
    let idx = Math.floor(rng() * population.length);
    while (exclude.includes(idx)) idx = (idx + 1) % population.length;
    return idx;
  };

  let target = 0;
  while (tried < budget) {
    const a = pickDistinct([target]);
    const b = pickDistinct([target, a]);
    const c = pickDistinct([target, a, b]);
    const forced = Math.floor(rng() * VARIABLES);
    const nextUnit = population[target].unit.map((own, d) => {
      if (rng() < CROSSOVER || d === forced) {
        return reflect(
          population[a].unit[d] +
            STEP * (population[b].unit[d] - population[c].unit[d])
        );
      }
      return own;
    });

    const design = decodePoint(nextUnit, bounds, airfoils);
    const trialEval = evaluateDesign(req, design, reference);
    recordTrial(trialEval);

    const incumbent = population[target];
    let replace = false;
    if (trialEval.feasible && !incumbent.eval.feasible) {
      replace = true;
    } else if (!trialEval.feasible && !incumbent.eval.feasible) {
      replace =
        trialEval.violationMagnitude < incumbent.eval.violationMagnitude;
    } else if (
      trialEval.feasible &&
      incumbent.eval.feasible &&
      trialEval.metrics &&
      incumbent.eval.metrics
    ) {
      if (dominates(trialEval.metrics, incumbent.eval.metrics)) {
        replace = true;
      } else if (!dominates(incumbent.eval.metrics, trialEval.metrics)) {
        replace =
          focusedScore(trialEval.metrics, incumbent.focusWeight) >=
          focusedScore(incumbent.eval.metrics, incumbent.focusWeight);
      }
    }

    if (replace) {
      population[target] = {
        ...incumbent,
        unit: nextUnit,
        eval: trialEval,
      };
    }

    target = (target + 1) % population.length;
  }

  const dominatedIndices = new Set<number>();
  for (let i = 0; i < feasibleRaw.length; i += 1) {
    for (let j = 0; j < feasibleRaw.length; j += 1) {
      if (i === j) continue;
      if (dominates(feasibleRaw[j].metrics, feasibleRaw[i].metrics)) {
        dominatedIndices.add(i);
        break;
      }
    }
  }

  const candidates: AviationCandidate[] = feasibleRaw.map((item, idx) => ({
    id: `opt-${item.index}`,
    index: item.index,
    design: item.design,
    metrics: item.metrics,
    margins: item.margins,
    isPareto: !dominatedIndices.has(idx),
  }));

  const pareto = candidates
    .filter((c) => c.isPareto)
    .sort((a, b) => a.metrics.mtowLb - b.metrics.mtowLb);

  return {
    bounds,
    baseline: {
      design: baselineDesign,
      metrics: baselineMetrics,
      margins: baselineEval.margins,
      feasible: baselineEval.feasible,
      violations: baselineEval.violations,
    },
    candidates,
    pareto,
    refused,
    tried,
    feasibleCount: candidates.length,
    airfoilEvaluations: [...airfoilMap.values()],
  };
}
