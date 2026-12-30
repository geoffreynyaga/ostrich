import {
  cgRange,
  cgReading,
  type CgRange,
  type CgReading,
} from "./balanceLimits";
import {
  layoutConfirmed,
  reportedLoads,
  type BalanceLoads,
} from "./balanceLoads";
import { geometryOf, type Geometry } from "./designFields";
import type { EvaluationResult } from "./evaluate";
import { rotorMargins, type RotorMargin } from "./rotorMargins";
import type { Draft } from "./study";

export interface BalanceCheck extends BalanceLoads {
  geometry: Geometry;
  range: CgRange;
  reading: CgReading;
  rotors: RotorMargin[] | null;
}

/** The balance of a confirmed layout against its limits, or null before that. */
export function balanceCheck(
  draft: Draft,
  result: EvaluationResult
): BalanceCheck | null {
  const geometry = geometryOf(draft);
  if (!layoutConfirmed(draft) || !geometry.wing) return null;
  const { loads, cgs } = reportedLoads(draft, geometry, result);
  const range = cgRange(draft, geometry, loads[0]);
  return {
    geometry,
    loads,
    cgs,
    range,
    reading: cgReading(
      range,
      cgs.map((point) => point && point[0] * 1000)
    ),
    rotors: cgs.every(Boolean) ? rotorMargins(draft, loads) : null,
  };
}
