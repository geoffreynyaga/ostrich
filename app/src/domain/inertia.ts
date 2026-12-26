import type { Inertia } from "../api/flightStability";

/** Radii of gyration in roll, pitch and yaw, without dimensions. */
type Radii = readonly [roll: number, pitch: number, yaw: number];

const SINGLE_PROPELLER: Radii = [0.25, 0.38, 0.39];
const TWIN_PROPELLER: Radii = [0.34, 0.29, 0.44];

/**
 * Raymer, Aircraft Design: A Conceptual Approach, 6th ed., Table 16.1, p. 623.
 * Classes it does not list have no estimate here.
 */
const CLASS_RADII: Record<string, Radii> = {
  GA_Single: SINGLE_PROPELLER,
  GA_Twin: TWIN_PROPELLER,
  Twin_Turboprop: [0.22, 0.34, 0.38],
  Flying_Boat: [0.25, 0.32, 0.41],
  Jet_Trainer: [0.22, 0.14, 0.25],
  Jet_Fighter: [0.23, 0.38, 0.52],
};

/** Propeller classes whose radii follow from the number of engines. */
const BY_ENGINES = [
  "Homebuilt_Metal_or_Wood",
  "Homebuilt_Composite",
  "Agricultural",
];

/** Radii for a class, or what is missing to choose them. */
export function gyrationRadii(
  aircraftType: string,
  /** Null until it is confirmed. */
  engineCount: number | null
): Radii | "engines" | "class" {
  if (!BY_ENGINES.includes(aircraftType))
    return CLASS_RADII[aircraftType] ?? "class";
  if (engineCount === null) return "engines";
  if (engineCount === 1) return SINGLE_PROPELLER;
  return engineCount === 2 ? TWIN_PROPELLER : "class";
}

/**
 * Moments of inertia from the radii. Raymer, 6th ed., Eqs. 16.52 to 16.54,
 * p. 623. The product of inertia is left at zero, as p. 624 allows.
 */
export function classInertia(
  [roll, pitch, yaw]: Radii,
  massKg: number,
  spanM: number,
  lengthM: number
): Inertia {
  const about = (size: number, radius: number) =>
    (massKg * (size * radius) ** 2) / 4;
  return {
    rollKgM2: about(spanM, roll),
    pitchKgM2: about(lengthM, pitch),
    yawKgM2: about((spanM + lengthM) / 2, yaw),
    rollYawKgM2: 0,
  };
}
