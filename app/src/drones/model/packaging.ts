import { cgRange, type CgRange } from "./balanceLimits";
import { boomsOnAileron, controlSurfaces } from "./controlSurfaces";
import { BODY, type Geometry, type Body } from "./designFields";
import { balance, drawnSize, overlaps, setupId, type Part } from "./equipment";
import { FUEL_KG_PER_LITRE } from "./engine";
import { isLocked, readChoice, toText } from "./fields";
import { MOUNT } from "./payloadFields";
import { holdsBetween, stretchesHolding } from "./geometry";
import { airframeHits, shaftPoint, turns } from "./propellerClearance";
import {
  COMPASS_GAP_M,
  floorStretches,
  nearestTo,
  rackInside,
  racksOf,
  settle,
} from "./resting";
import { sectionHeights } from "./section";
import type { Draft } from "./study";
import { readSpar } from "./spar";
import { wingClashes } from "./wingClashes";
import { tubesBeside } from "./wingTubes";

export const pointMass = (p: Part) =>
  p.kind === "structure" || p.kind === "systems";

export interface Clash {
  ids: string[];
  message: string;
}

/** Which check found a clash, for whoever measures it or offers a fix. */
export type ClashRule =
  | "tube"
  | "containment"
  | "overlap"
  | "discs"
  | "rack"
  | "compass"
  | "airframe"
  | "joint";

export interface RuledClash extends Clash {
  rule: ClashRule;
}

// The largest absolute y and z occur at a box corner. Intersect that line
// with the body, then inset each usable stretch by half the package length.
export function bodyRails(body: Body, part: Part): [number, number][] {
  if (!part.sizeMm) return [];
  const [length, width, height] = part.sizeMm;
  if (part.seat === "floor")
    return floorStretches(body, part).map(([start, end]): [number, number] => [
      start * 1000,
      end * 1000,
    ]);
  if (body.sections || body.firewall) {
    return stretchesHolding(
      body,
      [part.point[1], part.point[2]],
      [width / 1000, height / 1000]
    ).flatMap(([start, end]): [number, number][] => {
      const low = (body.noseX + start) * 1000 + length / 2;
      const high = (body.noseX + end) * 1000 - length / 2;
      return low <= high ? [[low, high]] : [];
    });
  }
  const [, y, z] = part.point;
  const cross =
    ((2 * Math.abs(y) + width / 1000) / body.width) ** 2 +
    ((2 * Math.abs(z) + height / 1000) / body.height) ** 2;
  if (cross > 1) return [];
  const travel = body.length * 500 * Math.sqrt(1 - cross) - length / 2;
  const mid = (body.noseX + body.length / 2) * 1000;
  return travel >= 0 ? [[mid - travel, mid + travel]] : [];
}

export function bodyRail(body: Body, part: Part): [number, number] | null {
  const rails = bodyRails(body, part);
  if (!rails.length) return null;
  return rails.reduce((best, rail) =>
    rail[1] - rail[0] > best[1] - best[0] ? rail : best
  );
}

const inRails = (rails: [number, number][], xMm: number) =>
  rails.some(([low, high]) => xMm >= low && xMm <= high);

const INTERNAL_KINDS = [
  "computer",
  "companion",
  "powerboard",
  "receiver",
  "battery",
  "fuel",
];

/** Whether a part has to sit inside the body. */
export const isInternal = (draft: Draft, part: Part) =>
  part.seat === "floor" ||
  INTERNAL_KINDS.includes(part.kind) ||
  (part.group === "Payload" && readChoice(draft, MOUNT) === "internal");

/** Whether a part is inside the body where it is placed. */
function insideBody(body: Body, part: Part) {
  const [x, y, z] = part.point;
  if (!part.sizeMm) return false;
  if (!body.sections && !body.firewall)
    return inRails(bodyRails(body, part), x * 1000);
  const [length, width, height] = part.sizeMm.map((mm) => mm / 1000);
  const middle = x - body.noseX;
  return holdsBetween(
    body,
    [middle - length / 2, middle + length / 2],
    [y, z],
    [width, height]
  );
}

const BODY_STEP_M = 0.005;
const BODY_STEPS = 80;

/**
 * The smallest body width and height that take every internal part where it
 * is placed. Null when all are inside already, or no size in reach does it.
 * A locked width or height stays as it is.
 */
