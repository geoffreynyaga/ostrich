import { worldFaces } from "./features";
import {
  bodyCentreAt,
  bodyCutAt,
  bodyCuts,
  bodyTopAt,
  cutRing,
  stationsBetween,
} from "./geometry";
import type { Body, Geometry, Surface } from "./designFields";
import { meetsSkin, rootFace } from "./wingRoot";
import {
  isWing,
  incidenceRise,
  sectionLoop,
  SMOOTH_SECTION,
  surfaceThickness,
} from "./section";

/** Aft, right and up, in metres. */
export type Point = [number, number, number];
/** Corners in order around a flat face, anticlockwise seen from outside. */
export type Face = Point[];

/** How finely to cut the shape into flat faces. */
export interface Detail {
  section: number;
  span: number;
  ring: number;
  lengthwise: number;
}

/** Few enough faces for a CAD file that can still be edited. */
const COARSE: Detail = { section: 8, span: 10, ring: 20, lengthwise: 18 };
/** Enough faces for curves to look smooth on screen. */
export const SMOOTH: Detail = {
  section: SMOOTH_SECTION,
  span: 2,
  ring: 64,
  lengthwise: 64,
};

export type SectionLoop = [number, number][];

const subtract = (a: Point, b: Point): Point => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];

export const dot = (a: Point, b: Point): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const average = (points: Point[]): Point =>
  [0, 1, 2].map(
    (axis) =>
      points.reduce((sum, point) => sum + point[axis], 0) / points.length
  ) as Point;

/** Newell's sum: along the normal, with a length of twice the face's area. */
export const normalOf = (face: Face): Point =>
  face.reduce<Point>(
    ([x, y, z], a, index) => {
      const b = face[(index + 1) % face.length];
      return [
        x + (a[1] - b[1]) * (a[2] + b[2]),
        y + (a[2] - b[2]) * (a[0] + b[0]),
        z + (a[0] - b[0]) * (a[1] + b[1]),
      ];
    },
    [0, 0, 0]
  );

/** Turns `face` so that it looks away from `inside`. */
const outward = (face: Face, inside: Point): Face =>
  dot(normalOf(face), subtract(average(face), inside)) < 0
    ? [...face].reverse()
    : face;

/** Faces between neighbouring rings of points. */
const skin = (rings: Point[][]): Face[] =>
  rings.slice(1).flatMap((ring, index) => {
    const before = rings[index];
    const inside = average([...before, ...ring]);
    return ring.map((point, at) => {
      const next = (at + 1) % ring.length;
      return outward([before[at], before[next], ring[next], point], inside);
    });
  });

/** Heights of the body's top and centreline where a surface joins it. */
export function seatOf(
  { id, stations: [root], seatZ }: Pick<Surface, "id" | "stations" | "seatZ">,
  body: Body | null
) {
  if (seatZ !== undefined) return { base: seatZ, centre: seatZ };
  const middle = root.x + root.chord / 2;
  return {
    base: body ? bodyTopAt(body, middle) : 0,
    // A wing sets its own height, so a raised tail lifts every other surface.
    centre: body && !isWing({ id }) ? bodyCentreAt(body, middle) : 0,
  };
}

/** Both halves of a level surface, both fins of a pair, or a single fin. */
export const sidesOf = ({
  vertical,
  pairY,
}: Pick<Surface, "vertical" | "pairY">): (1 | -1)[] =>
  vertical && !pairY ? [1] : [1, -1];

/**
 * How far out the root of the wing clears the whole body, or zero when the
 * wing runs through to the other side.
 */
export function rootSide(wing: Surface, body: Body | null, loop: SectionLoop) {
  const tip = wing.stations[wing.stations.length - 1].y;
  if (!body || body.width / 2 >= tip) return 0;
  return Math.max(...loop.map((on) => meetsSkin(wing, body, on)[1]));
}

const mirrored = ([x, y, z]: Point, side: 1 | -1): Point => [x, side * y, z];

