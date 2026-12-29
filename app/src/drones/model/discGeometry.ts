import type { Surface } from "./designFields";
import { MM_PER_M } from "./tube";

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t =
    lenSq > 0
      ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lenSq))
      : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pointInPolygon(px: number, py: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const crosses =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function circleToPolygonMm(
  cx: number,
  cy: number,
  radius: number,
  poly: [number, number][]
) {
  let minEdge = Number.POSITIVE_INFINITY;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const d = distToSegment(cx, cy, ax, ay, bx, by);
    if (d < minEdge) minEdge = d;
  }
  const signed = pointInPolygon(cx, cy, poly) ? -minEdge : minEdge;
  return (signed - radius) * MM_PER_M;
}

export function halfSurfacePolygon({ stations }: Surface): [number, number][] {
  return [
    ...stations.map(({ x, y }): [number, number] => [x, y]),
    ...[...stations]
      .reverse()
      .map(({ x, y, chord }): [number, number] => [x + chord, y]),
  ];
}
