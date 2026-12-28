import { boomPairs, readBoom } from "./boom";
import { controlSurfaces } from "./controlSurfaces";
import { liftsInHover } from "./hover";
import { type Geometry, type Surface, designFields } from "./designFields";
import { aboveBoom, setupId, type Part } from "./equipment";
import { selectedEngine } from "./engine";
import { selectedHardware } from "./hardware";
import { pointMass } from "./packaging";
import { powerConflict } from "./powerSystem";
import { LAYOUT } from "./layoutFields";
import type { Face, Point } from "./mesh";
import { problemWith } from "./requirements";
import { exportStudy } from "./revisions";
import { partSkins, surfaceSlice, type Patch } from "./skins";
import {
  readRibs,
  ribHasSparHole,
  ribSets,
  type Ribs,
  type RibSet,
} from "./ribs";
import { readSpar, sparLine, sparPlaneAxes } from "./spar";
import type { Draft, StudyRecord } from "./study";
import type { Tube } from "./tube";

/** STEP child geometry is in local mm. Its origin is expressed in aircraft mm. */
export interface CadBody {
  name: string;
  origin: Point;
  faces: Face[];
  /** Smooth surfaces in place of the faces, in mm. Open ends are flat. */
  skin?: Patch[];
  /** A round through-hole cut between the two flat end caps of `skin`, in mm. */
  hole?: CadHole;
  /** A round tube in place of the faces, with its middle at the origin. */
  tube?: CadTube;
}

export interface CadHole {
  /** A point on the hole axis, in mm. */
  point: Point;
  /** Unit direction along the hole axis, from entry cap toward exit cap. */
  axis: Point;
  /** Hole radius, in mm. */
  radiusMm: number;
}

export interface CadTube {
  outerMm: number;
  /** Zero for a solid rod. */
  innerMm: number;
  /** From one end of the tube to the other. */
  along: Point;
}

export interface CadInput {
  draft: Draft;
  geometry: Geometry;
  parts: Part[];
  issues: string[];
}

export const cadMissing = (draft: Draft) =>
  [LAYOUT, ...designFields(draft)].filter((field) => problemWith(draft, field));

const mm = (p: Point): Point => p.map((n) => 1000 * n) as Point;

function box([length, width, height]: Point): Face[] {
  const top: Face = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([x, y]) => [(x * length) / 2, (y * width) / 2, height / 2]);
  const base: Face = top.map(([x, y, z]) => [x, y, -z]);
  const sides = top.map((a, i) => {
    const next = (i + 1) % top.length;
    return [a, base[i], base[next], top[next]];
  });
  return [top, ...sides, base.reverse()];
}

const skinBody = (name: string, patches: Patch[], hole?: CadHole): CadBody => ({
  name,
  origin: [0, 0, 0],
  faces: [],
  skin: patches.map((patch) => ({
    ...patch,
    points: patch.points.map((row) => row.map(mm)),
  })),
  ...(hole ? { hole } : {}),
});

function airframe(geometry: Geometry): CadBody[] {
  const { wing, thickness } = geometry;
  if (!wing || !thickness || geometry.wettedM2 === null)
    throw Error("Complete the airframe dimensions before exporting.");
  return partSkins(geometry, thickness).map(({ name, patches }) =>
    skinBody(name, patches)
  );
}

export function cadOmission(draft: Draft, p: Part): string | null {
  if (pointMass(p)) return "Mass point only";
  if (p.invalid) return "Invalid position";
  if (
    p.provisional ||
    draft.choices.equipmentSetup !== setupId(draft) ||
    powerConflict(draft)
  )
    return "Unconfirmed layout";
  if (!p.sizeMm) return "No solid dimensions";
  return null;
}

/** The tube under each pair of lift motors, or why it is left out. */
function booms(draft: Draft, parts: Part[]): CadBody[] | string {
  const reading = readBoom(draft);
  if (reading.status === "open") return "Boom size not confirmed";
  if (reading.status === "invalid") return reading.message.replace(/\.$/, "");
  const { outerMm, wallMm } = reading.tube;
  const lifts = parts.filter(liftsInHover);
  const reason = lifts.map((part) => cadOmission(draft, part)).find(Boolean);
  if (reason) return reason;
  return boomPairs(parts).map((pair) => {
    const [front, rear] = pair.map((part) => {
      const [x, y, z] = mm(part.point);
      return [x, y, z - aboveBoom(part, outerMm)];
    });
    return {
      name: `Lift boom, ${front[1] < 0 ? "left" : "right"}`,
      origin: front.map((at, i) => (at + rear[i]) / 2) as Point,
      faces: [],
      tube: {
        outerMm,
        innerMm: outerMm - 2 * wallMm,
        along: front.map((at, i) => rear[i] - at) as Point,
      },
    };
  });
}

/** Half a spar on each side of the centreline. */
const spars = (wing: Surface, { outerMm, wallMm }: Tube): CadBody[] => {
  const [from, to] = sparLine(wing).map(mm);
  return [-1, 1].map((side) => {
    const ends = [from, to].map(([x, y, z]) => [x, side * y, z]);
    return {
      name: `Wing spar, ${side < 0 ? "left" : "right"}`,
      origin: ends[0].map((n, i) => (n + ends[1][i]) / 2) as Point,
      faces: [],
      tube: {
        outerMm,
        innerMm: outerMm - 2 * wallMm,
        along: ends[0].map((n, i) => ends[1][i] - n) as Point,
      },
    };
  });
};

