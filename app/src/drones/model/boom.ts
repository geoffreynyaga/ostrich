import { z } from "zod";

import { GRAVITY_MPS2 } from "../../domain/constants";
import type { Surface } from "./designFields";
import type { Part } from "./equipment";
import {
  readChoice,
  readNumber,
  toText,
  type ChoiceField,
  type NumberField,
} from "./fields";
import { liftsInHover, rotorArms, type RotorArm } from "./hover";
import type { Draft } from "./study";
import {
  bendingMpa,
  endLoad,
  MM_PER_M,
  stiffnessNm2,
  tubeKg,
  tubeOf,
  tubeOptions,
  type Tube,
  type TubeReading,
} from "./tube";
import { SOLD_TUBES, type SoldTube } from "./tubeCatalogue";
import { sectionAt } from "./vortexLattice";

const positive = z.number().positive("Enter a value above zero.");
const KEANE = "Keane et al., Small Unmanned Fixed-wing Aircraft Design";

export const BOOM_MATERIAL: ChoiceField = {
  id: "boomMaterial",
  kind: "choice",
  step: "equipment",
  label: "Boom material",
  hint: "What the two tubes that carry the lift motors are made of. It sets their stiffness, strength and mass.",
  options: tubeOptions,
};
export const BOOM_OUTER: NumberField = {
  id: "boomOuter",
  kind: "number",
  step: "equipment",
  label: "Boom outside diameter",
  unit: "mm",
  schema: positive,
  hint: "Each tube runs from the front lift motor to the rear one on its side. A wider tube bends far less for the same mass.",
  cite: `${KEANE}, Table 15.1`,
};
export const BOOM_WALL: NumberField = {
  id: "boomWall",
  kind: "number",
  step: "equipment",
  label: "Boom wall thickness",
  unit: "mm",
  schema: positive,
  hint: "Thickness of the tube wall. Pick a size that is sold, since tubes are rarely made to order.",
  typical: "0.75 to 2 mm for carbon tubes on aircraft up to 30 kg",
  cite: `${KEANE}, section 14.1`,
};
export const BOOM_FIELDS = [BOOM_MATERIAL, BOOM_OUTER, BOOM_WALL];

/** The tube under each pair of lift motors, once every entry is settled. */
export const readBoom = (draft: Draft): TubeReading =>
  tubeOf(
    readChoice(draft, BOOM_MATERIAL),
    readNumber(draft, BOOM_OUTER),
    readNumber(draft, BOOM_WALL)
  );

/** Front and rear lift motor of each boom, left then right. */
export function boomPairs(parts: Part[]): [Part, Part][] {
  const lifts = parts.filter(liftsInHover);
  return [-1, 1].flatMap((side) => {
    const pair = lifts
      .filter(({ point }) => Math.sign(point[1]) === side)
      .sort((a, b) => a.point[0] - b.point[0]);
    return pair.length === 2 ? [[pair[0], pair[1]] as [Part, Part]] : [];
  });
}

const boomLengths = (parts: Part[]) =>
  boomPairs(parts).map(([front, rear]) =>
    Math.hypot(...front.point.map((at, i) => rear.point[i] - at))
  );

/** Bench thrust in newtons and arm of each lift motor. */
const motorLoads = (arms: RotorArm[], parts: Part[]) =>
  arms.map(({ id, armM, betweenM }) => ({
    armM,
    betweenM,
    forceN: (parts.find((part) => part.id === id)?.benchKg ?? 0) * GRAVITY_MPS2,
  }));

/** The motor that bends its boom the most. */
const hardestMotor = (arms: RotorArm[], parts: Part[]) =>
  motorLoads(arms, parts).reduce((most, load) =>
    load.forceN * load.armM > most.forceN * most.armM ? load : most
  );

/** The hardest bending from a motor at full bench thrust, and both tubes' mass. */
export function boomLoad(tube: Tube, arms: RotorArm[], parts: Part[]) {
  const { armM, betweenM, forceN } = hardestMotor(arms, parts);
  const momentNm = forceN * armM;
  const stressMpa = bendingMpa(tube, momentNm);
  const lengthM = boomLengths(parts).reduce((sum, length) => sum + length, 0);
  return {
    armM,
    momentNm,
    stressMpa,
    share: stressMpa / tube.material.strengthMpa,
    ...endLoad(tube, forceN, armM, betweenM),
    kg: tubeKg(tube, lengthM),
  };
}

/** Raymer, Aircraft Design, 6th ed., pages 494 and 511. */
export const SAFETY_FACTOR = 1.5;
/** HyperX Carbon's tube guide gives this share of the arm for a drone arm. */
export const MOVEMENT_SHARE = 1 / 150;

/**
 * The two limits on a boom, each as the share of it that is used, and the one
 * nearest its limit. A share above 1 fails.
 */
