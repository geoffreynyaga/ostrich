import { altitudeProfile } from "./altitudeFields";
import { cgRange, type CgRange } from "./balanceLimits";
import type { Geometry } from "./designFields";
import { densityKgM3 } from "./energy";
import { balance, equipment, keyFor, type Part } from "./equipment";
import type { Evaluation } from "./evaluate";
import { toText, writeChoices } from "./fields";
import { hoverBalance, liftsInHover } from "./hover";
import { RECOMMENDED_HOVER_THRUST_RATIO } from "./liftSystem";
import type { Point } from "./mesh";
import { batteryMove, clashes, type BatteryMove } from "./packaging";
import type { Draft } from "./study";

export interface RotorMargin {
  id: string;
  name: string;
  /** What it carries in a still hover, in kilograms of force. */
  loadKg: number;
  /** Bench thrust over that load. */
  margin: number;
  point: Point;
  /** Whether it is ahead of the middle of the lift motors. */
  front: boolean;
}

/** A motor at or under a margin of 1 has nothing left beyond its share. */
export const cannotHold = ({ margin }: Pick<RotorMargin, "margin">) =>
  margin <= 1 + 1e-9;
export const belowRecommended = ({ margin }: Pick<RotorMargin, "margin">) =>
  margin < RECOMMENDED_HOVER_THRUST_RATIO;

const massOf = (parts: Part[]) =>
  parts.reduce((sum, { kg }) => sum + (kg ?? 0), 0);

const middleOf = (lifting: Part[]) =>
  lifting.reduce((sum, { point }) => sum + point[0], 0) / lifting.length;

function marginsAt(
  parts: Part[],
  cg: Point | null,
  density: number
): RotorMargin[] | null {
  if (!cg || !parts.filter(liftsInHover).every(({ benchKg }) => benchKg))
    return null;
  const reading = hoverBalance(parts, cg, massOf(parts), density);
  if (reading.status === "open" || !reading.rotors) return null;
  const middle = middleOf(parts.filter(liftsInHover));
  return reading.rotors.map(({ id, thrustKg }) => {
    const part = parts.find((other) => other.id === id)!;
    return {
      id,
      name: part.name,
      loadKg: thrustKg,
      margin: thrustKg > 0 ? part.benchKg! / thrustKg : Infinity,
      point: part.point,
      front: part.point[0] < middle,
    };
  });
}

const densityAt = (draft: Draft) =>
  densityKgM3(altitudeProfile(draft).elevationM ?? 0);

/** The least margin of each lift motor over launch and landing. */
export function rotorMargins(
  draft: Draft,
  loads: Part[][]
): RotorMargin[] | null {
  const [launch, landing] = loads.map((parts) =>
    marginsAt(parts, balance(parts), densityAt(draft))
  );
  if (!launch || !landing) return null;
  return launch.map((rotor, i) =>
    landing[i].margin < rotor.margin - 1e-9 ? landing[i] : rotor
  );
}

export const leastMargin = (rotors: RotorMargin[]) =>
  Math.min(...rotors.map(({ margin }) => margin));

export type MotorFix =
  /** Every motor has enough once the CG is on target. */
  | { cause: "cg"; battery: BatteryMove | "blocked" | null }
  /** They share equally, and together give less than recommended. */
  | { cause: "thrust"; ratio: number }
  | {
      cause: "placement";
      frontMm: number;
      /** Positive moves the front motors aft. */
      byMm: number;
      /** How far that alone moves the launch balance. Positive is aft. */
      cgShiftMm: number;
      /** What then puts the balance on target. */
      battery: BatteryMove | "blocked" | null;
      /** Least margin after both moves. */
      margin: number;
      /** New overlaps at that position. */
      clash: string | null;
      changes: Record<string, string>;
    };

/** Shares this close to equal gain nothing from a move. */
const EVEN = 0.98;

/**
 * What would bring every lift motor to the recommended margin, or to an equal
 * share when the motors together give less than that. The front pair
 * shares the load equally, by bench thrust, where
 * Σ(bench thrust × x) ÷ Σ bench thrust equals the balance point.
 */
export function motorFix(
  draft: Draft,
  geometry: Geometry,
  loads: Part[][],
  result: Evaluation | null,
  range: CgRange = cgRange(draft, geometry, loads[0]),
  /** The study with its estimates, which no part position changes. */
  preview: Draft = draft
): MotorFix | null {
  const rotors = rotorMargins(draft, loads);
  const [launch] = loads;
  const cg = balance(launch);
  if (!rotors || !cg || !rotors.some(belowRecommended)) return null;

  const cgMm = cg[0] * 1000;
  const holdMm =
    range.target?.mm ??
    Math.min(
      range.aftMm ?? Infinity,
      Math.max(range.forwardMm ?? -Infinity, cgMm)
    );
  const lifting = launch.filter(liftsInHover);
  const bench = (parts: Part[]) =>
    parts.reduce((sum, { benchKg }) => sum + benchKg!, 0);
  const ratio = bench(lifting) / Math.max(...loads.map(massOf));
  const enough = Math.min(RECOMMENDED_HOVER_THRUST_RATIO, EVEN * ratio);
  if (leastMargin(rotors) >= enough) return { cause: "thrust", ratio };

  const held = marginsAt(
    launch,
    [holdMm / 1000, cg[1], cg[2]],
    densityAt(draft)
  );
  if (held && leastMargin(held) >= enough)
    return { cause: "cg", battery: batteryMove(draft, geometry, loads, range) };

  const middle = middleOf(lifting);
  const front = lifting.filter(({ point }) => point[0] < middle);
  const rear = lifting.filter((part) => !front.includes(part));
  if (!front.length || !rear.length) return null;
  const rearMoment = rear.reduce(
    (sum, { benchKg, point }) => sum + benchKg! * point[0] * 1000,
    0
  );
  const frontMm = (holdMm * bench(lifting) - rearMoment) / bench(front);
  const place = (from: Draft, changes: Record<string, string>) => {
    const next = writeChoices(from, changes);
    return {
      draft: next,
      loads: [false, true].map((landing) =>
        equipment(next, geometry, result, landing, preview)
      ),
    };
  };
  const motors = Object.fromEntries(
    front.map(({ id }) => [keyFor(id, "x"), toText(frontMm, 1)])
  );
  const moved = place(draft, motors);
  const movedCg = balance(moved.loads[0]);
  if (!movedCg) return null;
  const battery = batteryMove(moved.draft, geometry, moved.loads, range);
  const changes = {
    ...motors,
    ...(battery &&
      battery !== "blocked" && {
        [keyFor("battery", "x")]: toText(battery.toMm, 1),
      }),
  };
  const settled = place(draft, changes);
  const after = rotorMargins(settled.draft, settled.loads);
  if (!after) return null;
  const hits = clashes(settled.draft, geometry, settled.loads[0]);
  const before = hits.length ? clashes(draft, geometry, launch) : [];
  const clash = hits.find(({ message }) =>
    before.every((other) => other.message !== message)
  );
  return {
    cause: "placement",
    frontMm,
    byMm: frontMm - front[0].point[0] * 1000,
    cgShiftMm: movedCg[0] * 1000 - cgMm,
    battery,
    margin: leastMargin(after),
    clash: clash?.message ?? null,
    changes,
  };
}
