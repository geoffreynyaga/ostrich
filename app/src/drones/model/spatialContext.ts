import { boomTubes } from "./boom";
import type { Geometry } from "./designFields";
import { enclosuresOf, type Enclosure } from "./enclosure";
import type { Part } from "./equipment";
import { readNumber } from "./fields";
import type { Point } from "./mesh";
import { knownParts } from "./packaging";
import type { Solid } from "./spar";
import { LEAST_GAP } from "./spatialFields";
import type { Draft } from "./study";
import { MM_PER_M } from "./tube";

export interface Measure {
  label: string;
  actual: number;
  /** What `actual` has to reach or stay within, or null without a limit. */
  limit: number | null;
  bound: "least" | "most";
  unit: "mm" | "%" | "°";
}

/** One thing wrong with where equipment is, as plain data. */
export interface Finding {
  rule: string;
  /** A problem cannot be built as placed. The rest needs a person to judge it. */
  severity: "problem" | "review";
  ids: string[];
  message: string;
  measures: Measure[];
  /** A move worked out for it, as entries to write. */
  move?: { label: string; changes: Record<string, string> };
}

/** What every spatial rule reads. */
export interface SpatialContext {
  draft: Draft;
  geometry: Geometry;
  parts: Part[];
  /** Parts with a confirmed place and size. */
  known: Part[];
  enclosures: Enclosure[];
  booms: Line[];
  /** The gap a person asked for in mm, or null. */
  gapMm: number | null;
}

export interface Line {
  from: Point;
  to: Point;
  outerMm: number;
}

export function spatialContext(
  draft: Draft,
  geometry: Geometry,
  parts: Part[],
  enclosures = enclosuresOf(geometry)
): SpatialContext {
  const gap = readNumber(draft, LEAST_GAP);
  return {
    draft,
    geometry,
    parts,
    known: knownParts(parts),
    enclosures,
    booms: boomTubes(parts, geometry.booms),
    gapMm: gap.status === "ok" ? gap.value : null,
  };
}

/** The volumes a part may be in. Parts on the floor of a body stay in it. */
export const enclosuresFor = ({ enclosures }: SpatialContext, part: Part) =>
  part.seat === "floor"
    ? enclosures.filter(({ id }) => id === "body")
    : enclosures;

/** Parts that sit on a boom or outside by design. */
const ON_AIRFRAME: Part["kind"][] = ["motor", "lift", "boom", "gear", "gps"];
export const isMounted = ({ kind }: Part) => ON_AIRFRAME.includes(kind);

/** Room between two boxes in mm, zero when they touch or overlap. */
export const boxGapMm = (a: Solid, b: Solid) =>
  Math.hypot(
    ...a.point.map((at, i) =>
      Math.max(
        0,
        Math.abs(at - b.point[i]) * MM_PER_M -
          (a.sizeMm![i] + b.sizeMm![i]) / 2
      )
    )
  );

const NARROWINGS = 60;

/** Room between a box and the surface of a round tube in mm, negative inside. */
export function tubeGapMm({ point, sizeMm }: Solid, { from, to, outerMm }: Line) {
  const distance = (t: number) =>
    Math.hypot(
      ...point.map((at, i) =>
        Math.max(
          0,
          Math.abs(from[i] + t * (to[i] - from[i]) - at) * MM_PER_M -
            sizeMm![i] / 2
        )
      )
    );
  // The distance from a box along a straight line has a single lowest stretch.
  let [low, high] = [0, 1];
  for (let i = 0; i < NARROWINGS; i++) {
    const [a, b] = [low + (high - low) / 3, high - (high - low) / 3];
    if (distance(a) <= distance(b)) high = b;
    else low = a;
  }
  return distance((low + high) / 2) - outerMm / 2;
}
