import { z } from "zod";

export const aeroStationSchema = z.object({
  y: z.number().finite().nonnegative("Spanwise station must be 0 or greater."),
  x: z.number().finite("Leading-edge station must be finite."),
  chord: z.number().finite().positive("Chord must be greater than zero."),
  /** Dihedral of the panel ending here. The surface value when left out. */
  dihedralDeg: z.number().finite().gt(-85).lt(85).optional(),
});

export const aeroSurfaceInputSchema = z
  .object({
    id: z.string().trim().min(1),
    label: z.string().trim().min(1),
    role: z.enum(["wing", "tail", "foreplane"]),
    stations: z
      .array(aeroStationSchema)
      .min(2, "A lifting surface needs at least a root and tip station."),
    dihedralDeg: z.number().finite().gt(-85).lt(85),
    rootZ: z.number().finite(),
    incidenceDeg: z.number().finite().gt(-30).lt(30),
    twistDeg: z.number().finite().gt(-30).lt(30),
    zeroLiftAlphaDeg: z.number().finite().gt(-25).lt(25),
  })
  .refine(
    ({ stations }) => {
      for (let i = 1; i < stations.length; i++) {
        if (!(stations[i].y > stations[i - 1].y)) return false;
      }
      return stations[stations.length - 1].y > 0;
    },
    { message: "Surface stations must increase strictly from root to tip." }
  );

export const verticalTailInputSchema = z.object({
  areaM2: z.number().finite().positive(),
  /** From the moment reference aft to the quarter chord of the fin. */
  armM: z.number().finite(),
  aspectRatio: z.number().finite().positive(),
  /** From the moment reference up to the middle of the fin. Without it the fin adds no roll. */
  heightM: z.number().finite().optional(),
});

/** The part of a tail or foreplane that turns when the elevator moves. */
export const controlSurfaceInputSchema = z.object({
  surfaceId: z.string().trim().min(1),
  /** Outer end of the elevator over the half-span. It starts at the root. */
  spanFraction: z.number().finite().positive().max(1),
});

export const wingComparisonInputSchema = z.object({
  enabled: z.boolean().default(false),
  label: z.string().trim().min(1).default("Comparison wing"),
  twistDeltaDeg: z.number().finite().min(-20).max(20).default(0),
  sweepDeltaDeg: z.number().finite().min(-45).max(45).default(0),
  dihedralDeltaDeg: z.number().finite().min(-30).max(30).default(0),
  aspectRatioScale: z.number().finite().min(0.4).max(2.5).default(1),
  taperRatioOverride: z.number().finite().min(0.1).max(1.2).optional(),
  zeroLiftAlphaDeg: z.number().finite().min(-20).max(20).optional(),
});

export const aerodynamicsLabRequestSchema = z.object({
  surfaces: z
    .array(aeroSurfaceInputSchema)
    .min(1, "Provide at least one lifting surface."),
  referenceAreaM2: z.number().finite().positive().optional(),
  referenceSpanM: z.number().finite().positive().optional(),
  referenceMacM: z.number().finite().positive().optional(),
  alphaDeg: z.number().finite().min(-25).max(30),
  airspeedMps: z.number().finite().positive("Airspeed must be above zero."),
  altitudeM: z.number().finite().min(-500).max(25000),
  densityKgM3: z.number().finite().positive().optional(),
  /** Added to the twist and zero-lift angle the wing already carries. */
  twistDeg: z.number().finite().min(-25).max(25),
  sweepDeltaDeg: z.number().finite().min(-45).max(45).default(0),
  dihedralDeltaDeg: z.number().finite().min(-35).max(35).default(0),
  zeroLiftAlphaDeg: z.number().finite().min(-20).max(20),
  spanwisePanels: z.number().int().min(4).max(48).default(16),
  chordwisePanels: z.number().int().min(1).max(8).default(4),
  spacing: z.enum(["cosine", "uniform"]).default("cosine"),
  cgX: z.number().finite().optional(),
  /** Height of the moment reference. The wing root when left out. */
  cgZ: z.number().finite().optional(),
  wakeLengthSpans: z.number().finite().positive().max(4).default(0.85),
  verticalTail: verticalTailInputSchema.optional(),
  controlSurface: controlSurfaceInputSchema.optional(),
  comparison: wingComparisonInputSchema.optional(),
});

export type AeroStation = z.output<typeof aeroStationSchema>;
export type AeroSurfaceInput = z.input<typeof aeroSurfaceInputSchema>;
export type ResolvedAeroSurface = z.output<typeof aeroSurfaceInputSchema>;
export type VerticalTailInput = z.input<typeof verticalTailInputSchema>;
export type ControlSurfaceInput = z.input<typeof controlSurfaceInputSchema>;
export type WingComparisonInput = z.input<typeof wingComparisonInputSchema>;
export type AerodynamicsLabRequest = z.input<typeof aerodynamicsLabRequestSchema>;
export type ParsedAerodynamicsLabRequest = z.output<
  typeof aerodynamicsLabRequestSchema