function surfaceFaces(
  surface: Surface,
  thickness: number,
  body: Body | null,
  detail: Detail
): Face[] {
  const { vertical, pairY = 0 } = surface;
  const loop = sectionLoop(
    surface.airfoil,
    surfaceThickness(surface, thickness),
    detail.section,
    surface.incidenceDeg
  );
  const tip = surface.stations[surface.stations.length - 1];
  // Tail surfaces run through the body. Only a wing stops at its skin.
  const from = isWing(surface) ? rootSide(surface, body, loop) : 0;
  const stations = from
    ? stationsBetween(surface.stations, from, tip.y)
    : surface.stations;
  const onSkin = from
    ? rootFace(surface, body!, loop, Math.ceil(detail.section / 5))
    : null;
  const [root] = stations;
  const { base, centre } = seatOf(surface, body);

  const cuts = stations.slice(1).flatMap((outer, index) => {
    const inner = stations[index];
    const steps = Math.max(
      1,
      Math.round(((outer.y - inner.y) / tip.y) * detail.span)
    );
    return Array.from({ length: steps }, (_, step) => {
      const share = (step + 1) / steps;
      return {
        y: inner.y + share * (outer.y - inner.y),
        x: inner.x + share * (outer.x - inner.x),
        chord: inner.chord + share * (outer.chord - inner.chord),
        z: inner.z + share * (outer.z - inner.z),
      };
    });
  });
  const sections = [root, ...cuts];

  const half = (side: 1 | -1): Face[] => {
    const rings = sections.map(({ x, y, z, chord }) =>
      loop.map(([along, out]): Point =>
        vertical
          ? [x + along * chord, side * pairY + out * chord, base + y]
          : [x + along * chord, side * y, centre + z + out * chord]
      )
    );
    const last = rings[rings.length - 1];
    const cap = outward(last, average(rings[0]));
    if (onSkin) {
      const rows = onSkin.map((row) => row.map((at) => mirrored(at, side)));
      const lower = rows[rows.length - 1].slice(1, -1).reverse();
      rings[0] = [...rows[0], ...lower];
      return [
        ...skin(rings).flatMap(flat),
        cap,
        ...rows
          .slice(1)
          .flatMap((row, i) =>
            row
              .slice(1)
              .flatMap((point, at) =>
                flat([rows[i][at], rows[i][at + 1], point, row[at]]).map(
                  (face) => outward(face, average(last))
                )
              )
          ),
      ];
    }
    if (!vertical)
      return [
        ...skin(rings),
        cap,
        ...(root.y > 0 ? [outward(rings[0], average(last))] : []),
      ];
    // The fin carries on down into the body, where the body hides it.
    const foot = rings[0].map(([x, y]): Point => [x, y, centre]);
    return [...skin(base > centre ? [foot, ...rings] : rings), cap];
  };
  return sidesOf(surface).flatMap(half);
}

/** How far a corner may lie off the plane of a face, in metres. */
const FLAT = 1e-9;

/** Splits a face in two unless it is flat, and drops one without an area. */
function flat(face: Face): Face[] {
  const corners = face.filter(
    (point, index) => point.join() !== face[(index + 1) % face.length].join()
  );
  if (corners.length < 4) return corners.length < 3 ? [] : [corners];
  const [a, b, c, d] = corners;
  const normal = normalOf(corners);
  const off = corners.map((point) => Math.abs(dot(normal, subtract(point, a))));
  if (Math.max(...off) <= FLAT * Math.hypot(...normal)) return [corners];
  return [
    [a, b, c],
    [a, c, d],
  ];
}

function bodyFaces(body: Body, { ring, lengthwise }: Detail): Face[] {
  const rings = bodyCuts(body, lengthwise).map((along) => {
    const cut = bodyCutAt(body, along);
    return cutRing(cut, ring).map(([y, z]): Point => [
      body.noseX + along,
      y,
      cut.centre + z,
    ]);
  });
  const ends = [rings[0], rings[rings.length - 1]];
  return [
    ...skin(rings).flatMap(flat),
    ...ends.flatMap((end, at) => flat(outward(end, average(ends[1 - at])))),
  ];
}

