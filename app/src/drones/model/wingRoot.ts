import { bodyCutAt, stationAt, type BodyLine, type Station } from "./geometry";

type Point = [number, number, number];
/** A place on a wing section, aft and up as shares of the chord. */
type OnSection = [number, number];

/** What settles where one half of a wing meets the body. */
interface Half {
  stations: Station[];
}

/** Half the width of the body `x` aft of and `z` above the wing root. */
export function skinHalfWidth(body: BodyLine, x: number, z: number): number {
  const { width, height, radius, centre } = bodyCutAt(body, x - body.noseX);
  const up = Math.abs(z - centre);
  if (radius === null)
    return height > 0
      ? (width / 2) * Math.sqrt(Math.max(0, 1 - (up / (height / 2)) ** 2))
      : 0;
  const over = Math.min(radius, Math.max(0, up - (height / 2 - radius)));
  return width / 2 - radius + Math.sqrt(radius ** 2 - over ** 2);
}

const HALVINGS = 40;

/** Smallest distance out, up to `far`, from which `clear` holds. */
function leastClear(far: number, clear: (y: number) => boolean): number {
  if (clear(0)) return 0;
  let [low, high] = [0, far];
  for (let step = 0; step < HALVINGS; step++) {
    const middle = (low + high) / 2;
    if (clear(middle)) high = middle;
    else low = middle;
  }
  return high;
}

/** The point of a wing at `on`, `y` out from the centreline on the right. */
export function wingPoint(half: Half, [along, up]: OnSection, y: number) {
  const { x, chord, z } = stationAt(half.stations, y);
  return [x + along * chord, y, z + up * chord] as Point;
}

/** Where a line along the span, at one place on the section, meets the skin. */
export function meetsSkin(half: Half, body: BodyLine, on: OnSection): Point {
  const y = leastClear(body.width / 2, (out) => {
    const [x, , z] = wingPoint(half, on, out);
    return out >= skinHalfWidth(body, x, z);
  });
  return wingPoint(half, on, y);
}

/**
 * The end of a wing on the skin of the body, as rows of points from the upper
 * edge to the lower one. The body curves, so this end is not flat. `loop` goes
 * once around the section from its leading edge, over the top first.
 */
export function rootFace(
  half: Half,
  body: BodyLine,
  loop: OnSection[],
  rows: number
): Point[][] {
  const tail = loop.length / 2;
  return Array.from({ length: rows + 1 }, (_, row) =>
    Array.from({ length: tail + 1 }, (__, at) => {
      const upper = loop[at];
      const lower = loop[(loop.length - at) % loop.length];
      const share = row / rows;
      return meetsSkin(half, body, [
        upper[0] + share * (lower[0] - upper[0]),
        upper[1] + share * (lower[1] - upper[1]),
      ]);
    })
  );
}

const AROUND = 16;

/**
 * How far out a round spar has to begin so that nothing of it is in the body.
 * Allows for the widest tube the wing has room for. `axis` has a point at each
 * bend, and a bend inside the body puts the start on the next straight length.
 */
export function sparStart(
  half: Half,
  body: BodyLine,
  thickness: number,
  axis: Point[]
): number {
  const lengths = axis.slice(1).map((to, i): [Point, Point] => [axis[i], to]);
  let start = 0;
  for (const [from, to] of lengths) {
    start = Math.max(from[1], straightStart(half, body, thickness, from, to));
    if (start <= to[1]) break;
  }
  return start;
}

function straightStart(
  half: Half,
  body: BodyLine,
  thickness: number,
  from: Point,
  to: Point
): number {
  const radius = (thickness * half.stations[0].chord) / 2;
  const along = to.map((n, i) => n - from[i]);
  const length = Math.hypot(...along);
  const [ax, ay, az] = along.map((n) => n / length);
  const flat = Math.hypot(ax, ay);
  const across: Point = [ay / flat, -ax / flat, 0];
  const up: Point = [-(az * ax) / flat, -(az * ay) / flat, flat];
  return leastClear(body.width / 2 + radius, (y) => {
    const middle = from.map(
      (n, i) => n + (along[i] * (y - from[1])) / along[1]
    );
    return Array.from({ length: AROUND }, (_, step) => {
      const angle = (step / AROUND) * 2 * Math.PI;
      return middle.map(
        (n, i) =>
          n + radius * (Math.cos(angle) * across[i] + Math.sin(angle) * up[i])
      );
    }).every(([x, out, z]) => out >= skinHalfWidth(body, x, z));
  });
}
