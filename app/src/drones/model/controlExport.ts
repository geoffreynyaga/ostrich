import { noRudder } from "./controlFields";
import type { ControlSurface } from "./controlSurfaces";
import type { Ribs, RibSet } from "./ribs";
import type { Draft } from "./study";

/** Every control surface as the drawing has it, for the study file. */
export const exportControls = (draft: Draft, controls: ControlSurface[]) => ({
  surfaces: controls.map(({ on, ends: _ends, id, ...control }) => ({
    id,
    ...control,
    on: on.id,
    bothSides: !on.vertical,
  })),
  noRudder: noRudder(draft),
});

/** The ribs of each tail surface and the fin, for the study file. */
export const exportTailRibs = (
  sets: RibSet[],
  { thicknessMm, material }: Ribs
) =>
  sets.flatMap(({ on, plan, formula }) =>
    plan.status === "ok"
      ? [
          {
            on: on.id,
            bothSides: !on.vertical,
            places: plan.places,
            thicknessMm,
            material: material.id,
            formula,
            estimated: ["places"],
          },
        ]
      : []
  );