/** The outside of each part of the aircraft as flat faces. */
export function partFaces(
  { wing, surfaces, body, features }: Geometry,
  thickness: number,
  detail = COARSE
): { id: string; faces: Face[] }[] {
  return [
    ...[wing, ...surfaces]
      .filter((part) => part !== null)
      .map((part) => ({
        id: part.id,
        faces: surfaceFaces(part, thickness, body, detail),
      })),
    ...(features?.bodies.map(part => ({ id: part.id, faces: worldFaces(part) })) ?? []),
    ...(body ? [{ id: "body", faces: bodyFaces(body, detail) }] : []),
  ];
}

/** The outside of the aircraft as flat faces. */
export const meshOf = (geometry: Geometry, thickness: number): Face[] =>
  partFaces(geometry, thickness).flatMap(({ faces }) => faces);

const ROOT_STEPS = 12;

/** The edge of each half of a wing that stops at the body, from above. */
export function wingHalves(wing: Surface, body: Body): Point[][] {
  const { stations } = wing;
  const rise = (share: number) => incidenceRise(wing.incidenceDeg ?? 0, share);
  const root = Array.from({ length: ROOT_STEPS + 1 }, (_, i) => {
    const share = 1 - i / ROOT_STEPS;
    return meetsSkin(wing, body, [share, rise(share)]);
  });
  const outer = stations.filter(
    ({ y }) => y > Math.max(...root.map(([, out]) => out))
  );
  const right: Point[] = [
    ...outer.map(({ x, y, z, chord }): Point => [x, y, z + rise(0) * chord]),
    ...outer
      .map(({ x, y, z, chord }): Point => [x + chord, y, z + rise(1) * chord])
      .reverse(),
    ...root,
  ];
  return [right, right.map((at) => mirrored(at, -1)).reverse()];
}

/** Edges of each surface, for drawing a shape without hiding lines. */
export function outlinesOf({ wing, surfaces, body }: Geometry): Point[][] {
  const parts = [wing, ...surfaces].filter((part) => part !== null);
  const split = parts.filter(
    (part) =>
      body &&
      isWing(part) &&
      rootSide(part, body, [
        [0, 0],
        [1, 0],
      ]) > 0
  );
  const through = parts
    .filter((part) => !split.includes(part))
    .flatMap((part) => {
      const { stations, vertical, pairY = 0, incidenceDeg = 0 } = part;
      const { base, centre } = seatOf(part, body);
      const at = (x: number, y: number, z: number, side: number): Point =>
        vertical ? [x, side * pairY, base + y] : [x, side * y, centre + z];
      const edge = (side: number) => [
        ...stations.map(({ x, y, z, chord }) =>
          at(x, y, z + incidenceRise(incidenceDeg, 0) * chord, side)
        ),
        ...stations
          .map(({ x, y, z, chord }) =>
            at(x + chord, y, z + incidenceRise(incidenceDeg, 1) * chord, side)
          )
          .reverse(),
      ];
      return vertical || stations[0].y > 0
        ? sidesOf(part).map(edge)
        : [[...edge(1), ...edge(-1).reverse()]];
    });
  return [...split.flatMap((part) => wingHalves(part, body!)), ...through];
}

/** Millimetres, separate named solids, including the custom mounting parts. */
export function airframeStl(geometry: Geometry, thickness: number) {
  if (geometry.features?.error) throw Error(geometry.features.error);
  return partFaces(geometry, thickness, SMOOTH).map(({id,faces})=>{
    const lines = ["solid "+id];
    for(const face of faces) for(let i=1;i<face.length-1;i++){
      const tri=[face[0],face[i],face[i+1]];
      const normal=normalOf(tri);
      const length=Math.hypot(...normal);
      if(!length) continue;
      lines.push("facet normal "+normal.map(n=>n/length).join(" "),"outer loop",
        ...tri.map(p=>"vertex "+p.map(n=>n*1000).join(" ")),"endloop","endfacet");
    }
    return [...lines,"endsolid "+id].join("\n");
  }).join("\n");
}