>;

/** 3D point in aircraft frame: [x aft, y right, z up] in metres. */
export type AeroPoint = [number, number, number];

export interface VlmPanelOutput {
  id: string;
  surfaceId: string;
  side: "right" | "left";
  stripIndex: number;
  chordIndex: number;
  /** Quad corners: [innerLE, outerLE, outerTE, innerTE]. */
  corners: [AeroPoint, AeroPoint, AeroPoint, AeroPoint];
  /** Quarter-chord bound vortex endpoints [a, b]. */
  boundVortex: [AeroPoint, AeroPoint];
  /** Three-quarter-chord collocation control point. */
  controlPoint: AeroPoint;
  /** Local bound circulation Gamma in m²/s. */
  circulation: number;
  /** Local panel lift coefficient. */
  cl: number;
  /** Normalized loading in [0, 1] for color mapping. */
  normalizedLoading: number;
}

export interface VlmWakeLine {
  surfaceId: string;
  side: "right" | "left";
  points: AeroPoint[];
  /** Relative trailing vortex strength (signed). */
  strength: number;
  isTipVortex: boolean;
}

export interface VlmSpanStrip {
  surfaceId: string;
  /** Spanwise station on starboard half, metres. */
  y: number;
  /** Vertical height at control point, metres. */
  z: number;
  /** Leading edge x at strip control point, metres. */
  x: number;
  chord: number;
  width: number;
  /** Local section lift coefficient cl. */
  cl: number;
  /** Product cl * chord (m). */
  clChord: number;
  /** Lift per unit span (N/m). */
  newtonsPerMetre: number;
  /** Ideal elliptical lift per unit span for the same wing lift (N/m). */
  ellipticalNewtonsPerMetre: number;
}

export interface VlmStabilityDerivatives {
  /** Pitching moment coefficient about referenceX from the lift, without section camber moments. */
  cm: number;
  /** Lift-curve slope dCL/dalpha (1/rad). */
  clAlpha: number;
  /** Pitching moment slope dCm/dalpha (1/rad) about referenceX. */
  cmAlpha: number;
  /** Pitch-rate lift derivative dCL/dq_hat (1/rad). */
  clq: number;
  /** Pitch damping derivative dCm/dq_hat (1/rad) about referenceX. */
  cmq: number;
  /** Lift from the delay of the wing's downwash at the tail, dCL/d(alpha-dot MAC / 2V). */
  clAlphaDot: number;
  /** Pitching moment from the same delay. */
  cmAlphaDot: number;
  /** Lift per radian of incidence of the control surface's strips. Null when none is given. */
  clControl: number | null;
  cmControl: number | null;
  /** Sideforce due to sideslip dCY/dbeta (1/rad). Null without a fin. */
  cyBeta: number | null;
  /** Roll moment due to sideslip (dihedral effect) dCl/dbeta (1/rad). */
  clBeta: number;
  /** Yawing moment due to sideslip (weathercock stability) dCn/dbeta (1/rad). Null without a fin. */
  cnBeta: number | null;
  /** Rates of roll as pb/2V, right wing down. Null without a fin. */
  cyP: number | null;
  clP: number | null;
  cnP: number | null;
  /** Rates of yaw as rb/2V, nose right. Null without a fin. */
  cyR: number | null;
  clR: number | null;
  cnR: number | null;
  /** Longitudinal reference point x (m aft of wing root LE) used for moments. */
  referenceX: number;
}

export interface VlmSolution {
  cl: number;
  cdi: number;
  liftToInducedDrag: number;
  liftSlopePerRad: number;
  neutralX: number;
  spanEfficiency: number;
  liftN: number;
  inducedDragN: number;
  rootBendingNm: number;
  staticMargin: number | null;
  dynamicPressurePa: number;
  densityKgM3: number;
  referenceAreaM2: number;
  referenceSpanM: number;
  referenceMacM: number;
  aspectRatio: number;
  minPanelCl: number;
  maxPanelCl: number;
  panels: VlmPanelOutput[];
  strips: VlmSpanStrip[];
  wakeLines: VlmWakeLine[];
  stability: VlmStabilityDerivatives;
}

export interface VlmComparisonDelta {
  cl: number;
  cdi: number;
  liftToInducedDrag: number;
  liftSlopePerRad: number;
  neutralX: number;
  spanEfficiency: number;
  liftN: number;
  inducedDragN: number;
  rootBendingNm: number;
}

export interface AerodynamicsLabResult {
  baseline: VlmSolution;
  comparison: {
    label: string;
    solution: VlmSolution;
    deltas: VlmComparisonDelta;
  } | null;
}