export function bodyToFit(
  draft: Draft,
  body: Body,
  parts: Part[]
): { width: number; height: number } | null {
  const inside = parts.filter(
    (part) =>
      part.sizeMm &&
      !part.invalid &&
      !part.provisional &&
      isInternal(draft, part)
  );
  const holds = (width: number, height: number) => {
    const grown = { ...body, width, height };
    const standing = inside.map((part) => ({ ...part }));
    settle(grown, standing);
    return (
      standing.every((part) => insideBody(grown, part)) &&
      racksOf(grown, standing).every((rack) => rackInside(grown, rack))
    );
  };
  if (holds(body.width, body.height)) return null;
  const widest = isLocked(draft, BODY.width.id) ? 0 : BODY_STEPS;
  const tallest = isLocked(draft, BODY.height.id) ? 0 : BODY_STEPS;
  // Rounded to whole millimetres, which is what gets written to the study.
  const grown = (size: number, steps: number) =>
    steps ? Math.ceil((size + steps * BODY_STEP_M) * 1000 - 1e-6) / 1000 : size;
  let best: { width: number; height: number } | null = null;
  // A taller body never needs more width, so the search only narrows.
  let wide = widest;
  for (let tall = 0; tall <= tallest; tall++) {
    const height = grown(body.height, tall);
    if (!holds(grown(body.width, wide), height)) continue;
    while (wide > 0 && holds(grown(body.width, wide - 1), height)) wide--;
    const width = grown(body.width, wide);
    if (!best || width * height < best.width * best.height)
      best = { width, height };
  }
  return best;
}

const CHORDWISE_CHECKS = 8;

// Test along the chord at each panel boundary and both spanwise ends of the
// box. In a straight tapered panel each section facet is planar.
// This is an outer-envelope test, before skin, spar and wiring allowances.
export function insideWing({ wing, thickness }: Geometry, part: Part) {
  if (!wing || !thickness || !part.sizeMm) return null;
  const [x, y, z] = part.point;
  const [dx, dy, dz] = part.sizeMm.map((n) => n / 2000);
  const { stations } = wing;
  const heightsAt = sectionHeights(wing.airfoil, thickness);
  const inner = Math.max(0, Math.abs(y) - dy);
  const outer = Math.abs(y) + dy;
  const cuts = stations
    .map((s) => s.y)
    .filter((at) => at > inner && at < outer);
  return [inner, ...cuts, outer].every((at) => {
    const index = stations.findIndex((s, i) => i > 0 && s.y >= at);
    if (index < 1) return false;
    const a = stations[index - 1],
      b = stations[index];
    const t = (at - a.y) / (b.y - a.y);
    const chord = a.chord + t * (b.chord - a.chord);
    const edge = a.x + t * (b.x - a.x);
    const up = z - (a.z + t * (b.z - a.z));
    return Array.from({ length: CHORDWISE_CHECKS + 1 }, (_, i) => {
      const along = x - dx + (2 * dx * i) / CHORDWISE_CHECKS;
      return heightsAt((along - edge) / chord);
    }).every(
      ([bottom, top]) => top * chord >= up + dz && bottom * chord <= up - dz
    );
  });
}

/** Where the swept discs of two propellers meet, as the end of a sentence. */
function discsMeet(a: Part, b: Part): string | null {
  if (!a.propDiameterMm || !b.propDiameterMm) return null;
  const reach = (a.propDiameterMm + b.propDiameterMm) / 2000;
  const from = shaftPoint(b);
  const [x, y, z] = shaftPoint(a).map((at, i) => Math.abs(at - from[i]));
  for (const one of turns(a))
    for (const other of turns(b)) {
      if (one === "level" && other === "level") {
        if (Math.hypot(x, y) <= reach) return " from above";
      } else if (one === other) {
        if (Math.hypot(y, z) <= reach) return " in front view";
      } else {
        // One disc lies flat and the other stands up, so compare the boxes they fill.
        const [flat, upright] = one === "level" ? [a, b] : [b, a];
        if (
          y <= reach &&
          x <= flat.propDiameterMm! / 2000 &&
          z <= upright.propDiameterMm! / 2000
        )
          return "";
      }
    }
  return null;
}

/** Pairs of propellers that meet as drawn, with estimated sizes included. */
export const drawnDiscClashes = (parts: Part[]): Clash[] => {
  const drawn = parts
    .filter(({ invalid }) => !invalid)
    .map((part) => ({
      ...part,
      sizeMm: drawnSize(part),
      propDiameterMm: part.propDiameterMm ?? part.estimate?.propDiameterMm,
    })) as Part[];
  return drawn.flatMap((a, i) =>
    drawn.slice(i + 1).flatMap((b) => discClash(a, b))
  );
};

function discClash(a: Part, b: Part): Clash[] {
  const view = discsMeet(a, b);
  return view === null
    ? []
    : [
        {
          ids: [a.id, b.id],
          message: `${a.name} and ${b.name} have overlapping propeller discs${view}.`,
        },
      ];
}

