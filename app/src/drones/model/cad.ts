import { AIRFOIL } from "./airfoil";
import { boomTubes, readBoom } from "./boom";
import { controlSurfaces } from "./controlSurfaces";
import { liftsInHover } from "./hover";
import {
  type Geometry,
  type Surface,
  type TailBooms,
  designFields,
  eachWing,
} from "./designFields";
import { bendsOf } from "./geometry";
import { setupId, type Part } from "./equipment";
import { selectedEngine } from "./engine";
import { selectedHardware } from "./hardware";
import { plateFaces, studsOf } from "./landingGear";
import { pointMass } from "./packaging";
import { racksOf } from "./resting";
import { powerConflict } from "./powerSystem";
import { LAYOUT } from "./layoutFields";
import { hasBooms, hasLiftRotors } from "./liftSystem";
import { sidesOf, type Face, type Point } from "./mesh";
import { problemWith, waitingWing } from "./requirements";
import { exportStudy } from "./revisions";
import { evaluateRules } from "./rulesRegistry";
import { isWing } from "./section";
import { partSkins, wingLength, surfaceSlice, type Patch } from "./skins";
import {
  readRibs,
  ribHasSparHole,
  ribSets,
  type Ribs,
  type RibSet,
} from "./ribs";
import { readSpar, sparAt, sparFitsAt, sparPlaneAxes } from "./spar";
import type { Draft, StudyRecord } from "./study";
import type { Tube } from "./tube";
import {
  bodyFrames,
  jointFittings,
  jointsOf,
  nameOn,
  torquePegs,
  wingPieces,
  wingTubes,
  type WingTube,
} from "./wingBuild";

