import { geometryOf, type Geometry } from "./designFields";
import { balance, equipment, setupId, type Part } from "./equipment";
import type { EvaluationResult } from "./evaluate";
import type { Point } from "./mesh";
import { roughMasses, type Starts } from "./starts";
import type { Draft } from "./study";

export interface BalanceLoads {
  /** The parts at launch, then at landing. */
  loads: Part[][];
  /** The balance point of each load, or null while it cannot be reported. */
  cgs: (Point | null)[];
}

const solved = (result: EvaluationResult) =>
  result.status === "ok" ? result : null;

const launchAndLanding = (partsAt: (landing: boolean) => Part[]) =>
  [false, true].map(partsAt);

/** Whether the layout was confirmed for the parts that are chosen now. */
export const layoutConfirmed = (draft: Draft) =>
  draft.choices.equipmentSetup === setupId(draft);

/** The loads to draw. Estimated dimensions, places and sizes fill the gaps. */
export function drawnLoads(
  draft: Draft,
  result: EvaluationResult,
  starts: Starts
): Part[][] {
  const { preview } = starts;
  const geometry = geometryOf(preview);
  const rough = roughMasses(starts);
  return launchAndLanding((landing) =>
    equipment(draft, geometry, solved(result), landing, preview, rough)
  );
}

/** The loads to report and check, from the geometry and entries of the draft. */
export function reportedLoads(
  draft: Draft,
  geometry: Geometry,
  result: EvaluationResult
): BalanceLoads {
  const evaluation = solved(result);
  const loads = launchAndLanding((landing) =>
    equipment(draft, geometry, evaluation, landing)
  );
  const eligible = evaluation !== null && layoutConfirmed(draft);
  return {
    loads,
    cgs: loads.map((parts) => (eligible ? balance(parts) : null)),
  };
}