// Screen projected swept discs conservatively. Axial staggering requires a
// separate clearance review, even if ideal zero-thickness discs do not touch.
export const clashes = (
  draft: Draft,
  geometry: Geometry,
  parts: Part[]
): Clash[] =>
  ruledClashes(draft, geometry, parts).map(({ ids, message }) => ({
    ids,
    message,
  }));

/** Parts with a confirmed place and size, which every check is limited to. */
export const knownParts = (parts: Part[]) =>
  parts.filter(
    (p) => !p.invalid && !p.provisional && p.sizeMm && !pointMass(p)
  );

export function ruledClashes(
  draft: Draft,
  geometry: Geometry,
  parts: Part[]
): RuledClash[] {
  const known = knownParts(parts);
  const crossing = boomsOnAileron(
    controlSurfaces(draft, geometry, known),
    known,
    geometry.booms
  );
  return [
    ...fitClashes(draft, geometry, parts),
    ...airframeHits(geometry, known).map((hit) => ({
      ...hit,
      rule: "airframe" as const,
    })),
    ...[
      ...wingClashes(draft, geometry, known),
      ...(crossing ? [crossing] : []),
    ].map((hit) => ({ ...hit, rule: "joint" as const })),
  ];
}

/** The checks between boxes, quick enough to try many places for a part. */
export function fitClashes(
  draft: Draft,
  geometry: Geometry,
  parts: Part[]
): RuledClash[] {
  const issues: RuledClash[] = [];
  const known = knownParts(parts);
  const spar = readSpar(draft);
  for (const [i, a] of known.entries()) {
    if (spar.status === "ok")
      for (const { name, box } of tubesBeside(geometry, spar.tube.outerMm, a))
        if (overlaps(a, box))
          issues.push({
            rule: "tube",
            ids: [a.id],
            message: `${a.name} is in the way of the ${name}. Move it ${a.seat === "floor" ? "forward or aft" : "above, below or away from the tube"}.`,
          });
    const internal = isInternal(draft, a);
    const bodyFits = Boolean(geometry.body && insideBody(geometry.body, a));
    if (internal && geometry.body && !bodyFits) {
      issues.push({
        rule: "containment",
        ids: [a.id],
        message:
          a.name + " extends outside the body. Move it or enlarge the body.",
      });
    }
    if (
      (a.kind === "servo" ||
        (a.kind === "esc" && !internal) ||
        (!geometry.body && internal)) &&
      !bodyFits &&
      insideWing(geometry, a) === false
    ) {
      issues.push({
        rule: "containment",
        ids: [a.id],
        message: a.name + " extends outside the wing section.",
      });
    }
    for (const b of known.slice(i + 1)) {
      if (overlaps(a, b))
        issues.push({
          rule: "overlap",
          ids: [a.id, b.id],
          message: a.name + " overlaps " + b.name + ". Move one of them.",
        });
      issues.push(
        ...discClash(a, b).map((hit) => ({ ...hit, rule: "discs" as const }))
      );
    }
  }
  for (const rack of racksOf(geometry.body, known)) {
    const names = rack.ids.map((id) => known.find((p) => p.id === id)!.name);
    if (!rackInside(geometry.body!, rack))
      issues.push({
        rule: "rack",
        ids: rack.ids,
        message: `The rack for ${names.join(", ")} does not fit the body. Move one of them.`,
      });
    for (const other of known)
      if (!rack.ids.includes(other.id) && overlaps(rack.outside, other))
        issues.push({
          rule: "rack",
          ids: [other.id],
          message: `${other.name} is in the way of the rack for ${names.join(", ")}. Move it.`,
        });
  }
  const gps = known.find(({ kind }) => kind === "gps");
  if (gps)
    for (const power of known) {
      const near = nearestTo(gps, [power]);
      if (near && near.apart < COMPASS_GAP_M - 1e-6)
        issues.push({
          rule: "compass",
          ids: [gps.id, power.id],
          message: `${gps.name} is ${toText(near.apart * 100, 1)} cm from ${power.name}. Keep at least ${COMPASS_GAP_M * 100} cm between them.`,
        });
    }
  return issues;
}

/**
 * The fuel tank every petrol aircraft must have, at launch. `holdsL` is its
 * outside volume, or null until a person settles its size.
 */
export function tankOf(parts: Part[]) {
  const tank = parts.find(({ kind }) => kind === "fuel");
  if (!tank) return null;
  const { sizeMm, kg } = tank;
  return {
    tank,
    holdsL: sizeMm && sizeMm.reduce((all, mm) => all * mm, 1) / 1e6,
    needsL: kg === null ? null : kg / FUEL_KG_PER_LITRE,
  };
}