/** STEP child geometry is in local mm. Its origin is expressed in aircraft mm. */
export interface CadBody {
  id?: string;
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
  [LAYOUT, ...designFields(draft), AIRFOIL].filter((field) =>
    problemWith(draft, field)
  );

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

function airframe(geometry: Geometry, parts: Part[]): CadBody[] {
  const { wing, thickness, body } = geometry;
  if (!wing || !thickness || geometry.wettedM2 === null)
    throw Error("Complete the airframe dimensions before exporting.");
  const wings = new Map(
    eachWing(geometry).map((view) => [
      view.wing!.label,
      wingPieces(view, parts).map(({ name, side, span }) =>
        skinBody(
          nameOn(view, name),
          side
            ? wingLength(view.wing!, thickness, body, span, side)
            : ([1, -1] as const).flatMap((half) =>
                wingLength(view.wing!, thickness, body, span, half)
              )
        )
      ),
    ])
  );
  return partSkins(geometry, thickness).flatMap(
    ({ name, patches }) => wings.get(name) ?? [skinBody(name, patches)]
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

/** Both boom tubes, or why they are left out. */
function booms(
  draft: Draft,
  parts: Part[],
  tail: TailBooms | undefined
): CadBody[] | string {
  const reading = readBoom(draft);
  if (reading.status === "open") return "Boom size not confirmed";
  if (reading.status === "invalid") return reading.message.replace(/\.$/, "");
  const { outerMm, wallMm } = reading.tube;
  const lifts = parts.filter(liftsInHover);
  const reason = lifts.map((part) => cadOmission(draft, part)).find(Boolean);
  if (reason) return reason;
  return boomTubes(parts, tail).map(({ from, to }) => {
    const [front, rear] = [from, to].map(mm);
    return {
      name: `${lifts.length ? "Lift" : "Tail"} boom, ${front[1] < 0 ? "left" : "right"}`,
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

const roundBody = (
  { name, from, to, outerMm }: Omit<WingTube, "spar">,
  innerMm = 0
): CadBody => {
  const [a, b] = [from, to].map(mm);
  return {
    name,
    origin: a.map((n, i) => (n + b[i]) / 2) as Point,
    faces: [],
    tube: { outerMm, innerMm, along: a.map((n, i) => b[i] - n) as Point },
  };
};

/** A bent leg plate as one solid, or each stud of a pair. */
function gearBodies({ name, point, gear }: Part): CadBody[] {
  if (gear!.plate)
    return [
      {
        name,
        origin: mm(point),
        faces: plateFaces(gear!).map((face) => face.map(mm)),
      },
    ];
  return studsOf(gear!).map(({ from, to, outerMm }, i) => {
    const [a, b] = [from, to].map(
      (end) => end.map((at, axis) => at + point[axis]) as Point
    );
    return roundBody({
      name: `${name}, ${i ? "right" : "left"}`,
      from: a,
      to: b,
      outerMm,
    });
  });
}

/** Whether the dihedral changes between two distances out, in metres. */
const bendsIn = ({ stations }: Surface, [from, to]: [number, number]) =>
  bendsOf(stations).some(({ y }) => y > from && y < to);

/** The joint pieces that split one wing, each bored for the spar. */
function jointPieces(
  geometry: Geometry,
  parts: Part[],
  spar: Tube | null
): CadBody[] {
  const { wing, thickness } = geometry;
  return jointsOf(geometry, parts)
    .filter(({ fits, span: [from, to] }) => fits && to > from)
    .map(({ side, y: middle, span }) => {
      const plane = sparPlaneAxes(wing!, middle);
      const bored =
        spar &&
        !bendsIn(wing!, span) &&
        span.every((y) =>
          sparFitsAt(wing!, thickness!, y, spar.outerMm, plane)
        );
      return skinBody(
        nameOn(geometry, `Wing joint piece, ${side < 0 ? "left" : "right"}`),
        wingLength(wing!, thickness!, null, span, side),
        bored
          ? {
              point: mm(plane.from),
              axis: [plane.axis[0], side * plane.axis[1], plane.axis[2]],
              radiusMm: spar.outerMm / 2,
            }
          : undefined
      );
    });
}

/** Joint pieces, saddles, frames and pegs, each as a part of its own. */
function fittings(
  geometry: Geometry,
  parts: Part[],
  spar: Tube | null
): CadBody[] {
  const pieces = eachWing(geometry).flatMap((view) => jointPieces(view, parts, spar));
  const solids = [
    ...jointFittings(geometry, parts).filter(({ kind }) => kind === "saddle"),
    ...bodyFrames(geometry),
  ].map(({ name, faces }): CadBody => ({
    name,
    origin: [0, 0, 0],
    faces: faces.map((face) => face.map(mm)),
  }));
  return [
    ...pieces,
    ...solids,
    ...torquePegs(geometry).map((peg) => roundBody(peg)),
  ];
}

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
  const halves =
    sidesOf(on).length === 1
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
  geometry: Geometry,
  { plan }: RibSet,
  ribs: Ribs,
  sparTube: Tube | null,
  checks: string[]
): CadBody[] {
  const { wing, body, thickness } = geometry;
  if (plan.status !== "ok") {
    checks.push(
      nameOn(geometry, `Wing ribs omitted from CAD. ${plan.message}`)
    );
    return [];
  }
  const half = ribs.thicknessMm / 2000;
  let uncutRibs = false;
  const bodies = ([-1, 1] as const).flatMap((side) =>
    plan.places.map((y, i) => {
      let hole: CadHole | undefined;
      if (sparTube) {
        if (
          ribHasSparHole(
            wing!,
            thickness!,
            y,
            ribs.thicknessMm,
            sparTube.outerMm
          )
        ) {
          const plane = sparPlaneAxes(wing!, y);
          const [px, py, pz] = mm(sparAt(wing!, y));
          hole = {
            point: [px, side * py, pz],
            axis: [plane.axis[0], side * plane.axis[1], plane.axis[2]],
            radiusMm: sparTube.outerMm / 2,
          };
        } else {
          uncutRibs = true;
        }
      }
      return skinBody(
        nameOn(geometry, `Wing rib ${i + 1}, ${side < 0 ? "left" : "right"}`),
        surfaceSlice(wing!, thickness!, body, [y - half, y + half], side),
        hole
      );
    })
  );
  if (uncutRibs) {
    checks.push(
      nameOn(
        geometry,
        "Wing ribs omitted from CAD because the spar does not fit through every rib."
      )
    );
    return [];
  }
  return bodies;
}

const NOMINAL = "drawn at a nominal size. Their strength is not calculated.";

/** What a reader of the wing joints in the file has to know. */
const wingChecks = (geometry: Geometry, parts: Part[]) => [
  ...(bodyFrames(geometry).length ? [`Wing frames are ${NOMINAL}`] : []),
  ...(jointFittings(geometry, parts).length
    ? [`Wing joint pieces and boom saddles are ${NOMINAL}`]
    : []),
];

export function cadAssembly({ draft, geometry, parts, issues }: CadInput) {
  const missing = cadMissing(draft);
  if (missing.length)
    throw Error("Confirm " + missing.map((f) => f.label).join(", ") + ".");
  const open = waitingWing(draft);
  const placed = parts
    .filter((part) => !cadOmission(draft, part))
    .map((part) =>
      open.length ? { ...part, boomMount: undefined, jointMm: undefined } : part
    );
  const bodies = airframe(geometry, placed);
  const checks = [...issues];
  if (geometry.features?.error) throw Error(geometry.features.error);
  if (geometry.features?.bodies.length) {
    bodies.push(...geometry.features.bodies);
    checks.push("Custom parts exclude mass and drag. Check wing intersections, openings and retention before fabrication.");
  }
  const components = parts.map((p) => {
    const { id, name, kind, sizeMm, propDiameterMm, pusher, kg } = p;
    const centreMm = p.invalid || p.provisional ? null : mm(p.point);
    const reason = cadOmission(draft, p);
    if (!reason && p.gear) bodies.push(...gearBodies(p));
    else if (!reason && centreMm && sizeMm) {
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
  racksOf(geometry.body, placed).forEach(({ shelves, posts }, i) => {
    const rack = `Electronics rack ${i + 1}`;
    for (const [piece, boxes] of [
      ["shelf", shelves],
      ["post", posts],
    ] as const)
      boxes.forEach(({ point, sizeMm }, j) =>
        bodies.push({
          name: `${rack}, ${piece} ${j + 1}`,
          origin: mm(point),
          faces: box(sizeMm!),
        })
      );
  });
  const spar = readSpar(draft);
  const tube = spar.status === "ok" ? spar.tube : null;
  if (tube && !open.length)
    bodies.push(
      ...wingTubes(geometry, placed, tube.outerMm).map((part) =>
        roundBody(part, part.outerMm - 2 * tube.wallMm)
      )
    );
  else if (spar.status !== "none")
    checks.push(
      `Wing spar omitted from CAD. ${
        tube ? "How it meets the body and booms is" : "Spar size"
      } not confirmed.`
    );
  bodies.push(...fittings(geometry, placed, tube));
  if (tube && !open.length && eachWing(geometry).some(({ wing }) => bendsOf(wing!.stations).length))
    checks.push(
      "The wing spar bends where the dihedral changes. The angled joiner between its two tubes is not drawn or strength checked. A wing joint piece at that place has no spar hole."
    );
  checks.push(...wingChecks(geometry, placed));
  const controls = controlSurfaces(draft, geometry, parts);
  const ribs = readRibs(draft);
  if (ribs.status === "ok") {
    bodies.push(
      ...ribSets(draft, geometry, parts, ribs.ribs, controls).flatMap((set) =>
        isWing(set.on)
          ? ribBodies({ ...geometry, wing: set.on }, set, ribs.ribs, tube, checks)
          : tailRibBodies(geometry, set, ribs.ribs, checks)
      )
    );
  } else if (ribs.status === "invalid")
    checks.push(`Wing ribs omitted from CAD. ${ribs.message}`);
  else if (ribs.status !== "none")
    checks.push("Wing ribs omitted from CAD. Rib entries not confirmed.");
  if (hasBooms(draft)) {
    const tubes = booms(draft, parts, geometry.booms);
    if (typeof tubes === "string")
      checks.push(
        `${hasLiftRotors(draft) ? "Lift" : "Tail"} booms omitted from CAD. ${tubes}.`
      );
    else bodies.push(...tubes);
  }
  if (parts.some(({ gear }) => gear?.type === "studs"))
    checks.push(`Landing studs are ${NOMINAL}`);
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
      "Smooth airframe surfaces with the selected wing section scaled to the wing thickness and symmetric NACA 0012 tail sections and axis-aligned equipment boxes. Wing ribs include cylindrical spar cut-outs where the spar fits inside the section; spars, ribs, joint pieces and booms still overlap the wing skin, and booms do not cut the joint pieces, ribs or wing. Propeller sweeps are shown only in the drawing. Verify fit, structure and flight performance independently.",
    features: assembly.bodies.filter(b => b.id).map(({ id, name, origin }) => ({ id, name, origin })),
    solids: assembly.bodies.map((b) => b.name),
    hardware: selectedHardware(study.draft),
    engine: selectedEngine(study.draft),
    components: assembly.components,
    openChecks: assembly.checks,
    diagnostics: evaluateRules(study.draft),
  },
});