/** Each rib of a tail surface or fin, numbered from the root outwards. */
function tailRibBodies(
  { body, thickness }: Geometry,
  { on, plan }: RibSet,
  { thicknessMm }: Ribs,
  checks: string[]
): CadBody[] {
  if (plan.status !== "ok") {
    checks.push(`${on.label} ribs omitted from CAD. ${plan.message}`);
    return [];
  }
  const half = thicknessMm / 2000;
  const halves = on.vertical
    ? [{ side: 1 as const, name: "" }]
    : [
        { side: -1 as const, name: ", left" },
        { side: 1 as const, name: ", right" },
      ];
  return halves.flatMap(({ side, name }) =>
    plan.places.map((y, i) =>
      skinBody(
        `${on.label} rib ${i + 1}${name}`,
        surfaceSlice(on, thickness!, body, [y - half, y + half], side)
      )
    )
  );
}

/** Each rib as a slice of the wing, numbered from the body outwards. */
function ribBodies(
  { wing, body, thickness }: Geometry,
  { plan }: RibSet,
  ribs: Ribs,
  sparTube: Tube | null,
  checks: string[]
): CadBody[] {
  if (plan.status !== "ok") {
    checks.push(`Wing ribs omitted from CAD. ${plan.message}`);
    return [];
  }
  const half = ribs.thicknessMm / 2000;
  const plane = sparTube ? sparPlaneAxes(wing!) : null;
  const sparOriginMm = sparTube ? mm(sparLine(wing!)[0]) : null;
  let uncutRibs = false;
  const bodies = ([-1, 1] as const).flatMap((side) =>
    plan.places.map((y, i) => {
      let hole: CadHole | undefined;
      if (sparTube && plane && sparOriginMm) {
        if (
          ribHasSparHole(
            wing!,
            thickness!,
            y,
            ribs.thicknessMm,
            sparTube.outerMm,
            plane
          )
        ) {
          hole = {
            point: [sparOriginMm[0], side * sparOriginMm[1], sparOriginMm[2]],
            axis: [plane.axis[0], side * plane.axis[1], plane.axis[2]],
            radiusMm: sparTube.outerMm / 2,
          };
        } else {
          uncutRibs = true;
        }
      }
      return skinBody(
        `Wing rib ${i + 1}, ${side < 0 ? "left" : "right"}`,
        surfaceSlice(wing!, thickness!, body, [y - half, y + half], side),
        hole
      );
    })
  );
  if (uncutRibs) {
    checks.push(
      "Wing ribs omitted from CAD because the spar does not fit through every rib."
    );
    return [];
  }
  return bodies;
}

export function cadAssembly({ draft, geometry, parts, issues }: CadInput) {
  const missing = cadMissing(draft);
  if (missing.length)
    throw Error("Confirm " + missing.map((f) => f.label).join(", ") + ".");
  const bodies = airframe(geometry);
  const checks = [...issues];
  const components = parts.map((p) => {
    const { id, name, kind, sizeMm, propDiameterMm, pusher, kg } = p;
    const centreMm = p.invalid || p.provisional ? null : mm(p.point);
    const reason = cadOmission(draft, p);
    if (!reason && centreMm && sizeMm) {
      bodies.push({
        name:
          p.kind === "motor" ? name.replace(" + propeller", " envelope") : name,
        origin: centreMm,
        faces: box(sizeMm),
      });
    } else if (!pointMass(p)) {
      checks.push(name + " omitted from CAD. " + reason + ".");
    }
    return {
      id,
      name,
      kind,
      centreMm,
      sizeMm,
      propDiameterMm,
      pusher,
      kg,
      omitted: reason,
    };
  });
  const spar = readSpar(draft);
  if (spar.status === "ok") bodies.push(...spars(geometry.wing!, spar.tube));
  else if (spar.status !== "none")
    checks.push("Wing spar omitted from CAD. Spar size not confirmed.");
  const controls = controlSurfaces(draft, geometry);
  const ribs = readRibs(draft);
  if (ribs.status === "ok") {
    const [main, ...tail] = ribSets(
      draft,
      geometry,
      parts,
      ribs.ribs,
      controls
    );
    bodies.push(
      ...ribBodies(
        geometry,
        main,
        ribs.ribs,
        spar.status === "ok" ? spar.tube : null,
        checks
      ),
      ...tail.flatMap((set) => tailRibBodies(geometry, set, ribs.ribs, checks))
    );
  } else if (ribs.status === "invalid")
    checks.push(`Wing ribs omitted from CAD. ${ribs.message}`);
  else if (ribs.status !== "none")
    checks.push("Wing ribs omitted from CAD. Rib entries not confirmed.");
  if (parts.some(({ kind }) => kind === "lift")) {
    const tubes = booms(draft, parts);
    if (typeof tubes === "string")
      checks.push(`Lift booms omitted from CAD. ${tubes}.`);
    else bodies.push(...tubes);
  }
  return { bodies, components, controls, checks };
}

export type CadAssembly = ReturnType<typeof cadAssembly>;

export const cadManifest = (study: StudyRecord, assembly: CadAssembly) => ({
  ...exportStudy(study),
  cad: {
    status: "DRAFT",
    units: "mm",
    datum: "Wing root leading edge. X aft, Y right, Z up.",
    limitations:
      "Smooth airframe surfaces with a symmetric wing section and axis-aligned equipment boxes. Wing ribs include cylindrical spar cut-outs where the spar fits inside the section; spars, ribs and lift booms still overlap the wing skin and lift booms do not cut the ribs or wing. Propeller sweeps are shown only in the drawing. Verify fit, structure and flight performance independently.",
    solids: assembly.bodies.map((b) => b.name),
    hardware: selectedHardware(study.draft),
    engine: selectedEngine(study.draft),
    components: assembly.components,
    openChecks: assembly.checks,
  },
});
