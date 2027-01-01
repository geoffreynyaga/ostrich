import type { Geometry } from "./designFields";
import { enclosuresOf, roomOver } from "./enclosure";
import {
  axisKeys,
  balance,
  enteredAxes,
  keyFor,
  placement,
  type Part,
} from "./equipment";
import { isLocked, toText } from "./fields";
import type { Point } from "./mesh";
import { fitClashes, isInternal } from "./packaging";
import { clearTop, settle } from "./resting";
import {
  enclosuresFor,
  spatialContext,
  tubeGapMm,
  type SpatialContext,
} from "./spatialContext";
import type { Draft } from "./study";
import { MM_PER_M } from "./tube";

type Changes = Record<string, string>;

/** The part on the other side of the aircraft that mirrors each one. */
const PAIRS: [string, string][] = [
  ["left", "right"],
  ["payloadLeft", "payloadRight"],
  ["motor0", "motor1"],
  ["motor2", "motor3"],
  ["esc0", "esc1"],
  ["esc2", "esc3"],
  ["tiltEsc0", "tiltEsc1"],
];

export function mirrorOf(part: Part, parts: Part[]): Part | undefined {
  const pair = PAIRS.find((ids) => ids.includes(part.id));
  const id = pair?.find((other) => other !== part.id);
  return parts.find((other) => other.id === id);
}

const isFree = (draft: Draft, part: Part, axes = enteredAxes(part)) =>
  axes.every((axis) => !isLocked(draft, keyFor(part.id, axis)));

/** Entries that put a part where its counterpart is, on its own side. */
export function matchMirror(
  draft: Draft,
  part: Part,
  parts: Part[]
): Changes | null {
  const other = mirrorOf(part, parts);
  if (!other || !isFree(draft, part)) return null;
  const [x, y, z] = other.point;
  const at: Point = [x, -y, z];
  const same = at.every(
    (n, i) => Math.abs(n - part.point[i]) * MM_PER_M < 0.05
  );
  return same ? null : placement(part.id, at, enteredAxes(part));
}

/** Entry that puts a single part on the centreline. */
export function toCentre(draft: Draft, part: Part, parts: Part[]) {
  const key = keyFor(part.id, "y");
  return part.point[1] !== 0 &&
    !mirrorOf(part, parts) &&
    enteredAxes(part).includes("y") &&
    !isLocked(draft, key)
    ? { [key]: "0" }
    : null;
}

/** The parts with one of them moved, and whatever rests in the body settled. */
function moved(geometry: Geometry, parts: Part[], id: string, point: Point) {
  const trial = parts.map((part) => ({
    ...part,
    point: part.id === id ? point : part.point,
  }));
  settle(geometry.body, trial);
  return trial;
}

/** Whether a move leaves the part clear and causes nothing new elsewhere. */
function isClear(
  { draft, geometry, parts, booms }: SpatialContext,
  id: string,
  point: Point,
  before: Set<string>
) {
  const trial = moved(geometry, parts, id, point);
  const part = trial.find((other) => other.id === id)!;
  return (
    booms.every((boom) => tubeGapMm(part, boom) >= 0) &&
    fitClashes(draft, geometry, trial).every(
      ({ ids, message }) => !ids.includes(id) && before.has(message)
    )
  );
}

const STEP_M = 0.005;
const ACROSS_STEP_M = 0.02;

/** Whether the app can look for a place for this part. */
export const canPlace = (draft: Draft, part: Part) =>
  Boolean(part.sizeMm) &&
  isFree(draft, part) &&
  (part.kind === "gps" || (part.kind !== "servo" && isInternal(draft, part)));

/**
 * The nearest place where a part is inside the airframe and clear of the other
 * parts, at its own distance out first and then along the span. Null when the
 * airframe has none. It does not look at the balance.
 */
