import type { ControlSurface } from "./controlSurfaces";
import type { Geometry } from "./designFields";
import type { Part } from "./equipment";
import { readRibs, ribFaces, ribSets } from "./ribs";
import { readSpar } from "./spar";
import type { Draft } from "./study";
import { torquePegs, wingTubes } from "./wingBuild";

/** The spars, a rear tube and the pegs as they are drawn, estimates included. */
export function wingTubing(draft: Draft, geometry: Geometry, parts: Part[]) {
  if (!geometry.wing) return [];
  const spar = readSpar(draft);
  return [
    ...(spar.status === "ok"
      ? wingTubes(geometry, parts, spar.tube.outerMm).map((tube) => ({
          ...tube,
          material: spar.tube.material.id,
        }))
      : []),
    ...torquePegs(geometry).map((peg) => ({ ...peg, material: "nylon" })),
  ];
}

/** The ribs as they are drawn, estimates included. */
export function wingPlates(
  draft: Draft,
  geometry: Geometry,
  parts: Part[],
  controls: ControlSurface[]
) {
  const { body, thickness } = geometry;
  const reading = readRibs(draft);
  if (reading.status !== "ok" || !thickness) return undefined;
  const { ribs } = reading;
  const faces = ribSets(draft, geometry, parts, ribs, controls).flatMap(
    ({ on, plan }) =>
      plan.status === "ok"
        ? ribFaces(on, thickness, plan.places, ribs, body)
        : []
  );
  return faces.length ? { faces, material: ribs.material.id } : undefined;
}
