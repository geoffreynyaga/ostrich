import { readBoom } from "./boom";
import { eachWing, type Geometry } from "./designFields";
import type { Part } from "./equipment";
import { liftsInHover } from "./hover";
import { readChoice } from "./fields";
import { partsOn } from "./hover";
import type { Point } from "./mesh";
import { sectionLoop, SMOOTH_SECTION } from "./section";
import { readSpar } from "./spar";
import { stationAt } from "./geometry";
import type { Draft } from "./study";
import { MM_PER_M } from "./tube";
import { jointsOf, nameOn, sparTubes, type Joint } from "./wingBuild";
import { BOOM_MOUNT, WING_PARTS } from "./wingFields";
import { wingPoint } from "./wingRoot";

/** Least distance between two straight lines of finite length. */
export function lineGap([a, b]: [Point, Point], [c, d]: [Point, Point]) {
  const minus = (p: Point, q: Point) => p.map((n, i) => n - q[i]) as Point;
  const times = (p: Point, q: Point) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const within = (n: number) => Math.min(1, Math.max(0, n));
  const [u, v, w] = [minus(b, a), minus(d, c), minus(a, c)];
  const [uu, uv, vv, uw, vw] = [
    times(u, u),
    times(u, v),
    times(v, v),
    times(u, w),
    times(v, w),
  ];
  const spread = uu * vv - uv ** 2;
  let s = spread > 1e-12 ? within((uv * vw - vv * uw) / spread) : 0;
  const t = within((uv * s + vw) / vv);
  s = within((uv * t - uw) / uu);
  return Math.hypot(...w.map((n, i) => n + s * u[i] - t * v[i]));
}

/** Height of the boom's axis `x` aft of the wing root. */
const axisAt = ({ boom: [front, rear] }: Joint, x: number) =>
  front[2] + ((x - front[0]) / (rear[0] - front[0])) * (rear[2] - front[2]);

const boomName = ({ side }: Joint, lifts: boolean) =>
  `${side < 0 ? "left" : "right"} ${lifts ? "lift" : "tail"} boom`;

/** Where a boom, a spar and the wing get in each other's way. */
export const wingClashes = (draft: Draft, geometry: Geometry, parts: Part[]) =>
  eachWing(geometry).flatMap((view) =>
    clashesIn(
      draft,
      view,
      view.wing ? partsOn(view.wing, parts) : parts
    ).map(({ ids, message }) => ({ ids, message: nameOn(view, message) }))
  );

function clashesIn(draft: Draft, geometry: Geometry, parts: Part[]) {
  const { wing, thickness } = geometry;
  const boom = readBoom(draft);
  if (
    !wing ||
    !thickness ||
    boom.status !== "ok" ||
    !readChoice(draft, BOOM_MOUNT) ||
    !readChoice(draft, WING_PARTS)
  )
    return [];
  const spar = readSpar(draft);
  const spars =
    spar.status === "ok" ? sparTubes(geometry, parts, spar.tube.outerMm) : [];
  const loop = sectionLoop(
    wing.airfoil,
    thickness,
    SMOOTH_SECTION,
    wing.incidenceDeg
  );
  const tail = loop.findIndex(([x]) => x === 1);
  const upper = loop.slice(0, tail + 1);
  const lower = [loop[0], ...loop.slice(tail).reverse()];

  const lifts = parts.some(liftsInHover);
  // Booms that carry the tail keep to one line, so only the tube can change.
  return jointsOf(geometry, parts).flatMap((joint) => {
    const { ids, side, y, span, mount, boomMm } = joint;
    const split = span[1] > span[0];
    const outer = parts.some((part) => part.outerBoom && ids.includes(part.id));
    const fixed = geometry.booms !== undefined && !outer;
    const name = outer ? "outer " + boomName(joint, lifts) : boomName(joint, lifts);
    if (split && !joint.fits)
      return [
        {
          ids,
          message: `The joint piece at the ${name} has no room between the body and the wing tip. Move the boom or build each wing in one part.`,
        },
      ];
    const radius = boomMm / 2 / MM_PER_M;
    const boomY = side * y;
    const messages: string[] = [];
    const cut = spars.some(({ from, to, outerMm }) => {
      const sparRadius = outerMm / 2 / MM_PER_M;
      const along = to.map((n, i) => n - from[i]);
      const length = Math.hypot(...along);
      const reachY =
        length > 0 ? sparRadius * (Math.hypot(along[0], along[2]) / length) : 0;
      const lowY = Math.min(from[1], to[1]) - reachY;
      const highY = Math.max(from[1], to[1]) + reachY;
      if (highY < boomY - radius + 1e-6 || lowY > boomY + radius - 1e-6)
        return false;
      return lineGap([from, to], joint.boom) < radius + sparRadius - 1e-6;
    });
    if (cut)
      messages.push(
        `The ${name} passes through the wing spar. ${
          mount === "under"
            ? `${fixed ? "C" : "Lower its lift motors or c"}hoose a thinner tube.`
            : "Build each wing in two parts, or put the boom under the wing."
        }`
      );
    const { x, chord } = stationAt(wing.stations, y);
    const heights = (row: [number, number][]) =>
      row.map((on) => wingPoint(wing, on, y));
    if (mount === "under") {
      const sunk = heights(lower).some(
        ([at, , z]) => axisAt(joint, at) + radius > z + 1e-6
      );
      if (sunk && !cut)
        messages.push(
          `The ${name} cuts into the wing. ${fixed ? "Choose a thinner tube" : "Lower its lift motors"}.`
        );
    } else {
      const deepest = upper.reduce(
        (best, on, i) =>
          on[1] - lower[i][1] > upper[best][1] - lower[best][1] ? i : best,
        0
      );
      const [top, bottom] = [upper, lower].map(
        (row) => wingPoint(wing, row[deepest], y)[2]
      );
      const axis = axisAt(joint, x + upper[deepest][0] * chord);
      if (axis + radius > top || axis - radius < bottom)
        messages.push(
          `The ${name} does not fit inside the wing, which is ${Math.floor(
            (top - bottom) * MM_PER_M
          )} mm deep there. Choose a thinner tube, ${fixed ? "" : "move its lift motors, "}or put the boom under the wing.`
        );
    }
    if (split)
      parts
        .filter(({ kind }) => kind === "servo" || kind === "esc")
        .filter(({ point, sizeMm }) => {
          const reach = (sizeMm?.[1] ?? 0) / 2 / MM_PER_M;
          const out = side * point[1];
          return out + reach > span[0] && out - reach < span[1];
        })
        .forEach((part) =>
          messages.push(
            `${part.name} is inside the joint piece at the ${name}.`
          )
        );
    return messages.map((message) => ({ ids, message }));
  });
}
