import { z } from "zod";

import { getEmptyWeightConstants } from "../data/aircraftTypes";
import { CLARK_Y, isAirfoil } from "../domain/airfoil";
import { MAX_ISA_ALTITUDE_FT } from "../domain/constants";

const finite = (label: string) =>
  z.number().refine(Number.isFinite, `${label} must be a finite number.`);
const positive = (label: string) =>
  finite(label).refine((v) => v > 0, `${label} must be greater than zero.`);
const nonNegative = (label: string) =>
  finite(label).refine((v) => v >= 0, `${label} cannot be negative.`);
const fraction = (label: string) =>
  positive(label).refine((v) => v <= 1, `${label} must be at most 1.`);

export const DEFAULT_AVIATION_AIRFOILS = [
  CLARK_Y,
  "4412",
  "2412",
  "23012",
  "2415",
  "4415",
  "0012",
] as const;

export const aviationOptimizerRequestSchema = z.object({
  mission: z.object({
    aircraftType: z
      .string()
      .refine((v) => getEmptyWeightConstants(v) !== null, {
        message: "Select a supported aircraft category.",
      }),
    pax: finite("Passenger count").refine(
      (v) => Number.isInteger(v) && v >= 0,
      "Passenger count must be a whole number of 0 or more."
    ),
    crew: finite("Crew count").refine(
      (v) => Number.isInteger(v) && v >= 1,
      "At least one crew member is required."
    ),
    payloadLb: nonNegative("Cargo payload").default(0),
    rangeKm: positive("Design range"),
    altitudeFt: nonNegative("Cruise altitude").refine(
      (v) => v <= MAX_ISA_ALTITUDE_FT,
      "Cruise altitude exceeds the ISA model range."
    ),
    serviceCeilingFt: positive("Service ceiling").refine(
      (v) => v <= MAX_ISA_ALTITUDE_FT,
      "Service ceiling exceeds the ISA model range."
    ),
    cruiseSpeedKnots: positive("Cruise speed"),
    engineCount: finite("Engine count").refine(
      (v) => Number.isInteger(v) && v >= 1,
      "At least one engine is required for powered optimization."
    ),
  }),
  requirements: z.object({
    stallSpeedKcas: positive("Stall speed"),
    vmaxKnots: positive("Maximum speed"),
    takeoffRunFt: positive("Takeoff run"),
    takeoffSpeedKnots: positive("Takeoff speed"),
    rateOfClimbFpm: positive("Rate of climb"),
    ceilingRateOfClimbFpm: positive("Ceiling rate of climb"),
  }),
  baseline: z.object({
    /** The confirmed weight split picks the sizing method to follow. */
    mtowLb: positive("Takeoff weight"),
    emptyWeightFraction: fraction("Empty weight fraction"),
    fuelFraction: fraction("Fuel fraction"),
    wingLoadingLbPerFt2: positive("Wing loading"),
    aspectRatio: positive("Aspect ratio"),
    taperRatio: positive("Taper ratio").refine(
      (v) => v <= 1,
      "Taper ratio must be at most 1."
    ),
    sweepQuarterChordDeg: finite("Wing sweep").refine(
      (v) => Math.abs(v) < 90,
      "Wing sweep must be under 90°."
    ),
    powerToWeightHpPerLb: positive("Power-to-weight ratio"),
    airfoil: z
      .string()
      .trim()
      .refine(isAirfoil, "Choose Clark Y or a NACA 4- or 5-digit section."),
    clMax: positive("Maximum lift coefficient"),
    cd0: positive("Zero-lift drag coefficient"),
    oswaldEfficiency: fraction("Oswald efficiency"),
    propEfficiencyCruise: fraction("Cruise propeller efficiency"),
    propEfficiencyClimb: fraction("Climb propeller efficiency"),
    propEfficiencyTakeoff: fraction("Takeoff propeller efficiency"),
    takeoffGearDrag: nonNegative("Takeoff gear drag"),
    rollingFriction: positive("Rolling friction"),
    taxiFraction: fraction("Taxi weight fraction"),
    climbFraction: fraction("Climb weight fraction"),
  }),
  airfoilCandidates: z
    .array(
      z
        .string()
        .trim()
        .refine(
          isAirfoil,
          "Airfoil candidates must be Clark Y or NACA 4- or 5-digit."
        )
    )
    .min(1)
    .optional(),
  /** Off keeps the wing's own section on every design. */
  varyAirfoil: z.boolean().default(true),
  evaluations: finite("Evaluations")
    .refine(
      (v) => Number.isInteger(v) && v >= 20 && v <= 600,
      "Evaluations must be a whole number between 20 and 600."
    )
    .default(160),
  seed: finite("Seed")
    .refine((v) => Number.isInteger(v) && v >= 0, "Seed must be 0 or more.")
    .default(42),
});

export type AviationOptimizerRequest = z.input<
  typeof aviationOptimizerRequestSchema
>;
export type ValidatedAviationOptimizerRequest = z.output<
  typeof aviationOptimizerRequestSchema
>;

export interface AviationDesignPoint {
  wingLoadingLbPerFt2: number;
  aspectRatio: number;
  taperRatio: number;
  powerToWeightHpPerLb: number;
  powerLoadingLbPerHp: number;
  airfoil: string;
}

export interface AviationObjectiveMetrics {
  mtowLb: number;
  emptyWeightFraction: number;
  fuelFraction: number;
  cruiseFraction: number;
  requiredPowerHp: number;
  fuelWeightLb: number;
  wingWeightLb: number;
  ldMax: number;
  wingspanFt: number;
  wingAreaFt2: number;
  cruiseCl: number;
  stallSpeedKcas: number;
  oswaldEfficiency: number;
  cd0: number;
  clMax: number;
}

export interface AviationConstraintMargins {
  /** Positive means feasible (margin remaining). */
  stallMarginLbPerFt2: number;
  takeoffMarginWp: number;
  climbMarginWp: number;
  ceilingMarginWp: number;
  vmaxMarginWp: number;
}

export interface AviationCandidate {
  id: string;
  index: number;
  design: AviationDesignPoint;
  metrics: AviationObjectiveMetrics;
  margins: AviationConstraintMargins;
  isPareto: boolean;
}

export interface AviationAirfoilEval {
  designation: string;
  /** Section drag coefficient at the current design's cruise lift. */
  cdCruise: number;
  clMax: number;
  thicknessToChord: number;
}

export interface AviationSearchBounds {
  wingLoading: [low: number, high: number];
  aspectRatio: [low: number, high: number];
  taperRatio: [low: number, high: number];
  powerToWeight: [low: number, high: number];
}

export interface AviationOptimizerResult {
  bounds: AviationSearchBounds;
  baseline: {
    design: AviationDesignPoint;
    metrics: AviationObjectiveMetrics;
    margins: AviationConstraintMargins;
    feasible: boolean;
    violations: string[];
  };
  candidates: AviationCandidate[];
  /** The non-dominated designs, lightest first. */
  pareto: AviationCandidate[];
  refused: Record<string, number>;
  tried: number;
  feasibleCount: number;
  airfoilEvaluations: AviationAirfoilEval[];
}

export class AviationOptimizerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AviationOptimizerError";
  }
}
