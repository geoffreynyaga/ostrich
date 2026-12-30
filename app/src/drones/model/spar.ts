import { z } from "zod";

import { GRAVITY_MPS2 } from "../../domain/constants";
import {
  ALUMINUM_6061_T6,
  WOVEN_CARBON_EPOXY,
  analyzeCapsAndWebsSection,
  analyzeTubeSection,
  compositeLaminate,
  type StructuralMaterial,
} from "../../domain/structures";
import type { Surface } from "./designFields";
import {
  readChoice,
  readNumber,
  type ChoiceField,
  type FieldSpec,
  type NumberField,
} from "./fields";
import { bendsOf, stationAt } from "./geometry";
import type { Point } from "./mesh";
import { camberAt, sectionHeights } from "./section";
import type { Draft } from "./study";
import {
  bendingMpa,
  stiffnessNm2,
  tubeOf,
  tubeOptions,
  type Tube,
  type TubeReading,
} from "./tube";
import { sectionAt, type Strip } from "./vortexLattice";

const positive = z.number().positive("Enter a value above zero.");
const KEANE = "Keane et al., Small Unmanned Fixed-wing Aircraft Design";
const NONE = "none";

export const SPAR_MATERIAL: ChoiceField = {
  id: "sparMaterial",
  kind: "choice",
  step: "equipment",
  label: "Spar material",
  hint: "The spar is the tube inside the wing that holds it straight. It sets how far the wing bends and when it breaks.",
  options: [
    ...tubeOptions,
    {
      value: NONE,
      label: "No tube spar",
      note: "The wing is held by its skin or by another kind of spar, which is not checked here",
    },
  ],
};
export const SPAR_OUTER: NumberField = {
  id: "sparOuter",
  kind: "number",
  step: "equipment",
  label: "Spar outside diameter",
  unit: "mm",
  schema: positive,
  hint: "One straight tube in each wing, at a quarter of the chord out to the tip. It bends only where the dihedral changes. It begins at the skin of the body when the wings are held by frames, and at the centreline when a tube runs through. It has to fit inside the wing all the way.",
  cite: `${KEANE}, sections 14.1 and 14.2`,
};
export const SPAR_WALL: NumberField = {
  id: "sparWall",
  kind: "number",
  step: "equipment",
  label: "Spar wall thickness",
  unit: "mm",
  schema: positive,
  hint: "Thickness of the tube wall. Pick a size that is sold, since tubes are rarely made to order.",
  typical: "0.75 to 2 mm for carbon tubes on aircraft up to 30 kg",
  cite: `${KEANE}, section 14.1`,
};
export const LOAD_FACTOR: NumberField = {
  id: "loadFactor",
  kind: "number",
  step: "equipment",
  label: "Design load factor",
  unit: "g",
  schema: z.number().min(1, "Level flight already needs 1."),
  hint: "How many times its own weight the wing must carry in a turn, a pull-up or a gust. Level flight is 1.",
  typical:
    "About 4 for a small drone, and 3.8 at most for manoeuvres under FAR 25",
  cite: `${KEANE}, section 11.3`,
};

export type SparSectionKind = "tube" | "box" | "ibeam";

export const SPAR_SECTION: ChoiceField = {
  id: "sparSection",
  kind: "choice",
  step: "equipment",
  label: "Spar section",
  fallback: "tube",
  hint: "Cross-section shape of the wing spar. Round tubes carry torsion cleanly; box spars resist bending and torsion; I-beams are light in bending but rely on the wing skin for torsion.",
  options: [
    {
      value: "tube",
      label: "Round tube",
      note: "Off-the-shelf round carbon or aluminium tube",
    },
    {
      value: "box",
      label: "Box spar",
      note: "Two caps and two shear webs forming a closed torsion cell",
    },
    {
      value: "ibeam",
      label: "I-beam",
      note: "Two caps and one shear web; skin carries wing torsion",
    },
  ],
};

