import type { Body, Geometry } from "./designFields";
import { drawnSize, overlaps, type Kind, type Part } from "./equipment";
import {
  bodyCutAt,
  bodyTopAt,
  bodyWidthAt,
  cutReach,
  roomBetween,
  stationAt,
} from "./geometry";
import type { Point } from "./mesh";
import { sectionHeights } from "./section";
import type { Solid } from "./spar";
import { MM_PER_M } from "./tube";

/*
 * Sizes of the printed rack, for drawing and spacing. They are usual workshop
 * figures. None is strength checked.
 */
const SHELF_M = 0.003;
const POST_M = 0.005;
/** Room between a part and the shelf over it. */
const SHELF_GAP_M = 0.002;

/** Keeps a part off the skin by less than any drawing shows. */
const TOUCH_M = 1e-6;

/** Parts light enough for a rack, from the lowest shelf up. */
const SHELVED: Kind[] = [
  "esc",
  "powerboard",
  "receiver",
  "companion",
  "computer",
];
/** What a suggested rack may stand over. Never fuel or a load that leaves. */
const UNDER_RACK: Kind[] = ["battery", ...SHELVED];

const metresOf = (part: Part) =>
  (drawnSize(part) ?? [0, 0, 0]).map((mm) => mm / MM_PER_M) as Point;

const spanAt = (body: Body, x: number, length: number): [number, number] => [
  x - body.noseX - length / 2,
  x - body.noseX + length / 2,
];

/** Whether two parts share any place seen from above. */
const underneath = (a: Part, b: Part) => {
  const [from, to] = [metresOf(a), metresOf(b)];
  return [0, 1].every(
    (axis) =>
      Math.abs(a.point[axis] - b.point[axis]) * 2 + 1e-9 < from[axis] + to[axis]
  );
};

/** Whether a part standing on the floor at `x` is inside the body. */
export function standsInside(body: Body, part: Part, x = part.point[0]) {
  const [length, width, height] = metresOf(part);
  const room = roomBetween(body, spanAt(body, x, length), part.point[1], width);
  return room !== null && room[0] + height + TOUCH_M <= room[1];
}

const NOSE_STEP_M = 0.005;

/** The foremost place at or behind `x` where a part stands inside the body. */
export function foremostStanding(body: Body, part: Part, x: number) {
  for (let at = x; at < body.noseX + body.length / 2; at += NOSE_STEP_M)
    if (standsInside(body, part, at)) return at;
  return x;
}

const RAIL_STEPS = 100;
const HALVINGS = 20;

/** Every stretch where the middle of a part can stand on the floor. */
export function floorStretches(body: Body, part: Part): [number, number][] {
  const fits = (x: number) => standsInside(body, part, x);
  const places = Array.from(
    { length: RAIL_STEPS + 1 },
    (_, i) => body.noseX + (i / RAIL_STEPS) * body.length
  );
  const edge = (inside: number, outside: number) => {
    let [good, bad] = [inside, outside];
    for (let i = 0; i < HALVINGS; i++) {
      const middle = (good + bad) / 2;
      if (fits(middle)) good = middle;
      else bad = middle;
    }
    return good;
  };
  const runs: [number, number][] = [];
  let start: number | null = null;
  places.forEach((x, i) => {
    const fit = fits(x);
    if (fit && start === null) start = i ? edge(x, places[i - 1]) : x;
    if (!fit && start !== null) {
      runs.push([start, edge(places[i - 1], x)]);
      start = null;
    }
  });
  if (start !== null) runs.push([start, places[RAIL_STEPS]]);
  return runs;
}

/** Height of the middle of a part that stands on the floor of the body. */
function floorHeight(body: Body, part: Part) {
  const [length, width, height] = metresOf(part);
  const [x, y] = part.point;
  const room = roomBetween(body, spanAt(body, x, length), y, width);
  const cut = bodyCutAt(body, x - body.noseX);
  const floor = room ? room[0] : cut.centre - cut.height / 2;
  return floor + height / 2 + TOUCH_M;
}

