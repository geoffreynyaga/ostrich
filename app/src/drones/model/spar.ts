import { z } from "zod";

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

/** What the spar needs entered, given the material chosen. */
export const sparFields = (draft: Draft): FieldSpec[] =>
  draft.choices[SPAR_MATERIAL.id] === NONE
    ? [SPAR_MATERIAL]
    : [SPAR_MATERIAL, SPAR_OUTER, SPAR_WALL, LOAD_FACTOR];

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