export const SPAR_WIDTH: NumberField = {
  id: "sparWidth",
  kind: "number",
  step: "equipment",
  label: "Spar width",
  unit: "mm",
  optional: true,
  schema: positive,
  hint: "Chordwise width of a box or I-beam spar. Leave blank to match the spar height.",
  typical: "1 to 2 times the spar height",
  cite: "Raymer, Aircraft Design, 6th ed., §14.4",
};

export const SPAR_PLY_0: NumberField = {
  id: "sparPly0",
  kind: "number",
  step: "equipment",
  label: "0-degree ply fraction",
  unit: "",
  optional: true,
  schema: z.number().min(0, "Enter 0 to 1.").max(1, "Enter 0 to 1."),
  hint: "Fraction of unidirectional carbon plies running along the span to carry bending. Leave blank for 0.65.",
  typical: "0.55 to 0.75 for spar caps and tubes",
  cite: "Jones, Mechanics of Composite Materials, Ch. 4",
};

export const SPAR_PLY_45: NumberField = {
  id: "sparPly45",
  kind: "number",
  step: "equipment",
  label: "45-degree ply fraction",
  unit: "",
  optional: true,
  schema: z.number().min(0, "Enter 0 to 1.").max(1, "Enter 0 to 1."),
  hint: "Fraction of plies at +/-45 degrees to carry shear and torsion. Remaining plies lie at 90 degrees. Leave blank for 0.25.",
  typical: "0.20 to 0.40",
  cite: "Jones, Mechanics of Composite Materials, Ch. 4",
};

export function sparSectionOf(draft: Draft): SparSectionKind {
  const value = readChoice(draft, SPAR_SECTION);
  if (value === "box" || value === "ibeam") return value;
  return "tube";
}

export function sparStructuralMaterial(
  draft: Draft,
  tube: Tube
): StructuralMaterial {
  if (tube.material.id === "aluminium") return ALUMINUM_6061_T6;
  if (tube.material.id === "composite") {
    const f0Read = readNumber(draft, SPAR_PLY_0);
    const f45Read = readNumber(draft, SPAR_PLY_45);
    const f0 = f0Read.status === "ok" ? f0Read.value : 0.65;
    const f45 = Math.min(
      1 - f0,
      f45Read.status === "ok" ? f45Read.value : 0.25
    );
    return compositeLaminate({
      fraction0: f0,
      fraction45: Math.max(0, f45),
      allowableStrain: 0.004,
    });
  }
  return WOVEN_CARBON_EPOXY;
}

/** What the spar needs entered, given the material chosen. */
export const sparFields = (draft: Draft): FieldSpec[] => {
  const material = draft.choices[SPAR_MATERIAL.id];
  if (material === NONE) return [SPAR_MATERIAL];
  const section = sparSectionOf(draft);
  return [
    SPAR_MATERIAL,
    SPAR_SECTION,
    SPAR_OUTER,
    SPAR_WALL,
    ...(section !== "tube" ? [SPAR_WIDTH] : []),
    ...(material === "composite" ? [SPAR_PLY_0, SPAR_PLY_45] : []),
    LOAD_FACTOR,
  ];
};

export const readSpar = (draft: Draft): TubeReading | { status: "none" } => {
  const material = readChoice(draft, SPAR_MATERIAL);
  if (material === NONE) return { status: "none" };
  return tubeOf(
    material,
    readNumber(draft, SPAR_OUTER),
    readNumber(draft, SPAR_WALL)
  );
};

const QUARTER = 0.25;

/**
 * The right spar axis from the centreline to the tip. It is straight between
 * points on the camber line at quarter chord, at each end and at each place
 * where the dihedral changes.
 */
export function sparAxis({ airfoil, stations }: Surface): Point[] {
  const up = camberAt(airfoil, QUARTER);
  return [
    stations[0],
    ...bendsOf(stations),
    stations[stations.length - 1],
  ].map(({ x, y, z, chord }) => [x + QUARTER * chord, y, z + up * chord]);
}

