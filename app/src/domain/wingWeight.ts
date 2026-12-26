import { getAircraftCategoryMeta } from "../data/aircraftTypes";

export function isTransportOrBomber(aircraftType?: string): boolean {
  if (!aircraftType) return false;
  return getAircraftCategoryMeta(aircraftType).weightFamily === "transport_bomber";
}

export interface WingWeightInputs {
  aircraftType?: string;
  mtowLb: number;
  wingAreaFt2: number;
  fuelWeightLb: number;
  aspectRatio: number;
  taperRatio: number;
  thicknessToChord: number;
  sweepQuarterDeg: number;
  ultimateLoadFactor: number;
  /** Cruise dynamic pressure, lb/ft². */
  dynamicPressure: number;
}

/** Raymer, 6th ed., Eq. (15.46), or Eq. (15.25) for transports, in lb. */
export function raymerWingWeightLb(w: WingWeightInputs): number {
  const cosSweep = Math.cos((w.sweepQuarterDeg * Math.PI) / 180);
  const nzW = w.ultimateLoadFactor * w.mtowLb;
  if (isTransportOrBomber(w.aircraftType)) {
    const scsw = 0.25 * w.wingAreaFt2;
    return (
      0.0051 *
      nzW ** 0.557 *
      w.wingAreaFt2 ** 0.649 *
      w.aspectRatio ** 0.5 *
      w.thicknessToChord ** -0.4 *
      (1 + w.taperRatio) ** 0.1 *
      cosSweep ** -1 *
      scsw ** 0.1
    );
  }
  return (
    0.036 *
    w.wingAreaFt2 ** 0.758 *
    w.fuelWeightLb ** 0.0035 *
    (w.aspectRatio / cosSweep ** 2) ** 0.6 *
    w.dynamicPressure ** 0.006 *
    w.taperRatio ** 0.04 *
    ((100 * w.thicknessToChord) / cosSweep) ** -0.3 *
    nzW ** 0.49
  );
}

/**
 * The least ultimate load factor allowed: 1.5 times the limit of FAR 23.337,
 * or of FAR 25.337(b), whose 2.5 floor only applies above 50,000 lb.
 */
export const leastUltimateLoadFactor = (mtowLb: number): number =>
  1.5 * Math.min(3.8, Math.max(2.5, 2.1 + 24000 / (mtowLb + 10000)));
