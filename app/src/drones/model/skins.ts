import type { Body, Geometry, Surface } from "./designFields";
import {
  bodyCutAt,
  bodyCuts,
  stationAt,
  stationsBetween,
  type BodyCut,
} from "./geometry";
import {
  dot,
  normalOf,
  rootSide,
  seatOf,
  sidesOf,
  type Point,
} from "./mesh";
import { sectionLoop, SMOOTH_SECTION, surfaceThickness } from "./section";
import { chordParameters } from "./spline";
import { rootFace, wingPoint } from "./wingRoot";

/** A four-sided piece of smooth surface through a grid of points, in metres. */
export interface Patch {
  points: Point[][];
  /** Where each row and each column lies, from 0 to 1. */
  rows: number[];
  columns: number[];
}

const turned = <T>(grid: T[][]): T[][] =>
  grid[0].map((_, j) => grid.map((row) => row[j]));

/** Turns a patch so that it looks away from `inside`. */
function facing({ points, rows, columns }: Patch, inside: Point): Patch {
  const i = Math.max(0, Math.floor(points.length / 2) - 1);
  const j = Math.max(0, Math.floor(points[0].length / 2) - 1);
  const corner = points[i][j];
  const normal = normalOf([
    corner,
    points[i + 1][j],
    points[i + 1][j + 1],
    points[i][j + 1],
  ]);
  const out = corner.map((n, axis) => n - inside[axis]) as Point;
  return dot(normal, out) > 0
    ? { points, rows, columns }
    : { points: turned(points), rows: columns, columns: rows };
}

/** One half of a surface, or all of an upright one. */
function halfPatches(
  surface: Surface,
  thickness: number,
  { base, centre }: ReturnType<typeof seatOf>,
  side: 1 | -1
): Patch[] {
  const { airfoil, stations, vertical, pairY = 0 } = surface;
  const loop = sectionLoop(
    airfoil,
    surfaceThickness(surface, thickness),
    SMOOTH_SECTION,
    surface.incidenceDeg
  );
  const tail = loop.findIndex(([along]) => along === 1);
  const sides = [
    loop.slice(0, tail + 1),
    [loop[0], ...loop.slice(tail).reverse()],
  ];
  return sides.flatMap((outline) => {
    const cuts = stations.map(({ x, y, z, chord }) =>
      outline.map(
        ([along, out]): Point =>
          vertical
            ? [x + along * chord, side * pairY + out * chord, base + y]
            : [x + along * chord, side * y, centre + z + out * chord]
      )
    );
    // The fin carries on down into the body, where the body hides it.
    if (vertical && base > centre)
      cuts.unshift(cuts[0].map(([x, y]) => [x, y, centre]));
    return cuts.slice(1).map((cut, i) => {
      const points = [cuts[i], cut];
      const [front, rear] = [cut[0], cut[cut.length - 1]];
      return facing(
        { points, rows: [0, 1], columns: chordParameters(points) },
        front.map((n, axis) => (n + rear[axis]) / 2) as Point
      );
    });
  });
}

const surfacePatches = (
  surface: Surface,
  thickness: number,
  body: Body | null,
  sides = sidesOf(surface)
) =>
  sides.flatMap((side) =>
    halfPatches(surface, thickness, seatOf(surface, body), side)
  );

/** The slice of one half of a surface between two distances out, in metres. */
export function surfaceSlice(
  surface: Surface,
  thickness: number,
  body: Body | null,
  [from, to]: [number, number],
  side: 1 | -1
): Patch[] {
  const { base, centre } = seatOf(surface, body);
  return halfPatches(
    {
      ...surface,
      stations: [from, to].map((y) => stationAt(surface.stations, y)),
    },
    thickness,
    // Seated at its own base, a slice of the fin does not reach into the body.
    { base, centre: surface.vertical ? base : centre },
    side
  );
}

const ROOT_ROWS = 8;

/**
 * One half of the wing between two distances out, in metres. It ends on the
 * curved skin of the body where `from` is null.
 */