/** The straight length of the right spar at `y`. At a bend, the inner one. */
function sparLengthAt(wing: Surface, y: number): [Point, Point] {
  const axis = sparAxis(wing);
  const found = axis.findIndex((at, i) => i > 0 && at[1] >= y - 1e-9);
  const end = found < 0 ? axis.length - 1 : found;
  return [axis[end - 1], axis[end]];
}

/** The point of the right spar `y` metres out. */
export function sparAt(wing: Surface, y: number): Point {
  const [from, to] = sparLengthAt(wing, y);
  return from.map(
    (n, i) => n + ((to[i] - n) * (y - from[1])) / (to[1] - from[1])
  ) as Point;
}

/**
 * The right spar between two distances out, in metres. It has a point at each
 * end and at each bend.
 */
export const sparBetween = (
  wing: Surface,
  from: number,
  to: number
): Point[] => [
  sparAt(wing, from),
  ...sparAxis(wing)
    .slice(1, -1)
    .filter(([, y]) => y > from + 1e-9 && y < to - 1e-9),
  sparAt(wing, to),
];

/** The right spar, from where it begins to the tip, in metres. */
export const sparLine = (wing: Surface): Point[] =>
  sparBetween(
    wing,
    wing.hold?.sparFrom ?? 0,
    wing.stations[wing.stations.length - 1].y
  );

/** Length along a line through several points. */
export const lengthOf = (line: Point[]): number =>
  line
    .slice(1)
    .reduce(
      (sum, to, i) =>
        sum + Math.hypot(...to.map((n, axis) => n - line[i][axis])),
      0
    );

/** Something with a place in metres and a size in mm. */
export interface Solid {
  point: Point;
  sizeMm: Point | null;
}

