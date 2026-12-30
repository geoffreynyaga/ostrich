import { surfaceName, type Geometry, type TailBooms } from "./designFields";
import type { Part } from "./equipment";
import { liftsInHover } from "./hover";
import { partFaces, SMOOTH, type Point } from "./mesh";
import { MM_PER_M } from "./tube";

/** Ways a propeller turns. Level lifts, and upright pushes. A tilting one does both. */
export const turns = ({ kind, tilts }: Part): ("level" | "upright")[] => {
  if (tilts) return ["level", "upright"];
  return [kind === "lift" ? "level" : "upright"];
};

/** Where the shaft runs, level with the middle of the part. */
export const shaftPoint = ({ point: [x, y, z], shaftMm = 0 }: Part): Point => [
  x,
  y,
  z + shaftMm / 1000,
];

/** The flat discs that the blades of a part sweep, in metres. */
export function discsOf(part: Part) {
  const { kind, sizeMm, propDiameterMm, pusher, below } = part;
  if (!sizeMm || !propDiameterMm) return [];
  const point = shaftPoint(part);
  return turns(part).map((turn) => {
    // A lift rotor turns above or under its motor, a pusher behind, others ahead.
    const level = turn === "level";
    const axis = level ? 2 : 0;
    const lengthMm = sizeMm[kind === "lift" ? 2 : 0];
    const positive = (level && !below) || pusher;
    return {
      axis,
      level:
        point[axis] + ((positive ? 1 : -1) * lengthMm) / 2000,
      centre: point,
      radius: propDiameterMm / 2000,
    };
  });
}

/** Whether a flat face passes through a disc. */
function crosses(face: Point[], disc: ReturnType<typeof discsOf>[number]) {
  const { axis, level, centre, radius } = disc;
  let hasBelow = false;
  let hasAbove = false;
  for (let i = 0; i < face.length; i++) {
    const delta = face[i][axis] - level;
    if (delta < 0) hasBelow = true;
    else hasAbove = true;
  }
  if (!hasBelow || !hasAbove) return false;
  const [u, v] = [0, 1, 2].filter((i) => i !== axis);
  const cut: [number, number][] = [];
  for (let i = 0; i < face.length; i++) {
    const a = face[i];
    const b = face[(i + 1) % face.length];
    const [below, above] = [a[axis] - level, b[axis] - level];
    if (below < 0 === above < 0) continue;
    const t = below / (below - above);
    cut.push([
      a[u] + t * (b[u] - a[u]) - centre[u],
      a[v] + t * (b[v] - a[v]) - centre[v],
    ]);
  }
  if (cut.length < 2) return false;
  const [[x, y], [endX, endY]] = cut;
  const [dx, dy] = [endX - x, endY - y];
  const along = -(x * dx + y * dy) / (dx * dx + dy * dy || 1);
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(x + t * dx, y + t * dy) < radius;
}

/** Whether any of a flat face lies inside the box of a part. */
function enters(face: Point[], { point, sizeMm }: Part) {
  for (let axis = 0; axis < 3; axis++) {
    const half = sizeMm![axis] / 2000;
    const low = point[axis] - half;
    const high = point[axis] + half;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < face.length; i++) {
      const value = face[i][axis];
      if (value < min) min = value;
      if (value > max) max = value;
    }
    if (max <= low || min >= high) return false;
  }
  let left = face;
  for (const axis of [0, 1, 2])
    for (const side of [1, -1]) {
      const room = (at: Point) =>
        sizeMm![axis] / 2000 - side * (at[axis] - point[axis]);
      left = left.flatMap((a, i) => {
        const b = left[(i + 1) % left.length];
        const [from, to] = [room(a), room(b)];
        const kept = from > 0 ? [a] : [];
        if (from > 0 === to > 0) return kept;
        const t = from / (from - to);
        return [...kept, a.map((n, k) => n + t * (b[k] - n)) as Point];
      });
    }
  return left.length > 0;
}

/** Whether an upright disc between the tail booms reaches one of them. */
const meetsBoom = (
  { axis, level, centre: [, y, z], radius }: ReturnType<typeof discsOf>[number],
  { y: out, z: boomZ, fromX, toX, outerMm = 0 }: TailBooms
) =>
  axis === 0 &&
  level > fromX &&
  level < toX &&
  [-1, 1].some(
    (side) =>
      Math.hypot(side * out - y, boomZ - z) < radius + outerMm / 2 / MM_PER_M
  );

/**
 * The parts of the airframe that each propeller, or a motor on a lift boom,
 * runs into. Uses the same smooth mesh displayed on screen. Any other motor is
 * mounted on the airframe, so it may touch it.
 */
export function airframeHits(geometry: Geometry, parts: Part[]) {
  const swept = parts.flatMap((part) => {
    const discs = discsOf(part);
    return discs.length ? [{ part, discs }] : [];
  });
  if (!swept.length || !geometry.thickness) return [];
  const airframe = partFaces(geometry, geometry.thickness, SMOOTH);
  const names = new Map(
    [geometry.wing!, ...geometry.surfaces].map((on) => [on.id, surfaceName(on)])
  );
  const { booms } = geometry;
  return swept.flatMap(({ part, discs }) => [
    ...(booms &&
    !liftsInHover(part) &&
    discs.some((disc) => meetsBoom(disc, booms))
      ? [
          {
            ids: [part.id],
            message: `${part.name} has a propeller that hits a tail boom. Increase the distance between the booms.`,
          },
        ]
      : []),
    ...airframe.flatMap(({ id, faces }) => {
      const name = names.get(id) ?? "fuselage";
      const message = faces.some((face) =>
        discs.some((disc) => crosses(face, disc))
      )
        ? `${part.name} has a propeller that hits the ${name}.`
        : liftsInHover(part) && faces.some((face) => enters(face, part))
          ? `${part.name} touches the ${name}.`
          : null;
      return message ? [{ ids: [part.id], message }] : [];
    }),
  ]);
}