type Interval = [number, number];
// Intersect the physical rail with both linear CG inequalities. Remove any
// open segment that collides with another known axis-aligned box.
function batterySegments(
  draft: Draft,
  geometry: Geometry,
  loads: Part[][],
  range: Interval
): Interval[] | null {
  const [launch] = loads;
  const battery = launch.find((p) => p.kind === "battery");
  if (
    !battery?.sizeMm ||
    !battery.kg ||
    !geometry.body ||
    draft.choices.equipmentSetup !== setupId(draft)
  )
    return null;
  if (loads.some((parts) => !balance(parts))) return null;
  const rails = bodyRails(geometry.body, battery);
  if (!rails.length) return [];
  let cgLow = -Infinity;
  let cgHigh = Infinity;
  for (const parts of loads) {
    const mass = parts.reduce((sum, p) => sum + p.kg!, 0);
    const otherMoment = parts.reduce(
      (sum, p) => sum + (p.id === battery.id ? 0 : p.kg! * p.point[0] * 1000),
      0
    );
    cgLow = Math.max(cgLow, (range[0] * mass - otherMoment) / battery.kg);
    cgHigh = Math.min(cgHigh, (range[1] * mass - otherMoment) / battery.kg);
  }
  let segments: Interval[] = rails.flatMap(([low, high]): Interval[] => {
    const start = Math.max(low, cgLow);
    const end = Math.min(high, cgHigh);
    return start <= end ? [[start, end]] : [];
  });
  const spar = readSpar(draft);
  const tubes =
    spar.status === "ok"
      ? tubesBeside(geometry, spar.tube.outerMm, battery).map(({ box }) => box)
      : [];
  for (const other of [...launch, ...tubes]) {
    if (
      other === battery ||
      !other.sizeMm ||
      !overlaps(
        {
          ...battery,
          point: [other.point[0], battery.point[1], battery.point[2]],
        },
        other
      )
    )
      continue;
    const gap = (battery.sizeMm[0] + other.sizeMm[0]) / 2;
    const x = other.point[0] * 1000;
    segments = segments.flatMap(([l, h]): Interval[] => [
      ...(l <= x - gap ? [[l, Math.min(h, x - gap)] as Interval] : []),
      ...(h >= x + gap ? [[Math.max(l, x + gap), h] as Interval] : []),
    ]);
  }
  return segments;
}

/** Where the battery centre can sit with both loads inside both limits, in mm. */
export function batteryTravel(
  draft: Draft,
  geometry: Geometry,
  loads: Part[][],
  { forwardMm, aftMm, crossed }: CgRange = cgRange(draft, geometry, loads[0])
): Interval[] | null {
  return forwardMm === null || aftMm === null || crossed
    ? null
    : batterySegments(draft, geometry, loads, [forwardMm, aftMm]);
}

export interface BatteryMove {
  /** Battery centre to write, in mm. */
  toMm: number;
  /** Positive moves it aft. */
  byMm: number;
  /** Whether the launch balance lands on the target rather than only inside. */
  onTarget: boolean;
}

/**
 * The battery position that puts the launch balance on the target, or as near
 * as it fits with both loads inside the known limits. "blocked" when no
 * position does.
 */
export function batteryMove(
  draft: Draft,
  geometry: Geometry,
  loads: Part[][],
  range: CgRange = cgRange(draft, geometry, loads[0])
): BatteryMove | "blocked" | null {
  const [launch] = loads;
  const battery = launch.find((p) => p.kind === "battery");
  const cg = balance(launch);
  if (range.crossed || range.invalid) return null;
  const segments = batterySegments(draft, geometry, loads, [
    range.forwardMm ?? -Infinity,
    range.aftMm ?? Infinity,
  ]);
  if (!segments || !battery || !cg) return null;
  const inward = segments
    .map(([low, high]) => [
      Math.ceil(low * 10) / 10,
      Math.floor(high * 10) / 10,
    ])
    .filter(([low, high]) => low <= high);
  if (!inward.length) return "blocked";
  const at = battery.point[0] * 1000;
  const mass = launch.reduce((sum, { kg }) => sum + kg!, 0);
  const wanted = range.target
    ? at + ((range.target.mm - cg[0] * 1000) * mass) / battery.kg!
    : null;
  const [toMm] = inward
    .map(([low, high]) =>
      wanted === null ? (low + high) / 2 : Math.min(high, Math.max(low, wanted))
    )
    .sort(
      (a, b) => Math.abs(a - (wanted ?? at)) - Math.abs(b - (wanted ?? at))
    );
  return {
    toMm,
    byMm: toMm - at,
    onTarget: wanted !== null && Math.abs(toMm - wanted) < 0.1,
  };
}
