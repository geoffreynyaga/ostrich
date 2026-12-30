import { GRAVITY_MPS2 } from "../../domain/constants";
import { BOOM_MATERIAL, BOOM_OUTER, BOOM_WALL } from "./boomFields";
import type { Surface, TailBooms } from "./designFields";
import { aboveBoom, drawnSize, type Part } from "./equipment";
import type { Point } from "./mesh";
import { toText } from "./fields";
import { liftsInHover, rotorArms, type RotorArm } from "./hover";
import {
  bendingMpa,
  endLoad,
  MM_PER_M,
  stiffnessNm2,
  tubeKg,
  type Tube,
} from "./tube";
import { SOLD_TUBES, type SoldTube } from "./tubeCatalogue";
import { sectionAt } from "./vortexLattice";

export { BOOM_FIELDS, readBoom } from "./boomFields";
export { BOOM_MATERIAL, BOOM_OUTER, BOOM_WALL };

/** The two ends of each tail boom, as parts without a size or a mass. */
const tailEnds = ({
  y,
  z,
  fromX,
  toX,
  outerMm,
  material,
  mount,
  jointMm,
}: TailBooms): [Part, Part][] =>
  [-1, 1].map((side) => {
    const end = (x: number, place: string): Part => ({
      id: `tailBoom${side < 0 ? "Left" : "Right"}${place}`,
      name: `Tail boom, ${side < 0 ? "left" : "right"}`,
      kind: "boom",
      group: "Structure",
      point: [x, side * y, z],
      kg: 0,
      sizeMm: null,
      propDiameterMm: null,
      boomMm: outerMm,
      boomMaterial: material,
      boomMount: mount,
      jointMm,
      provisional: false,
      invalid: false,
    });
    return [end(fromX, "Front"), end(toX, "Rear")];
  });

/**
 * Front and rear lift motor of each boom, left then right. Without lift motors
 * they are the ends of the booms that carry the tail.
 */
export function boomPairs(parts: Part[], booms?: TailBooms): [Part, Part][] {
  const lifts = parts.filter(liftsInHover);
  if (!lifts.length) return booms ? tailEnds(booms) : [];
  return [false, true].flatMap((outer) =>
    [-1, 1].flatMap((side) => {
      const pair = lifts
        .filter(
          ({ point, outerBoom }) =>
            Boolean(outerBoom) === outer && Math.sign(point[1]) === side
        )
        .sort((a, b) => a.point[0] - b.point[0]);
      return pair.length === 2 ? [[pair[0], pair[1]] as [Part, Part]] : [];
    })
  );
}

export interface BoomTube {
  from: Point;
  to: Point;
  outerMm: number;
  material?: string;
}

/** The axis of each boom, left then right, on to a tail that stands on it. */
export const boomTubes = (parts: Part[], booms?: TailBooms): BoomTube[] =>
  boomPairs(parts, booms).flatMap((pair) => {
    const { boomMm, boomMaterial } = pair[0];
    if (!boomMm) return [];
    const [from, rear] = pair.map((part): Point => {
      const [x, y, z] = part.point;
      return [x, y, z - aboveBoom(part, boomMm) / MM_PER_M];
    });
    // Each boom goes on to its cruise motor, with the motor on its end.
    const endAt = (end: Part["boomEnd"]) =>
      parts
        .filter(
          (part) =>
            !pair[0].outerBoom &&
            part.boomEnd === end &&
            Math.sign(part.point[1]) === Math.sign(from[1])
        )
        .map((part) => {
          const half = (drawnSize(part)?.[0] ?? 0) / 2 / MM_PER_M;
          return part.point[0] + (end === "front" ? half : -half);
        });
    // A lift motor holds its place on the boom. A bare front end does not.
    const starts = endAt("front");
    const start =
      pair[0].kind === "boom" && starts.length
        ? starts[0]
        : Math.min(from[0], ...starts);
    const reach = Math.max(
      rear[0],
      pair[0].outerBoom ? rear[0] : (booms?.toX ?? rear[0]),
      ...endAt("rear")
    );
    const along = (x: number) =>
      from.map(
        (n, i) => n + ((x - from[0]) / (rear[0] - from[0] || 1)) * (rear[i] - n)
      ) as Point;
    return [
      {
        from: along(start),
        to: along(reach),
        outerMm: boomMm,
        material: boomMaterial,
      },
    ];
  });

export const lengthOfBoom = ({ from, to }: Pick<BoomTube, "from" | "to">) =>
  Math.hypot(...from.map((at, i) => to[i] - at));

const boomLengths = (parts: Part[], booms?: TailBooms) =>
  boomTubes(
    parts.map((part) => ({ ...part, boomMm: part.boomMm ?? 1 })),
    booms
  ).map(lengthOfBoom);

/** Mass of both booms, on to a tail that stands on them. */
export const boomsKg = (tube: Tube, parts: Part[], booms?: TailBooms) =>
  tubeKg(
    tube,
    boomLengths(parts, booms).reduce((sum, length) => sum + length, 0)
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
export function boomLoad(
  tube: Tube,
  arms: RotorArm[],
  parts: Part[],
  booms?: TailBooms
) {
  const { armM, betweenM, forceN } = hardestMotor(arms, parts);
  const momentNm = forceN * armM;
  const stressMpa = bendingMpa(tube, momentNm);
  return {
    armM,
    momentNm,
    stressMpa,
    share: stressMpa / tube.material.strengthMpa,
    ...endLoad(tube, forceN, armM, betweenM),
    kg: boomsKg(tube, parts, booms),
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
export function boomChecks(
  tube: Tube,
  arms: RotorArm[],
  parts: Part[],
  booms?: TailBooms
) {
  const load = boomLoad(tube, arms, parts, booms);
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
  front?: Surface,
  booms?: TailBooms
): BoomOption[] {
  if (!wing || boomNeeds(parts, wing, thickness, front).length) return [];
  const arms = rotorArms(parts, wing, front);
  const longest = Math.max(...boomLengths(parts, booms));
  const passing = SOLD_TUBES.filter(({ longestM }) => longestM >= longest)
    .map((tube) => ({ tube, check: boomChecks(tube, arms, parts, booms) }))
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
  front?: Surface,
  booms?: TailBooms
) =>
  Math.min(
    ...boomPairs(parts, booms).flatMap(([{ point }]) =>
      (front ? [wing, front] : [wing]).map((on) => {
        const tip = on.stations[on.stations.length - 1].y;
        const { chord } = sectionAt(on, Math.min(tip, Math.abs(point[1])));
        return chord * thickness * MM_PER_M;
      })
    )
  );
