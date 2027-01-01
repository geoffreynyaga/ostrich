import { eachWing, type Geometry } from "./designFields";
import { bodyCutAt, cutReach, stationAt } from "./geometry";
import { sectionHeights } from "./section";
import type { Solid } from "./spar";
import { MM_PER_M } from "./tube";

/** Lowest and highest inside point over one place seen from above. */
type Span = [low: number, high: number];

/**
 * A hollow volume that can hold equipment. Every spatial check reads only this,
 * so a pod or nacelle joins them by adding one entry to `enclosuresOf`.
 */
export interface Enclosure {
  id: string;
  name: string;
  /** Outer skin to outer skin in metres, or null beside the volume. */
  spanAt(x: number, y: number): Span | null;
}

export function enclosuresOf(geometry: Geometry): Enclosure[] {
  const { body, thickness } = geometry;
  const wings = thickness
    ? eachWing(geometry).flatMap(({ wing }): Enclosure[] => {
        if (!wing) return [];
        const heightsAt = sectionHeights(
          wing.airfoil,
          thickness,
          wing.incidenceDeg
        );
        const tip = wing.stations[wing.stations.length - 1].y;
        return [
          {
            id: wing.id,
            name: wing.label.toLowerCase(),
            spanAt: (x, y) => {
              const out = Math.abs(y);
              if (out > tip) return null;
              const at = stationAt(wing.stations, out);
              const share = (x - at.x) / at.chord;
              if (share < 0 || share > 1) return null;
              const [low, high] = heightsAt(share);
              return [at.z + low * at.chord, at.z + high * at.chord];
            },
          },
        ];
      })
    : [];
  return [
    ...(body
      ? [
          {
            id: "body",
            name: "body",
            spanAt: (x: number, y: number) => {
              const along = x - body.noseX;
              return along < 0 || along > body.length
                ? null
                : cutReach(bodyCutAt(body, along), Math.abs(y));
            },
          },
        ]
      : []),
    ...wings,
  ];
}

/** The volumes over one place, with the ones that touch joined together. */
export function spansAt(enclosures: Enclosure[], x: number, y: number): Span[] {
  const spans = enclosures
    .flatMap((enclosure) => {
      const span = enclosure.spanAt(x, y);
      return span ? [[...span] as Span] : [];
    })
    .sort((a, b) => a[0] - b[0]);
  return spans.reduce<Span[]>((joined, span) => {
    const last = joined[joined.length - 1];
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else joined.push(span);
    return joined;
  }, []);
}

export const isInside = (
  enclosures: Enclosure[],
  [x, y, z]: [number, number, number]
) =>
  spansAt(enclosures, x, y).some(([low, high]) => z > low && z < high);

/** Evenly spaced places from one end to the other, both included. */
const across = (from: number, to: number, steps: number) =>
  Array.from({ length: steps + 1 }, (_, i) => from + (i / steps) * (to - from));

/** The one of these spans that holds most of a box, or the nearest to it. */
const holding = (spans: Span[], low: number, high: number) =>
  spans.reduce<Span | null>((best, span) => {
    const shared = ([from, to]: Span) =>
      Math.min(to, high) - Math.max(from, low);
    return !best || shared(span) > shared(best) ? span : best;
  }, null);

/**
 * The height every place over a footprint has in common, near `z`. Null where
 * some of the footprint has no volume over it.
 */
export function roomOver(
  enclosures: Enclosure[],
  [x, y, z]: [number, number, number],
  [length, width]: [number, number],
  steps = 8
): Span | null {
  const room: Span = [-Infinity, Infinity];
  for (const at of across(x - length / 2, x + length / 2, steps))
    for (const out of across(y - width / 2, y + width / 2, steps)) {
      const span = holding(spansAt(enclosures, at, out), z, z);
      if (!span) return null;
      room[0] = Math.max(room[0], span[0]);
      room[1] = Math.min(room[1], span[1]);
    }
  return room;
}

export type Side = "above" | "below" | "ahead" | "behind" | "left" | "right";

export interface Exposure {
  /** How far a box stands out on each side, in mm. Sides inside are left out. */
  outMm: Partial<Record<Side, number>>;
  /** Height free over the whole footprint, or null where it has none. */
  roomMm: number | null;
}

const STEPS = 16;
const HALVINGS = 20;
/** Smaller than any drawing shows. */
const TOUCH_MM = 0.05;

/** The place between two where a test changes its answer. */
function edgeBetween(
  inside: number,
  outside: number,
  holds: (at: number) => boolean
) {
  let [good, bad] = [inside, outside];
  for (let i = 0; i < HALVINGS; i++) {
    const middle = (good + bad) / 2;
    if (holds(middle)) good = middle;
    else bad = middle;
  }
  return good;
}

/** How far a box stands out of the volumes that should hold it. */
export function exposureOf(
  enclosures: Enclosure[],
  { point, sizeMm }: Solid
): Exposure | null {
  if (!sizeMm) return null;
  const [x, y, z] = point;
  const [dx, dy, dz] = sizeMm.map((mm) => mm / 2 / MM_PER_M);
  const xs = across(x - dx, x + dx, STEPS);
  const ys = across(y - dy, y + dy, STEPS);
  const covered = (at: number, out: number) =>
    spansAt(enclosures, at, out).length > 0;
  const out: Record<Side, number> = {
    above: 0,
    below: 0,
    ahead: 0,
    behind: 0,
    left: 0,
    right: 0,
  };
  const grow = (side: Side, metres: number) => {
    out[side] = Math.max(out[side], metres * MM_PER_M);
  };

  for (const row of ys) {
    const inside = (at: number) => covered(at, row);
    const first = xs.findIndex(inside);
    if (first < 0) continue;
    const last = xs.findLastIndex(inside);
    if (first > 0)
      grow("ahead", edgeBetween(xs[first], xs[first - 1], inside) - xs[0]);
    if (last < STEPS)
      grow("behind", xs[STEPS] - edgeBetween(xs[last], xs[last + 1], inside));
    for (const at of xs) {
      const span = holding(spansAt(enclosures, at, row), z - dz, z + dz);
      if (!span) continue;
      grow("above", z + dz - span[1]);
      grow("below", span[0] - (z - dz));
    }
  }
  const rowInside = (row: number) => xs.some((at) => covered(at, row));
  const first = ys.findIndex(rowInside);
  if (first < 0) {
    return { outMm: {}, roomMm: null };
  }
  const last = ys.findLastIndex(rowInside);
  if (first > 0)
    grow("left", edgeBetween(ys[first], ys[first - 1], rowInside) - ys[0]);
  if (last < STEPS)
    grow("right", ys[STEPS] - edgeBetween(ys[last], ys[last + 1], rowInside));

  const room = roomOver(enclosures, point, [2 * dx, 2 * dy], STEPS);
  return {
    outMm: Object.fromEntries(
      Object.entries(out).filter(([, mm]) => mm > TOUCH_MM)
    ),
    roomMm: room && Math.max(0, room[1] - room[0]) * MM_PER_M,
  };
}