export function boomChecks(tube: Tube, arms: RotorArm[], parts: Part[]) {
  const load = boomLoad(tube, arms, parts);
  // A lighter motor on a longer arm can use more of its movement limit.
  const moving = motorLoads(arms, parts)
    .filter(({ armM }) => armM > 0)
    .map(({ forceN, armM, betweenM }) => {
      const end = endLoad(tube, forceN, armM, betweenM);
      const allowedMm = armM * MOVEMENT_SHARE * MM_PER_M;
      return { ...end, allowedMm, used: end.movesMm / allowedMm };
    })
    .reduce((most, next) => (next.used > most.used ? next : most));
  const used = {
    strength: SAFETY_FACTOR * load.share,
    movement: moving.used,
  };
  return {
    ...load,
    movesMm: moving.movesMm,
    tiltsDeg: moving.tiltsDeg,
    allowedMm: moving.allowedMm,
    used,
    decides:
      used.strength > used.movement
        ? ("strength" as const)
        : ("movement" as const),
    passes: Math.max(used.strength, used.movement) <= 1,
  };
}

export interface BoomOption {
  tube: SoldTube;
  /** Every shop that sells this size in a long enough piece. */
  shops: Pick<SoldTube, "supplier" | "source">[];
  check: ReturnType<typeof boomChecks>;
}

/** The entries that hold a tube from the catalogue. */
export const boomEntries = ({ outerMm, wallMm, material }: Tube) => ({
  [BOOM_MATERIAL.id]: material.id,
  [BOOM_OUTER.id]: toText(outerMm),
  [BOOM_WALL.id]: toText(wallMm),
});

/** What has to be settled before a boom can be sized. */
export function boomNeeds(
  parts: Part[],
  wing: Surface | null,
  thickness: number | null,
  /** The front wing of a tandem. */
  front?: Surface
): string[] {
  const lifts = parts.filter(liftsInHover);
  const needs = [
    lifts.some(({ benchKg }) => !benchKg) && "the motors that lift",
    lifts.some(({ provisional, invalid }) => provisional || invalid) &&
      "the positions of those motors",
    !wing && "the wing dimensions",
    !thickness && "the wing section thickness",
  ].filter((need) => need !== false);
  if (needs.length || !wing) return needs;
  if (boomPairs(parts).length < 2)
    return ["a front and a rear motor on each side"];
  return hardestMotor(rotorArms(parts, wing, front), parts).armM > 0
    ? []
    : ["lift motors that stand clear of the wing"];
}

/**
 * Tubes on sale that pass every check, lightest first. The first is the one to
 * suggest. After it come the lightest that is stiffer and the lightest from
 * each other supplier. Empty when an entry is missing or no tube is enough.
 */
export function suggestBooms(
  parts: Part[],
  wing: Surface | null,
  thickness: number | null,
  /** The front wing of a tandem. */
  front?: Surface
): BoomOption[] {
  if (!wing || boomNeeds(parts, wing, thickness, front).length) return [];
  const arms = rotorArms(parts, wing, front);
  const longest = Math.max(...boomLengths(parts));
  const passing = SOLD_TUBES.filter(({ longestM }) => longestM >= longest)
    .map((tube) => ({ tube, check: boomChecks(tube, arms, parts) }))
    .filter(({ check }) => check.passes)
    .sort((a, b) => a.check.kg - b.check.kg);
  if (!passing.length) return [];
  const [best] = passing;
  const chosen = passing.filter(
    ({ tube }, i) =>
      i === passing.findIndex((other) => other.tube.supplier === tube.supplier)
  );
  const stiffer = passing.find(
    ({ tube }) =>
      tube.supplier === best.tube.supplier &&
      stiffnessNm2(tube) > stiffnessNm2(best.tube)
  );
  const sizeOf = (tube: Tube) => Object.values(boomEntries(tube)).join();
  const sizes = new Set(
    [...chosen, ...(stiffer ? [stiffer] : [])].map(({ tube }) => sizeOf(tube))
  );
  return [...sizes]
    .map((size) => {
      const sold = passing.filter(({ tube }) => sizeOf(tube) === size);
      return { ...sold[0], shops: sold.map(({ tube }) => tube) };
    })
    .sort((a, b) => a.check.kg - b.check.kg);
}

/** Deepest point of the wing section where a boom passes, on the thinner side. */
export const wingDepthMm = (
  parts: Part[],
  wing: Surface,
  thickness: number,
  /** The front wing of a tandem. */
  front?: Surface
) =>
  Math.min(
    ...boomPairs(parts).flatMap(([{ point }]) =>
      (front ? [wing, front] : [wing]).map((on) => {
        const tip = on.stations[on.stations.length - 1].y;
        const { chord } = sectionAt(on, Math.min(tip, Math.abs(point[1])));
        return chord * thickness * MM_PER_M;
      })
    )
  );