export function clearPlace(
  draft: Draft,
  geometry: Geometry,
  parts: Part[],
  part: Part
): Changes | null {
  if (!canPlace(draft, part)) return null;
  const axes = enteredAxes(part);
  if (part.kind === "gps") {
    const { mac } = geometry;
    const at = clearTop(
      geometry,
      part,
      parts,
      mac ? mac.x + mac.chord / 4 : part.point[0]
    );
    return at && placement(part.id, at, axes);
  }
  const context = spatialContext(draft, geometry, parts, enclosuresOf(geometry));
  const { body, wing } = geometry;
  if (!wing) return null;
  const before = new Set(
    fitClashes(draft, geometry, parts).map(({ message }) => message)
  );
  const [length, width, height] = part.sizeMm!.map((mm) => mm / MM_PER_M);
  const held = enclosuresFor(context, part);
  const ends = [
    ...wing.stations.flatMap(({ x, chord }) => [x, x + chord]),
    ...(body ? [body.noseX, body.noseX + body.length] : []),
  ];
  const [fore, aft] = [Math.min(...ends), Math.max(...ends)];
  const tip = body
    ? body.width / 2
    : wing.stations[wing.stations.length - 1].y;
  const [x, y] = part.point;
  const steps = (reach: number, step: number) =>
    Array.from({ length: Math.ceil(reach / step) }, (_, i) => (i + 1) * step);
  const outs = [
    0,
    ...steps(2 * tip, ACROSS_STEP_M).flatMap((by) => [by, -by]),
  ]
    .map((by) => y + by)
    .filter((at) => Math.abs(at) + width / 2 <= tip);
  const alongs = [0, ...steps(aft - fore, STEP_M).flatMap((by) => [by, -by])]
    .map((by) => x + by)
    .filter((at) => at - length / 2 >= fore && at + length / 2 <= aft);

  for (const out of outs)
    for (const at of alongs) {
      const room = roomOver(held, [at, out, part.point[2]], [length, width], 4);
      if (!room || room[1] - room[0] < height) continue;
      const z = Math.min(
        room[1] - height / 2,
        Math.max(room[0] + height / 2, part.point[2])
      );
      const point = [at, out, z].map(
        (n) => Math.round(n * 1e5) / 1e5
      ) as Point;
      if (isClear(context, part.id, point, before))
        return placement(part.id, point, axes);
      const middle: Point = [point[0], point[1], (room[0] + room[1]) / 2];
      if (isClear(context, part.id, middle, before))
        return placement(part.id, middle, axes);
    }
  return null;
}

export interface SideMove {
  part: Part;
  byMm: number;
  changes: Changes;
}

/**
 * The shortest sideways move of one part that brings the launch balance onto
 * the centreline without a new clash. Null when no part can do it.
 */
export function sideMove(
  draft: Draft,
  geometry: Geometry,
  parts: Part[]
): SideMove | null {
  const cg = balance(parts);
  if (!cg) return null;
  const context = spatialContext(draft, geometry, parts);
  const totalKg = parts.reduce((sum, { kg }) => sum + kg!, 0);
  const before = new Set(
    fitClashes(draft, geometry, parts).map(({ message }) => message)
  );
  const moves = parts
    .filter(
      (part) =>
        part.kg &&
        isInternal(draft, part) &&
        enteredAxes(part).includes("y") &&
        isFree(draft, part, ["y"]) &&
        !mirrorOf(part, parts)
    )
    .map((part) => ({ part, by: (-cg[1] * totalKg) / part.kg! }))
    .sort((a, b) => Math.abs(a.by) - Math.abs(b.by));
  for (const { part, by } of moves) {
    const [x, y, z] = part.point;
    const to = Math.round((y + by) * 1e4) / 1e4;
    const trial = moved(geometry, parts, part.id, [x, to, z]);
    const own = trial.find(({ id }) => id === part.id)!;
    // A clash that was there before may stay, but the move adds none.
    if (
      context.booms.every((boom) => tubeGapMm(own, boom) >= 0) &&
      fitClashes(draft, geometry, trial).every(({ message }) =>
        before.has(message)
      )
    )
      return {
        part,
        byMm: (to - y) * MM_PER_M,
        changes: {
          [keyFor(part.id, axisKeys[1])]: toText(to * MM_PER_M, 1),
        },
      };
  }
  return null;
}