/**
 * Puts every part inside the body on its floor. Electronics that share their
 * place with another part go on a shelf over it.
 */
export function settle(body: Body | null, parts: Part[]) {
  if (!body) return;
  const standing = parts
    .filter(({ seat }) => seat === "floor")
    .sort((a, b) => SHELVED.indexOf(a.kind) - SHELVED.indexOf(b.kind));
  standing.forEach((part, i) => {
    const half = metresOf(part)[2] / 2;
    part.point = [part.point[0], part.point[1], floorHeight(body, part)];
    delete part.shelfOver;
    if (!SHELVED.includes(part.kind)) return;
    for (const lower of standing.slice(0, i)) {
      if (!underneath(part, lower)) continue;
      const top = lower.point[2] + metresOf(lower)[2] / 2;
      const height = top + SHELF_GAP_M + SHELF_M + half;
      if (height <= part.point[2]) continue;
      part.point[2] = height;
      part.shelfOver = lower.id;
    }
  });
}

/** The boxes of one printed rack, in metres and mm like a part. */
export interface Rack {
  /** The parts it holds and stands over. */
  ids: string[];
  shelves: Solid[];
  posts: Solid[];
  /** Everything it holds, with its posts. */
  outside: Solid & { sizeMm: Point };
}

const boxOf = (low: Point, high: Point) => ({
  point: low.map((at, i) => (at + high[i]) / 2) as Point,
  sizeMm: low.map((at, i) => (high[i] - at) * MM_PER_M) as Point,
});

/** The racks under all parts that stand over others. */
export function racksOf(body: Body | null, parts: Part[]): Rack[] {
  if (!body) return [];

  const byId = new Map(parts.map((part) => [part.id, part]));
  const stacks = new Map<string, Part[]>();
  for (const part of parts) {
    if (!part.shelfOver) continue;
    let base = part;
    while (base.shelfOver && byId.has(base.shelfOver))
      base = byId.get(base.shelfOver)!;
    stacks.set(base.id, [...(stacks.get(base.id) ?? [base]), part]);
  }
  return [...stacks.values()].map((held) => {
    const edge = (axis: number, side: 1 | -1) =>
      side *
      Math.max(
        ...held.map(
          (part) => side * part.point[axis] + metresOf(part)[axis] / 2
        )
      );
    const low: Point = [edge(0, -1) - POST_M, edge(1, -1), edge(2, -1)];
    const high: Point = [edge(0, 1) + POST_M, edge(1, 1), edge(2, 1)];
    const levels = held
      .filter(({ shelfOver }) => shelfOver)
      .map((part) => part.point[2] - metresOf(part)[2] / 2);
    const top = Math.max(...levels) - SHELF_M;
    /** The skin curves up towards the ends, so each post finds its own floor. */
    const footAt = (x: number, y: number) =>
      roomBetween(body, spanAt(body, x, POST_M), y, POST_M)?.[0] ?? low[2];
    return {
      ids: held.map(({ id }) => id),
      shelves: levels.map((level) =>
        boxOf([low[0], low[1], level - SHELF_M], [high[0], high[1], level])
      ),
      posts: [low[0], high[0] - POST_M].flatMap((x) =>
        [low[1], high[1] - POST_M].map((y) =>
          boxOf(
            [x, y, footAt(x + POST_M / 2, y + POST_M / 2)],
            [x + POST_M, y + POST_M, top]
          )
        )
      ),
      outside: boxOf(low, high),
    };
  });
}

/** Whether a rack fits the body, with room for its posts to reach the floor. */
export function rackInside(body: Body, { outside, shelves }: Rack) {
  const [length, width, height] = outside.sizeMm.map((mm) => mm / MM_PER_M);
  const [x, y, z] = outside.point;
  const room = roomBetween(body, spanAt(body, x, length), y, width);
  const lowest = Math.min(...shelves.map(({ point }) => point[2]));
  return room !== null && room[0] < lowest && z + height / 2 <= room[1];
}

const STEP_M = 0.005;
const TRIES = 200;