/** A box around the stretch of a right-hand tube that lies abreast of `part`. */
export function tubeBox(
  [from, to]: [Point, Point],
  outerMm: number,
  { point: [, y], sizeMm }: Solid
): Solid | null {
  if (!sizeMm) return null;
  const reach = sizeMm[1] / 2000;
  const near = Math.max(from[1], Math.abs(y) - reach);
  const far = Math.min(to[1], Math.abs(y) + reach);
  if (near >= far) return null;
  const [a, b] = [near, far].map((out) =>
    from.map(
      (n, axis) => n + ((to[axis] - n) * (out - from[1])) / (to[1] - from[1])
    )
  );
  return {
    point: [(a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2],
    sizeMm: [
      Math.abs(b[0] - a[0]) * 1000 + outerMm,
      sizeMm[1],
      Math.abs(b[2] - a[2]) * 1000 + outerMm,
    ],
  };
}

/** The strips of the wing outboard of `from`, the first one cut short there. */
export function stripsBeyond(wing: Surface, strips: Strip[], from: number) {
  let edge = 0;
  return strips.flatMap(({ surface, y, width }, index) => {
    if (surface !== wing.id) return [];
    const inner = edge;
    edge += width;
    if (edge <= from) return [];
    return inner >= from
      ? [{ index, y, width }]
      : [{ index, y: (from + edge) / 2, width: edge - from }];
  });
}

const STEPS = 60;
const ELLIPSE_SAMPLES = 72;
const FIT_HALVINGS = 28;

/**
 * Unit-radius cross-section of the right half of the spar in a vertical plane
 * `y = const`, as two orthogonal axes in (x, z) and their semi-lengths. The
 * axes are those of the straight length at `y`, from `from` to `to`.
 */
export function sparPlaneAxes(wing: Surface, y: number) {
  const [from, to] = sparLengthAt(wing, y);
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const len = Math.hypot(dx, dy, dz);
  const ax = dx / len;
  const ay = dy / len;
  const az = dz / len;
  const tilt = Math.hypot(ax, az);
  const major: [number, number] =
    tilt > 1e-12 ? [ax / tilt, az / tilt] : [1, 0];
  const minor: [number, number] = [-major[1], major[0]];
  return {
    from,
    to,
    axis: [ax, ay, az] as Point,
    major,
    minor,
    stretch: 1 / ay,
  };
}

/** Whether a round spar of `outerMm` fits inside the wing section at `y`. */
export function sparFitsAt(
  wing: Surface,
  thickness: number,
  y: number,
  outerMm: number,
  plane = sparPlaneAxes(wing, y),
  heightsAt = sectionHeights(wing.airfoil, thickness, wing.incidenceDeg)
): boolean {
  const radius = outerMm / 2000;
  const { from, to, major, minor, stretch } = plane;
  const [xCenter, zCenter] = [0, 2].map(
    (axis) =>
      from[axis] + ((to[axis] - from[axis]) * (y - from[1])) / (to[1] - from[1])
  );
  const { x: front, chord, z } = stationAt(wing.stations, y);
  const up = zCenter - z;
  const peakAngle = Math.atan2(minor[1], major[1] * stretch);
  const angles = [
    ...Array.from(
      { length: ELLIPSE_SAMPLES },
      (_, i) => (i / ELLIPSE_SAMPLES) * 2 * Math.PI
    ),
    peakAngle,
    peakAngle + Math.PI,
  ];
  for (const angle of angles) {
    const c = Math.cos(angle) * stretch;
    const s = Math.sin(angle);
    const ox = radius * (c * major[0] + s * minor[0]);
    const oz = radius * (c * major[1] + s * minor[1]);
    const frac = (xCenter + ox - front) / chord;
    if (frac <= 0 || frac >= 1) return false;
    const [bottom, top] = heightsAt(frac);
    if (up + oz > top * chord || up + oz < bottom * chord) return false;
  }
  return true;
}

/**
 * Largest round spar diameter that fits inside the wing along the spar axis,
 * in mm, and where the tightest point is. Accounts for inclination, sweep,
 * section curvature and every panel break.
 */
export function sparRoom(wing: Surface, thickness: number) {
  const heightsAt = sectionHeights(wing.airfoil, thickness, wing.incidenceDeg);
  const line = sparLine(wing);
  const start = line[0][1];
  const tip = line[line.length - 1][1];
  const stations = [
    ...new Set([
      ...Array.from(
        { length: STEPS + 1 },
        (_, step) => start + ((tip - start) * step) / STEPS
      ),
      ...wing.stations.map(({ y }) => y).filter((y) => y > start),
    ]),
  ].sort((a, b) => a - b);
  return stations
    .map((y) => {
      const plane = sparPlaneAxes(wing, y);
      const [xCenter] = sparAt(wing, y);
      const { x: front, chord } = sectionAt(wing, y);
      const [bottom, top] = heightsAt((xCenter - front) / chord);
      const localMm = (top - bottom) * chord * 1000;
      if (localMm <= 0) return { y, depthMm: 0 };
      let low = 0;
      let high = localMm;
      for (let step = 0; step < FIT_HALVINGS; step++) {
        const mid = (low + high) / 2;
        if (sparFitsAt(wing, thickness, y, mid, plane, heightsAt)) low = mid;
        else high = mid;
      }
      return { y, depthMm: low };
    })
    .reduce((least, next) => (next.depthMm < least.depthMm ? next : least));
}

/**
 * Bending of a uniform spar held where it begins, at the skin of the body or on
 * the centreline. Each strip of lift is a point force, and what the forces do
 * adds up. A bent spar is taken as straight with the same length, held stiffly
 * at the bend. Keane et al., Table 14.1.
 */
export function sparLoad(
  tube: Tube,
  wing: Surface,
  strips: Strip[],
  newtonsPerMetre: number[],
  loadFactor: number
) {
  const line = sparLine(wing);
  const from = line[0][1];
  const lengthM = lengthOf(line);
  const stiffness = stiffnessNm2(tube);
  let momentNm = 0;
  let tipM = 0;
  for (const { index, y, width } of stripsBeyond(wing, strips, from)) {
    const force = loadFactor * newtonsPerMetre[index] * width;
    const out = lengthOf(sparBetween(wing, from, y));
    momentNm += force * out;
    tipM += (force * out ** 2 * (3 * lengthM - out)) / (6 * stiffness);
  }
  return { momentNm, tipMm: tipM * 1000, ...strengthUsed(tube, momentNm) };
}

/** Stress in the tube at `momentNm`, and the share of its strength that takes. */
export function strengthUsed(tube: Tube, momentNm: number) {
  const stressMpa = bendingMpa(tube, momentNm);
  return { stressMpa, share: stressMpa / tube.material.strengthMpa };
}

export interface SparSectionCheck {
  sectionKind: SparSectionKind;
  momentNm: number;
  shearN: number;
  torqueNm: number;
  tipMm: number;
  stressMpa: number;
  axialStrengthIndex: number;
  shearStrengthIndex: number;
  bucklingIndex: number;
  maxFailureIndex: number;
  governingMode: "bending" | "shear/torsion" | "buckling";
  massPerLengthKgM: number;
}

function evaluateSparSection(
  draft: Draft,
  tube: Tube,
  momentNm: number,
  shearN: number,
  torqueNm: number
) {
  const sectionKind = sparSectionOf(draft);
  const material = sparStructuralMaterial(draft, tube);
  const heightM = tube.outerMm / 1000;
  const wallM = tube.wallMm / 1000;
  const widthRead = readNumber(draft, SPAR_WIDTH);
  const widthM =
    widthRead.status === "ok" ? widthRead.value / 1000 : heightM;

  if (sectionKind === "tube") {
    const res = analyzeTubeSection({
      outerDiameterM: heightM,
      wallThicknessM: wallM,
      material,
      bendingMomentNm: momentNm,
      shearN,
      torqueNm,
    });
    const governingMode: SparSectionCheck["governingMode"] =
      res.bucklingIndex >= res.axialStrengthIndex &&
      res.bucklingIndex >= res.shearStrengthIndex
        ? "buckling"
        : res.shearStrengthIndex >= res.axialStrengthIndex
          ? "shear/torsion"
          : "bending";
    return {
      sectionKind,
      eiNm2: res.eiNm2,
      stressMpa: res.axialStressPa / 1e6,
      axialStrengthIndex: res.axialStrengthIndex,
      shearStrengthIndex: res.shearStrengthIndex,
      bucklingIndex: res.bucklingIndex,
      maxFailureIndex: res.maxFailureIndex,
      governingMode,
      massPerLengthKgM: res.massPerLengthKgM,
    };
  }

  // For box and I-beam sections, outerMm is section height and wallMm is cap/web thickness.
  const capM = Math.min(wallM, heightM * 0.45);
  const webM = Math.min(wallM, widthM * 0.45);
  const res = analyzeCapsAndWebsSection({
    kind: sectionKind,
    widthM,
    heightM,
    capThicknessM: capM,
    webThicknessM: webM,
    capMaterial: material,
    bendingMomentNm: momentNm,
    shearN,
    // An open I-beam cannot carry wing torsion alone; assume skin carries torsion.
    torqueNm: sectionKind === "ibeam" ? 0 : torqueNm,
  });
  const axialIndex = Math.max(
    res.capAxialStrengthIndex,
    res.webAxialStrengthIndex
  );
  const shearIndex = Math.max(
    res.capShearStrengthIndex,
    res.webShearStrengthIndex
  );
  const bucklingIndex = Math.max(res.capBucklingIndex, res.webBucklingIndex);
  const governingMode: SparSectionCheck["governingMode"] =
    bucklingIndex >= axialIndex && bucklingIndex >= shearIndex
      ? "buckling"
      : shearIndex >= axialIndex
        ? "shear/torsion"
        : "bending";
  return {
    sectionKind,
    eiNm2: res.eiNm2,
    stressMpa: res.capAxialStressPa / 1e6,
    axialStrengthIndex: axialIndex,
    shearStrengthIndex: shearIndex,
    bucklingIndex,
    maxFailureIndex: res.maxFailureIndex,
    governingMode,
    massPerLengthKgM: res.massPerLengthKgM,
  };
}

/**
 * Full structural check of the wing spar under aerodynamic bending, shear, and
 * pitching torque: evaluates material strength, shear/torsion, and thin-walled
 * tube crippling or plate buckling (Raymer Eq. 14.33, NASA SP-8007, NASA TN D-8257).
 */
export function sparStructuralCheck(
  draft: Draft,
  tube: Tube,
  wing: Surface,
  strips: Strip[],
  newtonsPerMetre: number[],
  pressurePa: number,
  loadFactor: number,
  sectionMoment = -0.05
): SparSectionCheck {
  const line = sparLine(wing);
  const from = line[0][1];
  const lengthM = lengthOf(line);
  const {
    from: root,
    to: end,
    axis: [, ay],
  } = sparPlaneAxes(wing, from);

  let momentNm = 0;
  let shearN = 0;
  let torqueNm = 0;
  const loads: { force: number; out: number }[] = [];
  for (const { index, y, width } of stripsBeyond(wing, strips, from)) {
    const force = loadFactor * newtonsPerMetre[index] * width;
    const out = lengthOf(sparBetween(wing, from, y));
    const { x, chord } = sectionAt(wing, y);
    const sparX =
      root[0] + ((end[0] - root[0]) * (y - root[1])) / (end[1] - root[1]);
    shearN += force;
    momentNm += force * out;
    torqueNm +=
      force * (sparX - (x + QUARTER * chord)) * ay +
      pressurePa * sectionMoment * chord ** 2 * width;
    loads.push({ force, out });
  }

  const evalRes = evaluateSparSection(draft, tube, momentNm, shearN, torqueNm);
  const tipM = loads.reduce(
    (sum, { force, out }) =>
      sum + (force * out ** 2 * (3 * lengthM - out)) / (6 * evalRes.eiNm2),
    0
  );

  return {
    sectionKind: evalRes.sectionKind,
    momentNm,
    shearN,
    torqueNm,
    tipMm: tipM * 1000,
    stressMpa: evalRes.stressMpa,
    axialStrengthIndex: evalRes.axialStrengthIndex,
    shearStrengthIndex: evalRes.shearStrengthIndex,
    bucklingIndex: evalRes.bucklingIndex,
    maxFailureIndex: evalRes.maxFailureIndex,
    governingMode: evalRes.governingMode,
    massPerLengthKgM: evalRes.massPerLengthKgM,
  };
}

export interface VtolSparLoadResult {
  boomY: number;
  boomForceN: number;
  momentNm: number;
  shearN: number;
  maxFailureIndex: number;
  governingMode: SparSectionCheck["governingMode"];
}

/**
 * Wing spar root bending and shear check under vertical takeoff hover thrust
 * from wing-mounted VTOL lift booms (one-half of total thrust per wing boom at
 * the chosen hover thrust-to-weight margin).
 */
export function vtolSparLoad(
  draft: Draft,
  tube: Tube,
  wing: Surface,
  boomOffsetM: number | null,
  takeoffKg: number,
  thrustMargin = 2.0
): VtolSparLoadResult | null {
  if (boomOffsetM === null) return null;
  const from = sparLine(wing)[0][1];
  const boomY = Math.abs(boomOffsetM);
  if (!(boomY > from + 1e-6)) return null;
  // Each wing boom carries half the total lift-rotor vertical thrust at takeoff.
  const boomForceN = 0.5 * takeoffKg * GRAVITY_MPS2 * thrustMargin;
  const armM = lengthOf(sparBetween(wing, from, boomY));
  const momentNm = boomForceN * armM;
  const res = evaluateSparSection(draft, tube, momentNm, boomForceN, 0);
  return {
    boomY,
    boomForceN,
    momentNm,
    shearN: boomForceN,
    maxFailureIndex: res.maxFailureIndex,
    governingMode: res.governingMode,
  };
}

/** Mass per unit length (kg/m) of the configured spar section (tube, box, or I-beam). */
export function sparMassPerLengthKgM(draft: Draft, tube: Tube): number {
  return evaluateSparSection(draft, tube, 0, 0, 0).massPerLengthKgM;
}
