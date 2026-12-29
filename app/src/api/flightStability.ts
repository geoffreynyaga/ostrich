import { z } from "zod";

import { aerodynamicsLabRequestSchema, type VlmSolution } from "./aerodynamicsLab";

const positive = z.number().finite().positive();

export const inertiaSchema = z
  .object({
    /** About the axis from nose to tail. */
    rollKgM2: positive,
    /** About the axis from wing tip to wing tip. */
    pitchKgM2: positive,
    /** About the vertical axis. */
    yawKgM2: positive,
    /** Product of roll and yaw, positive with mass low in the nose. */
    rollYawKgM2: z.number().finite(),
  })
  .refine(
    ({ rollKgM2, yawKgM2, rollYawKgM2 }) =>
      rollYawKgM2 ** 2 < rollKgM2 * yawKgM2,
    { message: "These moments of inertia do not belong to a real body." }
  );

export const elevatorInputSchema = z
  .object({
    surfaceId: z.string().trim().min(1),
    spanFraction: positive.max(1),
    /** Change of the surface's angle of attack per degree of elevator. */
    effectiveness: positive.max(1),
    /** Surfaces with the wing's section. Left out, the wing alone has it. */
    camberedIds: z.array(z.string().trim().min(1)).optional(),
    /** Pitching moment of the wing's section about its quarter chord. */
    sectionMoment: z.number().finite(),
    stallSpeedMps: positive,
    topSpeedMps: positive,
  })
  .refine(({ stallSpeedMps, topSpeedMps }) => stallSpeedMps < topSpeedMps, {
    message: "The top speed must be above the stall speed.",
  });

export const flightStabilityRequestSchema = z.object({
  /** The lattice at the cruise condition. Its angle of attack is found here. */
  aerodynamics: aerodynamicsLabRequestSchema
    .omit({ alphaDeg: true, comparison: true, controlSurface: true })
    .extend({ cgX: z.number().finite() }),
  massKg: positive,
  inertia: inertiaSchema,
  /** Drag coefficient without lift. */
  zeroLiftDrag: positive,
  elevator: elevatorInputSchema.optional(),
});

export type Inertia = z.output<typeof inertiaSchema>;
export type FlightStabilityRequest = z.input<typeof flightStabilityRequestSchema>;

export type MotionId =
  | "shortPeriod"
  | "phugoid"
  | "fastPitch"
  | "slowPitch"
  | "dutchRoll"
  | "rollSpiral"
  | "roll"
  | "spiral"
  | "yaw";

/** The aircraft at one moment, as changes from steady level flight. */
export interface FlightSample {
  timeS: number;
  alphaDeg: number;
  /** Nose up. */
  pitchDeg: number;
  /** Right wing down. */
  bankDeg: number;
  /** Wind from the right. */
  sideslipDeg: number;
  /** Nose right. */
  headingDeg: number;
  climbM: number;
}

export interface FlightMotion {
  id: MotionId;
  /** Null for a motion that does not swing. */
  periodS: number | null;
  dampingRatio: number | null;
  /** Undamped natural frequency of a swing. */
  frequencyRadS: number | null;
  grows: boolean;
  /** Time to double when it grows, or to halve. */
  halfOrDoubleS: number;
  history: FlightSample[];
}

export interface ElevatorPoint {
  speedMps: number;
  /** Trailing edge down is positive. */
  deflectionDeg: number;
}

export interface FlightStabilityResult {
  trim: { alphaDeg: number; cl: number; cd: number };
  solution: VlmSolution;
  pitchMotions: FlightMotion[];
  /** What follows a gust from below. */
  upGust: FlightSample[];
  /** Null without a fin. */
  sideways: { motions: FlightMotion[]; gust: FlightSample[] } | null;
  /** Null without a sized elevator. */
  elevator: ElevatorPoint[] | null;
}