export function wingLength(
  wing: Surface,
  thickness: number,
  body: Body | null,
  [from, to]: [number | null, number],
  side: 1 | -1
): Patch[] {
  const loop = sectionLoop(
    wing.airfoil,
    thickness,
    SMOOTH_SECTION,
    wing.incidenceDeg
  );
  const start = from ?? rootSide(wing, body, loop);
  const onSide = (rows: Point[][]) =>
    rows.map((row) => row.map(([x, y, z]): Point => [x, side * y, z]));
  const root =
    from === null && body
      ? onSide(rootFace(wing, body, loop, ROOT_ROWS))
      : null;
  const tail = loop.length / 2;
  const edges = [
    loop.slice(0, tail + 1),
    [loop[0], ...loop.slice(tail).reverse()],
  ];
  const cuts = edges.map((edge, lower) => {
    const rows = onSide(
      stationsBetween(wing.stations, start, to).map(({ y }) =>
        edge.map((on) => wingPoint(wing, on, y))
      )
    );
    if (root) rows[0] = root[lower ? ROOT_ROWS : 0];
    return rows;
  });
  const columns = chordParameters(cuts.flat());
  const middle = (row: Point[]) =>
    row[0].map((n, axis) => (n + row[row.length - 1][axis]) / 2) as Point;
  const sides = cuts.flatMap((rows) =>
    rows
      .slice(1)
      .map((row, i) =>
        facing({ points: [rows[i], row], rows: [0, 1], columns }, middle(row))
      )
  );
  return root
    ? [
        ...sides,
        facing(
          { points: root, rows: root.map((_, i) => i / ROOT_ROWS), columns },
          middle(cuts[0][cuts[0].length - 1])
        ),
      ]
    : sides;
}

const CUTS = 120;
const AROUND = 16;

/** Points on one of the four sides of a cut, from mid-corner to mid-corner. */
function sideOf({ width, height, radius }: BodyCut, side: number) {
  const turn = (side * Math.PI) / 2;
  const level = side % 2 === 0;
  return Array.from({ length: AROUND + 1 }, (_, step): [number, number] => {
    const share = step / AROUND - 0.5;
    if (radius === null) {
      const angle = turn + (share * Math.PI) / 2;
      return [(width / 2) * Math.cos(angle), (height / 2) * Math.sin(angle)];
    }
    const [out, along] = level
      ? [width / 2, height / 2]
      : [height / 2, width / 2];
    const straight = along - radius;
    const from = share * (2 * straight + (Math.PI / 2) * radius);
    const past = Math.max(0, Math.abs(from) - straight);
    const angle = radius ? past / radius : 0;
    const off = out - radius * (1 - Math.cos(angle));
    const up =
      Math.sign(from) *
      (Math.min(Math.abs(from), straight) + radius * Math.sin(angle));
    return [
      off * Math.cos(turn) - up * Math.sin(turn),
      off * Math.sin(turn) + up * Math.cos(turn),
    ];
  });
}

/** Four sides that meet along the middle of the corners. */
function bodyPatches(body: Body): Patch[] {
  const cuts = bodyCuts(body, CUTS).map((along) => ({
    x: body.noseX + along,
    ...bodyCutAt(body, along),
  }));
  const sides = [0, 1, 2, 3].map((side) =>
    cuts.map((cut) =>
      sideOf(cut, side).map(([y, z]): Point => [cut.x, y, cut.centre + z])
    )
  );
  const rows = chordParameters(sides.flatMap(turned));
  const columns = sides[0][0].map((_, step) => step / AROUND);
  const middle = cuts[Math.floor(cuts.length / 2) - 1];
  return sides.map((points) =>
    facing({ points, rows, columns }, [middle.x, 0, middle.centre])
  );
}

/** The outside of each part of the aircraft as smooth surfaces. */
export const partSkins = (
  { wing, surfaces, body }: Geometry,
  thickness: number
): { name: string; patches: Patch[] }[] => [
  ...(body ? [{ name: "Fuselage", patches: bodyPatches(body) }] : []),
  ...[wing, ...surfaces]
    .filter((part) => part !== null)
    .flatMap((part) =>
      part.pairY || part.stations[0].y > 0
        ? sidesOf(part).map((side) => ({
            name: `${part.label}, ${side < 0 ? "left" : "right"}`,
            patches: surfacePatches(part, thickness, body, [side]),
          }))
        : [
            {
              name: part.label,
              patches: surfacePatches(part, thickness, body),
            },
          ]
    ),
];
