import {
  cgRange,
  cgReading,
  type CgRange,
  type CgReading,
} from "./balanceLimits";
import { geometryOf, type Geometry } from "./designFields";
import { balance, equipment, setupId, type Part } from "./equipment";
import type { EvaluationResult } from "./evaluate";
import type { Point } from "./mesh";
import { rotorMargins, type RotorMargin } from "./rotorMargins";
import { roughMasses, type Starts } from "./starts";
import type { Draft } from "./study";

export interface BalanceCheck {
  geometry: Geometry;
  /** The parts at launch and at landing. */
  loads: Part[][];
  cgs: (Point | null)[];
  range: CgRange;
  reading: CgReading;
  rotors: RotorMargin[] | null;
}

/** The balance of a confirmed layout against its limits, or null before that. */
export function balanceCheck(
  draft: Draft,
  result: EvaluationResult,
  starts: Starts
): BalanceCheck | null {
  const geometry = geometryOf(draft);
  if (draft.choices.equipmentSetup !== setupId(draft) || !geometry.wing)
    return null;
  const loads = [false, true].map((landing) =>
    equipment(
      draft,
      geometry,
      result.status === "ok" ? result : null,
      landing,
      starts.preview,
      roughMasses(starts)
    )
  );
  const cgs = loads.map(balance);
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
    rotors: rotorMargins(draft, loads),
  };
}
