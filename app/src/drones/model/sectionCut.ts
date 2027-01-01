import type { Point } from "./mesh";

/** A point on a fore and aft cut: aft, then up, in metres. */
export type CutPoint = [number, number];

/** Keeps the cut off corners that lie exactly on it, such as a wing root. */
const NUDGE_M = 1e-6;
const key = ([x, z]: CutPoint) =>
  `${Math.round(x * 1e6)},${Math.round(z * 1e6)}`;

/**
 * The outlines where triangles cross the upright plane `cutM` right of the
 * centreline. It reads only triangles, so any closed solid can be cut.
 */
export function cutLoops(corners: Point[], cutM: number): CutPoint[][] {
  const level = cutM + NUDGE_M;
  const next = new Map<string, { at: CutPoint; to: string[] }>();
  const join = (a: CutPoint, b: CutPoint) => {
    const [from, to] = [key(a), key(b)];
    if (from === to) return;
    for (const [id, at, other] of [
      [from, a, to],
      [to, b, from],
    ] as const) {
      const found = next.get(id);
      if (found) found.to.push(other);
      else next.set(id, { at, to: [other] });
    }
  };
  for (let i = 0; i + 2 < corners.length; i += 3) {
    const crossings: CutPoint[] = [];
    for (let side = 0; side < 3; side++) {
      const a = corners[i + side];
      const b = corners[i + ((side + 1) % 3)];
      if (a[1] < level === b[1] < level) continue;
      const share = (level - a[1]) / (b[1] - a[1]);
      crossings.push([
        a[0] + share * (b[0] - a[0]),
        a[2] + share * (b[2] - a[2]),
      ]);
    }
    if (crossings.length === 2) join(crossings[0], crossings[1]);
  }
  const loops: CutPoint[][] = [];
  const take = (from: string, to: string) => {
    for (const [a, b] of [
      [from, to],
      [to, from],
    ]) {
      const links = next.get(a)!.to;
      links.splice(links.indexOf(b), 1);
    }
  };
  for (const [start, node] of next)
    while (node.to.length) {
      const loop = [node.at];
      let at = start;
      for (;;) {
        const [to] = next.get(at)!.to;
        if (!to) break;
        take(at, to);
        at = to;
        if (at === start) break;
        loop.push(next.get(at)!.at);
      }
      if (at === start && loop.length > 2) loops.push(loop);
    }
  return loops;
}

/** Lowest and highest point of the outlines at one place along the cut. */
function heightsAt(loops: CutPoint[][], x: number): CutPoint | null {
  const heights = loops.flatMap((loop) =>
    loop.flatMap((a, i) => {
      const b = loop[(i + 1) % loop.length];
      if (a[0] <= x === b[0] <= x) return [];
      return [a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])];
    })
  );
  return heights.length ? [Math.min(...heights), Math.max(...heights)] : null;
}

const SAMPLES = 16;

/**
 * Least space above and below a part inside the outlines, in metres, negative
 * where the part comes through. Null when part of its length has no skin.
 */
export function roomIn(
  loops: CutPoint[][],
  { from, to }: { from: CutPoint; to: CutPoint }
): { above: number; below: number } | null {
  let above = Infinity;
  let below = Infinity;
  for (let i = 0; i <= SAMPLES; i++) {
    const heights = heightsAt(loops, from[0] + (i / SAMPLES) * (to[0] - from[0]));
    if (!heights) return null;
    above = Math.min(above, heights[1] - to[1]);
    below = Math.min(below, from[1] - heights[0]);
  }
  return { above, below };
}