/**
 * Finds the nearest clear floor for each suggested part on the centreline.
 * Electronics with no clear floor left go on a rack. Positions a person set
 * never move.
 */
export function standClear(
  body: Body,
  parts: Part[],
  isFree: (id: string) => boolean,
  /** What else is in the way of a part. */
  obstacles: (part: Solid) => Solid[]
) {
  const standing = parts.filter(({ seat }) => seat === "floor");
  const settled = standing.filter(({ provisional }) => !provisional);
  for (const part of standing) {
    if (!part.provisional) continue;
    const from = part.point[0];
    const find = (clear: (trial: Part) => boolean) => {
      for (let i = 0; i < TRIES; i++) {
        const x = from + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * STEP_M;
        const trial = { ...part, point: [x, part.point[1], 0] as Point };
        if (clear(trial)) return x;
      }
      return null;
    };
    const misses = (trial: Part) => {
      const solid = { point: trial.point, sizeMm: drawnSize(trial) };
      return !obstacles(solid).some((other) => overlaps(solid, other));
    };
    if (part.point[1] === 0 && isFree(part.id)) {
      const x =
        find((trial) => {
          if (!standsInside(body, trial)) return false;
          if (settled.some((other) => underneath(trial, other))) return false;
          trial.point[2] = floorHeight(body, trial);
          return misses(trial);
        }) ??
        (SHELVED.includes(part.kind)
          ? find((trial) => {
              const stack = [...settled.map((other) => ({ ...other })), trial];
              settle(body, stack);
              const rack = racksOf(body, stack).find(({ ids }) =>
                ids.includes(trial.id)
              );
              return (
                rack !== undefined &&
                rackInside(body, rack) &&
                stack
                  .filter(({ id }) => rack.ids.includes(id))
                  .every(({ kind }) => UNDER_RACK.includes(kind)) &&
                stack.every(
                  (other) =>
                    rack.ids.includes(other.id) ||
                    !overlaps(rack.outside, {
                      point: other.point,
                      sizeMm: drawnSize(other),
                    })
                ) &&
                misses(trial)
              );
            })
          : null);
      if (x !== null) part.point = [x, 0, part.point[2]];
    }
    settled.push(part);
  }
}

/** Upper surface over the middle of the wing at `y`, along the chord. */
function wingTop({ wing, thickness }: Geometry, y: number) {
  if (!wing) return null;
  const tip = wing.stations[wing.stations.length - 1].y;
  const { x, z, chord } = stationAt(wing.stations, Math.min(tip, Math.abs(y)));
  const heights = sectionHeights(
    wing.airfoil,
    thickness ?? 0,
    wing.incidenceDeg
  );
  return (at: number) => {
    const share = (at - x) / chord;
    return share < 0 || share > 1 ? null : z + heights(share)[1] * chord;
  };
}

const SAMPLES = 8;

/** The highest and lowest outer surface under a part on top of the aircraft. */
function topUnder(
  { body }: Geometry,
  part: Part,
  x: number,
  y: number,
  overWing: ReturnType<typeof wingTop>
) {
  const length = metresOf(part)[0];
  const heights = Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const at = x + (i / SAMPLES - 0.5) * length;
    if (body && Math.abs(y) < bodyWidthAt(body, at) / 2)
      return cutReach(bodyCutAt(body, at - body.noseX), Math.abs(y))![1];
    return overWing?.(at) ?? null;
  });
  const known = heights.filter((height) => height !== null);
  return {
    whole: known.length === heights.length,
    top: known.length ? Math.max(...known) : 0,
    drop: known.length ? Math.max(...known) - Math.min(...known) : 0,
  };
}

/** Puts a part that sits on top of the aircraft against the skin under it. */
export function settleOnTop(geometry: Geometry, parts: Part[]) {
  for (const part of parts) {
    if (part.seat !== "top") continue;
    const [x, y] = part.point;
    const { top } = topUnder(geometry, part, x, y, wingTop(geometry, y));
    part.point = [x, y, top + metresOf(part)[2] / 2];
  }
}

