import { z } from "zod";

import { getEmptyWeightConstants } from "../data/aircraftTypes";
import { srefSizingRequestSchema } from "../compute/srefSizing";

export type SensitivityStepFraction = 0.05 | 0.1 | 0.2;

export type FeasibilityStatus = "feasible" | "infeasible";

export interface PerturbationPoint {
  direction: "low" | "high";
  /** Perturbed requirement value. */
  parameterValue: number;
  /** Resulting metric value, or null when the design has no solution. */
  metricValue: number | null;
  /** Signed difference from the baseline, or null. */
  delta: number | null;
  /** Fails something the baseline does not. */
  causesFailure: boolean;
  failureReason: string | null;
}

/** One side of a trade that the sizing leaves out. */
export interface Uncounted {
  /** What is left out, e.g. "wing weight not counted". */
  note: string;
  /** Why, for the tooltip. */
  reason: string;
}

export interface TornadoItem {
  id: string;
  label: string;
  /** Null when the sizing counts both what a change gains and what it costs. */
  uncounted: Uncounted | null;
  /** Parameter unit, or "" for a ratio. */
  parameterUnit: string;
  baselineParameter: number;
  parameterDecimals: number;
  /** The change tested, in `parameterUnit`, e.g. "± 120". */
  stepLabel: string;
  low: PerturbationPoint;
  high: PerturbationPoint;
  /** Largest absolute metric change across both directions, for sorting. */
  maxAbsDelta: number;
  /** Finite-difference slope d(metric)/d(parameter), or null. */
  marginalSlope: number | null;
  /** The slope in words, e.g. "+12.4 lb per 100 km". */
  marginalRateLabel: string;
  status: FeasibilityStatus;
  /** Which limit each failing direction breaks, or "". */
  statusNote: string;
}

export interface RequirementCostCard {
  id: string;
  /** The answer, as a statement. */
  headline: string;
  /** Only for a second figure the headline does not give. */
  detail?: string;
  severity: "neutral" | "limit";
}

export interface BindingMargin {
  label: string;
  status: FeasibilityStatus;
  detail: string;
}

export interface BindingDiagnosis {
  headline: string;
  /** The constraint that binds or fails. */
  bindingLimit: string;
  status: FeasibilityStatus;
  /** Checked limits, failing first, then from least margin to most. */
  margins: BindingMargin[];
}

export interface SensitivityMetricSeries<M extends string = string> {
  id: M;
  label: string;
  unit: string;
  decimals: number;
  /** Null when the metric cannot be calculated, and `items` is then empty. */
  baseline: number | null;
  /** Largest effect first. */
  items: TornadoItem[];
}

export type AviationSensitivityMetric =
  | "takeoffWeightLb"
  | "fuelWeightLb"
  | "requiredPowerHp";

export type AviationWeightMethod =
  | "raymer"
  | "gudmundsson"
  | "roskam"
  | "sadraey";

const finiteNum = z.number().refine(Number.isFinite, "Enter a finite number.");

export const aviationMtowBaselineSchema = z.object({
  aircraft_type: z
    .string()
    .refine((value) => getEmptyWeightConstants(value) !== null, {
      message: "Select a supported aircraft category.",
    }),
  altitude: finiteNum.refine((v) => v >= 0, {
    message: "Altitude cannot be negative.",
  }),
  pax: finiteNum.refine((v) => Number.isInteger(v) && v >= 0, {
    message: "Passenger count cannot be negative.",
  }),
  crew: finiteNum.refine((v) => Number.isInteger(v) && v >= 1, {
    message: "At least one crew member is required.",
  }),
  payloadLb: finiteNum.refine((v) => v >= 0, {
    message: "Payload cannot be negative.",
  }),
  range: finiteNum.refine((v) => v > 0, {
    message: "Design range must be greater than 0 km.",
  }),
  propellerEfficiency: finiteNum.refine((v) => v > 0 && v <= 1, {
    message: "Propeller efficiency must be greater than 0 and no more than 1.",
  }),
  cruiseSpeedKnots: finiteNum
    .refine((v) => v > 0, {
      message: "Cruise speed must be greater than 0 kt.",
    })
    .optional(),
  sfc: finiteNum
    .refine((v) => v > 0, {
      message: "Specific fuel consumption must be greater than 0.",
    })
    .optional(),
  ldMax: finiteNum
    .refine((v) => v > 0, {
      message: "Maximum lift-to-drag ratio must be greater than zero.",
    })
    .optional(),
  aspectRatio: finiteNum.refine((v) => v > 0, {
    message: "Aspect ratio must be greater than 0.",
  }),
  cd0: finiteNum
    .refine((v) => v > 0, {
      message: "Zero-lift drag coefficient must be greater than zero.",
    })
    .optional(),
  oswaldEfficiency: finiteNum
    .refine((v) => v > 0 && v <= 1, {
      message: "Oswald efficiency must be between 0 and 1.",
    })
    .optional(),
  method: z.enum(["raymer", "gudmundsson", "roskam", "sadraey"]),
}).refine(
  ({ ldMax, cd0, oswaldEfficiency }) =>
    ldMax !== undefined ||
    (cd0 !== undefined && oswaldEfficiency !== undefined),
  {
    message:
      "Enter a maximum lift-to-drag ratio, or zero-lift drag with Oswald efficiency.",
  }
);

export const aviationSensitivityRequestSchema = z.object({
  mtow: aviationMtowBaselineSchema,
  sref: srefSizingRequestSchema.optional(),
  stepFraction: finiteNum.refine((v) => v > 0 && v < 1, {
    message: "The step must be between 0% and 100%.",
  }),
});

export type AviationSensitivityRequest = z.infer<
  typeof aviationSensitivityRequestSchema
>;

export interface AviationSensitivityResult {
  baseline: {
    takeoffWeightLb: number;
    fuelWeightLb: number;
    /** Null until Wing area is confirmed. */
    requiredPowerHp: number | null;
  };
  metrics: Record<
    AviationSensitivityMetric,
    SensitivityMetricSeries<AviationSensitivityMetric>
  >;
  costCards: RequirementCostCard[];
  /** Null until Wing area is confirmed, because nothing is checked before. */
  diagnosis: BindingDiagnosis | null;
}

export class SensitivityAnalysisError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SensitivityAnalysisError";
  }
}
