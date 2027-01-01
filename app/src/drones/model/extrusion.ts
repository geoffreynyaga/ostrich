import { Earcut } from "three/src/extras/Earcut.js";
import type { Face, Point } from "./mesh";

export type UV = [number, number];
export const planes = {
  Top: [0, 1, 2],
  Side: [0, 2, 1],
  Front: [1, 2, 0],
} as const;
export type Plane = keyof typeof planes;
export function bounds(points: UV[]) {
  if (!points.length) return { x: 0, y: 0, w: 0, h: 0 };
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    top = -Infinity;
  for (const [a, b] of points) {
    x = Math.min(x, a);
    y = Math.min(y, b);
    right = Math.max(right, a);
    top = Math.max(top, b);
  }
  return { x, y, w: right - x, h: top - y };
}
const cross = ([x, y]: UV, [u, v]: UV, [a, b]: UV) =>
  (u - x) * (b - y) - (v - y) * (a - x);
function intersects(a: UV, b: UV, c: UV, d: UV) {
  return (
    [0, 1].every(
      (i) =>
        Math.max(a[i], b[i]) >= Math.min(c[i], d[i]) &&
        Math.max(c[i], d[i]) >= Math.min(a[i], b[i])
    ) &&
    cross(a, b, c) * cross(a, b, d) <= 0 &&
    cross(c, d, a) * cross(c, d, b) <= 0
  );
}

// The profile is scaled to the editable bounding dimensions. Side uses X,Z,
// whose cross product points toward negative Y.
export function extrude(profile: UV[], plane: Plane, size: Point): Face[] {
  const [u, v, n] = planes[plane];
  const { x, y, w, h } = bounds(profile);
  if (!(w > 0 && h > 0)) throw Error("Draw a profile with width and height.");
  const loop: UV[] = profile.map(([a, b]) => [
    ((a - x) / w - 0.5) * size[u],
    ((b - y) / h - 0.5) * size[v],
  ]);
  const count = loop.length;
  const at = (i: number) => loop[i % count];
  for (let i = 0; i < count; i++) {
    if (Math.abs(cross(at(i), at(i + 1), at(i + 2))) < 1e-8)
      throw Error("Remove duplicate or collinear corners.");
    for (let j = i + 2; j < count; j++) {
      if (i === 0 && j === count - 1) continue;
      if (intersects(at(i), at(i + 1), at(j), at(j + 1)))
        throw Error("Profile edges cannot cross.");
    }
  }
  const area = loop.reduce((sum, p, i) => sum + cross([0, 0], p, at(i + 1)), 0);
  if (area < 0) loop.reverse();
  const indices = Earcut.triangulate(loop.flat());
  if (indices.length !== 3 * (count - 2))
    throw Error("Close a single outline without overlaps.");
  const ring = (sign: number): Face =>
    loop.map(([a, b]) => {
      const p: Point = [0, 0, 0];
      p[u] = a;
      p[v] = b;
      p[n] = ((sign * size[n]) / 2) * (plane === "Side" ? -1 : 1);
      return p;
    });
  const low = ring(-1),
    high = ring(1);
  const faces: Face[] = low.map((p, i) => {
    const j = (i + 1) % count;
    return [p, low[j], high[j], high[i]];
  });
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3);
    faces.push([high[a], high[b], high[c]], [low[c], low[b], low[a]]);
  }
  return faces;
}

/** Tangent quarter circles at the four corners of an axis-aligned rectangle. */
export function roundedRectangle(
  width: number,
  height: number,
  r: number
): UV[] {
  if (r <= 0 || r >= Math.min(width, height) / 2)
    throw Error("Use a corner radius below half the shorter side.");
  const points: UV[] = [];
  for (let corner = 0; corner < 4; corner++) {
    const x = corner === 0 || corner === 3 ? width - r : r;
    const y = corner < 2 ? height - r : r;
    for (let i = 0; i <= 8; i++) {
      const a = ((corner + i / 8) * Math.PI) / 2;
      points.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
  }
  return points;
}