/** Whether a part sits on the body rather than the wing. */
export const onBody = ({ body }: Geometry, { point: [x, y] }: Part) =>
  body !== null && Math.abs(y) < bodyWidthAt(body, x) / 2;

/** Batteries, and the parts their direct current wires run to. */
const DC_POWER: Kind[] = ["battery", "esc", "powerboard"];
/** What a suggested GPS also keeps away from, for vibration. */
const SHAKES: Kind[] = ["motor", "lift"];
/**
 * Closest a compass goes to a battery or its wiring in any direction.
 * @link https://ardupilot.org/copter/docs/common-installing-3dr-ublox-gps-compass-module.html
 */
export const COMPASS_GAP_M = 0.1;
const PLACES = 100;
/** Steepest skin that takes a flat part, over its length. */
const LEVEL = 0.05;

/** The nearest of some kinds of part to a GPS, and the room between them. */
export function nearestTo(gps: Part, parts: Part[], kinds = DC_POWER) {
  const own = metresOf(gps);
  let nearest: { part: Part; apart: number } | null = null;
  for (const part of parts) {
    if (!kinds.includes(part.kind)) continue;
    const size = metresOf(part);
    const apart = Math.hypot(
      ...gps.point.map((at, axis) =>
        Math.max(
          0,
          Math.abs(at - part.point[axis]) - (size[axis] + own[axis]) / 2
        )
      )
    );
    if (!nearest || apart < nearest.apart) nearest = { part, apart };
  }
  return nearest;
}

const SPAN_PLACES = 20;

/**
 * Where a GPS goes: the place nearest to `idealX` on the centreline that is
 * clear of power parts, on level skin and off every tail surface. Without a
 * body it may move out along the wing. The clearest place when none is far
 * enough, and null when nowhere is level.
 */
export function clearTop(
  geometry: Geometry,
  gps: Part,
  parts: Part[],
  idealX: number
): Point | null {
  const { body, wing, surfaces } = geometry;
  if (!wing) return null;
  const [length, , height] = metresOf(gps);
  const covered = (x: number) =>
    surfaces.some(
      ({ stations: [inner], pairY }) =>
        !pairY &&
        inner.y === 0 &&
        x + length / 2 > inner.x &&
        x - length / 2 < inner.x + inner.chord
    );
  const tip = wing.stations[wing.stations.length - 1].y;
  const rows = body
    ? [0]
    : Array.from({ length: SPAN_PLACES }, (_, i) => (i / SPAN_PLACES) * tip);
  let best: { point: Point; apart: number } | null = null;
  for (const y of rows) {
    const at = stationAt(wing.stations, y);
    const [from, along] = body
      ? [body.noseX, body.length]
      : [at.x, at.chord];
    const overWing = wingTop(geometry, y);
    for (let i = 0; i <= PLACES; i++) {
      const x = from + (i / PLACES) * along;
      if (covered(x)) continue;
      if (body && bodyWidthAt(body, x) < length) continue;
      if (body && (overWing?.(x) ?? -Infinity) > bodyTopAt(body, x)) continue;
      const { whole, top, drop } = topUnder(geometry, gps, x, y, overWing);
      if (!whole || drop > LEVEL * length) continue;
      const point: Point = [x, y, top + height / 2];
      const own = { point, sizeMm: drawnSize(gps) };
      if (
        parts.some(
          (part) =>
            part !== gps &&
            overlaps(own, { point: part.point, sizeMm: drawnSize(part) })
        )
      )
        continue;
      const near = nearestTo({ ...gps, point }, parts, [...DC_POWER, ...SHAKES]);
      const apart = Math.min(near?.apart ?? Infinity, COMPASS_GAP_M);
      const closer =
        best !== null &&
        best.point[1] === y &&
        apart === best.apart &&
        Math.abs(x - idealX) < Math.abs(best.point[0] - idealX);
      if (!best || apart > best.apart + 1e-9 || closer) best = { point, apart };
    }
    if (best && best.apart >= COMPASS_GAP_M) break;
  }
  return best?.point ?? null;
}
