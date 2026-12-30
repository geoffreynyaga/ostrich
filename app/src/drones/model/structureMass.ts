/**
 * Bottom-up drone airframe structural mass rollup: wing spars (tube, box, or
 * I-beam), wing ribs, tail booms, and wetted airframe skin/shell.
 *
 * Used both as a live check beside the percentage structure share and, when
 * `STRUCTURE_MASS_MODE` is set to `"builtup"`, directly inside the flight
 * sizing closure in `evaluate.ts`.
 */

import { boomsKg, readBoom } from "./boom";
import { eachWing, exposedArea, geometryOf } from "./designFields";
import { equipment } from "./equipment";
import { bodyWettedArea } from "./geometry";
import { MATERIAL_ID } from "./layoutFields";
import { readRibs, ribsKg, ribSets } from "./ribs";
import { readSpar, sparMassPerLengthKgM } from "./spar";
import type { Draft } from "./study";
import { sparTubes } from "./wingBuild";

/**
 * Typical small-UAV skin areal density [kg/m²] by airframe material
 * (Keane et al., §14.1; Gundlach, Ch. 7).
 */
export function skinArealDensityKgM2(materialChoice: string | null): number {
  const m = (materialChoice ?? "").toLowerCase();
  if (m.includes("carbon")) return 0.38;
  if (m.includes("kevlar") || m.includes("fibreglass") || m.includes("composite"))
    return 0.42;
  if (m.includes("foam") || m.includes("epo") || m.includes("epp")) return 0.55;
  if (m.includes("balsa") || m.includes("plywood")) return 0.45;
  if (m.includes("alumin")) return 0.81;
  return 0.42;
}

export interface BuiltUpStructureMass {
  sparKg: number;
  ribsKg: number;
  boomsKg: number;
  skinKg: number;
  wettedAreaM2: number;
  arealDensityKgM2: number;
  totalKg: number;
}

/**
 * Computes the built-up structural mass of the airframe from its confirmed
 * geometry, spar section, ribs, booms, and skin material. Returns null if the
 * wing geometry is not yet defined.
 */
export function builtUpStructureMass(
  draft: Draft
): BuiltUpStructureMass | null {
  const geometry = geometryOf(draft);
  if (!geometry.wing) return null;

  const parts = equipment(draft, geometry, null);

  // 1. Wing spars (works for tube, box, and I-beam sections)
  const sparReading = readSpar(draft);
  let sparKg = 0;
  if (sparReading.status === "ok") {
    const kgPerM = sparMassPerLengthKgM(draft, sparReading.tube);
    sparKg = eachWing(geometry)
      .flatMap((view) => sparTubes(view, parts, sparReading.tube.outerMm))
      .reduce(
        (sum, { from, to }) =>
          sum + kgPerM * Math.hypot(...from.map((n, i) => to[i] - n)),
        0
      );
  }

  // 2. Wing ribs
  const ribsReading = readRibs(draft);
  let totalRibsKg = 0;
  if (ribsReading.status === "ok" && geometry.thickness) {
    const sets = ribSets(draft, geometry, parts, ribsReading.ribs, []);
    totalRibsKg = sets.reduce(
      (sum, set) =>
        set.plan.status === "ok"
          ? sum +
            ribsKg(
              draft,
              set.on,
              geometry.thickness!,
              set.plan.places,
              ribsReading.ribs
            )
          : sum,
      0
    );
  }

  // 3. Tail / VTOL booms
  const boomReading = readBoom(draft);
  let totalBoomsKg = 0;
  if (boomReading.status === "ok" && geometry.booms) {
    totalBoomsKg = boomsKg(boomReading.tube, parts, geometry.booms);
  }

  // 4. Wetted airframe skin (top + bottom of lifting surfaces + fuselage body)
  const liftingArea = [geometry.wing, ...geometry.surfaces].reduce(
    (sum, s) => sum + 2.04 * exposedArea(s, geometry.body),
    0
  );
  const bodyArea = geometry.body ? bodyWettedArea(geometry.body) : 0;
  const wettedAreaM2 = liftingArea + bodyArea;
  const arealDensityKgM2 = skinArealDensityKgM2(
    draft.choices[MATERIAL_ID] ?? null
  );
  const skinKg = wettedAreaM2 * arealDensityKgM2;

  return {
    sparKg,
    ribsKg: totalRibsKg,
    boomsKg: totalBoomsKg,
    skinKg,
    wettedAreaM2,
    arealDensityKgM2,
    totalKg: sparKg + totalRibsKg + totalBoomsKg + skinKg,
  };
}
