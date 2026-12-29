import { z } from "zod";

import { GRAVITY_MPS2 } from "../../domain/constants";
import { boomPairs, readBoom, SAFETY_FACTOR } from "./boom";
import type { Geometry } from "./designFields";
import { isPetrol } from "./engine";
import {
  aboveBoom,
  balance,
  coordinate,
  keyFor,
  type Part,
} from "./equipment";
import type { Evaluation, EvidenceItem } from "./evaluate";
import {
  readChoice,
  readNumber,
  readText,
  toText,
  type ChoiceField,
  type NumberField,
} from "./fields";
import { bodyCutAt, raisedTailX } from "./geometry";
import { hasLiftRotors, tiltsFront } from "./liftSystem";
import { partFaces, type Face, type Point } from "./mesh";
import { RIB_MATERIALS } from "./ribs";
import { sectionHeights } from "./section";
import type { Draft } from "./study";
import {
  MM_PER_M,
  TUBE_MATERIALS,
  tubeOptions,
  type TubeMaterial,
} from "./tube";

const RAYMER = "Raymer, Aircraft Design: A Conceptual Approach, 6th ed.";
const SOLD_LEGS =
  "260 Series carbon landing gear, 30 and 70 class, AliExpress item 1005012693160473, read December 2026";
const RADIANS = Math.PI / 180;
const positive = z.number().positive("Enter a value above zero.");

export type GearType = "studs" | "legs";

export const GEAR: ChoiceField = {
  id: "landingGear",
  kind: "choice",
  step: "equipment",
  label: "Landing gear type",
  hint: "What the aircraft stands on. An electric cruise motor stays off on the ground, so small studs under the body are enough. A petrol engine is started on the ground with its propeller turning, so it needs legs that hold the propeller clear.",
  options: [
    { value: "studs", label: "Studs", note: "Four under the body" },
    {
      value: "legs",
      label: "Bent legs",
      note: "Two U-shaped plates, front and rear",
    },
  ],
};
export const PROPELLER_STOP: ChoiceField = {
  id: "propellerStop",
  kind: "choice",
  step: "equipment",
  label: "Cruise propeller stops",
  hint: "Where the blades rest when the cruise motor is off. Blades that stop level or fold back stay above the ground. If they can stop at any angle, the landing gear has to be taller than their reach.",
  options: [
    {
      value: "clear",
      label: "Level or folded",
      note: "Held level by the controller, or a folding propeller",
    },
    { value: "any", label: "At any angle", note: "A blade can point down" },
  ],
};
export const GEAR_CLEARANCE: NumberField = {
  id: "gearClearance",
  kind: "number",
  step: "equipment",
  label: "Ground clearance",
  unit: "mm",
  schema: positive,
  hint: "Space left under the lowest point after the legs have bent. Allow for the grass and uneven ground where you land. No published figure for small unmanned aircraft was found, so none is suggested. The 7 inch propeller rule in 14 CFR 23.925 is for crewed aircraft.",
};
export const TOUCHDOWN: NumberField = {
  id: "touchdownSpeed",
  kind: "number",
  step: "equipment",
  label: "Touchdown speed",
  unit: "m/s",
  schema: positive,
  hint: "Downward speed the legs have to stop. The rotors are taken to carry the weight until the legs have bent.",
  typical:
    "0.5 m/s for ArduPilot's final descent. 1 to 1.5 m/s counts as a hard landing",
  cite: `${RAYMER}, p. 355`,
};
export const LEG_ANGLE: NumberField = {
  id: "legAngle",
  kind: "number",
  step: "equipment",
  label: "Leg angle",
  unit: "° from vertical",
  schema: positive.max(75, "Keep the angle at or below 75°."),
  hint: "How far each leg leans outwards. A larger angle gives a wider stance and a softer leg.",
  typical: "32 to 36 degrees on bent carbon legs sold for model aircraft",
  cite: SOLD_LEGS,
};
export const LEG_WIDTH: NumberField = {
  id: "legWidth",
  kind: "number",
  step: "equipment",
  label: "Plate width",
  unit: "mm",
  schema: positive,
  hint: "Width of the leg plate, measured fore and aft.",
  typical: "20 to 25 mm on bent carbon legs sold for small model engines",
  cite: SOLD_LEGS,
};
export const LEG_THICKNESS: NumberField = {
  id: "legThickness",
  kind: "number",
  step: "equipment",
  label: "Plate thickness",
  unit: "mm",
  schema: positive,
  hint: "Thickness of the leg plate. A thicker plate bends less and lowers the stress, but passes a harder landing on to the body.",
};
export const LEG_MATERIAL: ChoiceField = {
  id: "legMaterial",
  kind: "choice",
  step: "equipment",
  label: "Plate material",
  hint: "What the bent legs are made of. It sets their stiffness, strength and mass.",
  options: tubeOptions,
};
export const GEAR_FIELDS: (ChoiceField | NumberField)[] = [
  GEAR,
  PROPELLER_STOP,
  GEAR_CLEARANCE,
  TOUCHDOWN,
  LEG_ANGLE,
  LEG_WIDTH,
  LEG_THICKNESS,
  LEG_MATERIAL,
];

/** Whether the cruise propeller can be still on the ground. */
const canStop = (draft: Draft) => !isPetrol(draft) && !tiltsFront(draft);

/** The landing gear entries in use. Only aircraft with lift rotors have any. */
export function gearFields(draft: Draft): (ChoiceField | NumberField)[] {
  if (!hasLiftRotors(draft)) return [];
  const legs = readChoice(draft, GEAR) === "legs";
  return GEAR_FIELDS.filter((field) => {
    if (field === GEAR || field === GEAR_CLEARANCE) return true;
    return field === PROPELLER_STOP ? canStop(draft) : legs;
  });
}

/** A nominal size. Nothing sizes a stud, and its strength is not checked. */
const STUD_MM = 20;
const STUD_MATERIAL = RIB_MATERIALS.find(({ id }) => id === "nylon")!;

export interface LegPlate {
  angleDeg: number;
  widthMm: number;
  thicknessMm: number;
  material: TubeMaterial;
}

/** One leg of a pair, bent by the landing. */
export interface LegLoad {
  lengthM: number;
  strokeM: number;
  /** Movement across the leg over its length. */
  bend: number;
  forceN: number;
  /** Force on the leg over the weight it carries at rest. */
  loadG: number;
  stressMpa: number;
  /** Stress with the safety factor, over the strength. Above 1 fails. */
  used: number;
}

/** The studs or the bent plate at one place along the body. */
export interface GearPair {
  type: GearType;
  /** Distance out of each stud, or of each bend in the plate. */
  innerM: number;
  /** Distance out of each foot. */
  footM: number;
  heightM: number;
  plate: LegPlate | null;
  load: LegLoad | null;
  /** The whole landing gear this pair belongs to. */
  gear: GearPlan;
}

export interface GearPlan {
  type: GearType;
  /** Height of the feet before they carry any weight. */
  groundZ: number;
  bellyZ: number;
  /** What comes nearest to the ground. */
  lowest: LowPoint;
  /** Lowest point of the cruise propeller circle, when it stands upright. */
  propellerZ: number | null;
  /** Whether that propeller can point down on the ground. */
  turns: boolean;
  clearanceM: number;
  strokeM: number;
  kg: number;
  /** Mass the subsystems share leaves for it. */
  allowanceKg: number;
  /** Thinnest plate in whole mm that is strong enough. Null when none is. */
  thinnestMm?: number | null;
}

interface LowPoint {
  name: string;
  z: number;
}

const PROPELLER = "Cruise propeller";
const BELLY = "Belly";

type NewPart = Pick<Part, "id" | "name" | "point"> & {
  kg: number;
  sizeMm: Point;
  gear: GearPair;
};

export type GearReading =
  | { status: "none"; parts?: undefined }
  | {
      status: "open";
      parts?: undefined;
      needs: string[];
      /** Thinnest plate in whole mm that holds, once it can be found. */
      thinnestMm?: number | null;
    }
  | {
      status: "failed";
      parts?: undefined;
      message: string;
      thinnestMm?: number | null;
    }
  | { status: "ok"; plan: GearPlan; parts?: NewPart[] };

/** Sizes the lowest point waits for. */
function unsized(draft: Draft, parts: Part[]): string[] {
  const needs = new Set<string>();
  for (const { kind, group, sizeMm, propDiameterMm, tilts } of parts) {
    if (group === "Payload" && !sizeMm) needs.add("the payload size");
    if (kind === "lift" && !sizeMm) needs.add("the lift motors");
    if (kind === "motor" && !(sizeMm && (tilts || propDiameterMm)))
      needs.add("a confirmed cruise motor or engine size");
  }
  if (readBoom(draft).status !== "ok") needs.add("a confirmed boom size");
  return [...needs];
}

/** Every load and check of one study shares a geometry, so it is read once. */
const LOWS = new WeakMap<Geometry, LowPoint[]>();

/** The lowest point of the wing, the body and each tail surface. */
function airframeLows(geometry: Geometry): LowPoint[] {
  const known = LOWS.get(geometry);
  if (known) return known;
  const labels = new Map(
    [geometry.wing!, ...geometry.surfaces].map(({ id, label }) => [id, label])
  );
  const lows = partFaces(geometry, geometry.thickness!).map(
    ({ id, faces }) => ({
      name: labels.get(id) ?? BELLY,
      z: Math.min(...faces.flat().map(([, , z]) => z)),
    })
  );
  LOWS.set(geometry, lows);
  return lows;
}

/** Everything the gear has to stay under, once every size is known. */
function lowPoints(draft: Draft, geometry: Geometry, parts: Part[]) {
  const points: LowPoint[] = [];
  let propellerZ: number | null = null;
  const turns = !canStop(draft) || readChoice(draft, PROPELLER_STOP) === "any";
  for (const { kind, group, name, point, sizeMm, ...part } of parts) {
    if (kind !== "motor" && kind !== "lift" && group !== "Payload") continue;
    // A tilting motor points up on the ground, so its length is its height.
    const half = sizeMm![part.tilts ? 0 : 2] / 2 / MM_PER_M;
    points.push({ name, z: point[2] - half });
    if (kind !== "motor" || part.tilts) continue;
    const z = point[2] - part.propDiameterMm! / 2 / MM_PER_M;
    propellerZ = Math.min(propellerZ ?? z, z);
    if (turns) points.push({ name: PROPELLER, z });
  }
  for (const part of boomPairs(parts).flat()) {
    const { point, boomMm = 0 } = part;
    points.push({
      name: "Lift boom",
      z: point[2] - (aboveBoom(part, boomMm) + boomMm / 2) / MM_PER_M,
    });
  }
  return { points: [...points, ...airframeLows(geometry)], propellerZ };
}

/** Where a pair meets the underside: how far out, and how high there. */
function seatAt(
  { body, wing, thickness }: Geometry,
  x: number,
  type: GearType
) {
  if (!body) {
    const [root] = wing!.stations;
    const along = Math.min(1, Math.max(0, (x - root.x) / root.chord));
    const [below] = sectionHeights(wing!.airfoil, thickness!)(along);
    return { innerM: root.chord / 6, topZ: below * root.chord };
  }
  const { width, height, radius, centre } = bodyCutAt(body, x - body.noseX);
  const innerM = Math.max(width / 4, width / 2 - (radius ?? width / 2));
  const lowest = centre - height / 2;
  // A plate lies flat under the lowest line. A stud follows the skin up.
  if (type === "legs") return { innerM, topZ: lowest };
  if (radius === null)
    return {
      innerM,
      topZ: centre - (height / 2) * Math.sqrt(1 - (2 * innerM / width) ** 2),
    };
  const past = Math.max(0, innerM - width / 2 + radius);
  return { innerM, topZ: lowest + radius - Math.sqrt(radius ** 2 - past ** 2) };
}

/** Share of the body length between the middle and each pair, to begin with. */
const REACH = 0.15;

/** Pairs evenly ahead of and behind the balance point, clear of a load. */
function suggestedX(
  { body, wing }: Geometry,
  parts: Part[],
  centreX: number,
  lengthMm: number
): [number, number] {
  const from = body ? body.noseX : 0;
  const long = body ? body.length : wing!.stations[0].chord;
  const to = (body && raisedTailX(body)) ?? from + long;
  const edge = lengthMm / 2 / MM_PER_M;
  return ([-1, 1] as const).map((side) => {
    let x = centreX + side * REACH * long;
    for (const { id, point, sizeMm } of parts) {
      if (id !== "payloadBelly" || !sizeMm) continue;
      const gap = sizeMm[0] / 2 / MM_PER_M + edge;
      if (Math.abs(x - point[0]) < gap) x = point[0] + side * (gap + 0.001);
    }
    return Math.min(to - edge, Math.max(from + edge, x));
  }) as [number, number];
}

/**
 * One leg as a beam held at its bend. S = F sin²θ l³ ÷ 3EI, Raymer Eq. 11.18,
 * and the leg stops `massKg` moving at `speed`, Eq. 11.8, or carries it still.
 */
export function legLoad(
  { angleDeg, widthMm, thicknessMm, material }: LegPlate,
  heightM: number,
  massKg: number,
  speed: number
): LegLoad {
  const lean = Math.sin(angleDeg * RADIANS);
  const lengthM = heightM / Math.cos(angleDeg * RADIANS);
  const [w, t] = [widthMm / MM_PER_M, thicknessMm / MM_PER_M];
  const inertia = (w * t ** 3) / 12;
  const stiffness =
    (3 * material.modulusGpa * 1e9 * inertia) / (lean ** 2 * lengthM ** 3);
  const weightN = massKg * GRAVITY_MPS2;
  const forceN = Math.max(weightN, speed * Math.sqrt(massKg * stiffness));
  const stressMpa = (6 * forceN * lean * lengthM) / (w * t ** 2) / 1e6;
  return {
    lengthM,
    strokeM: forceN / stiffness,
    bend: forceN / stiffness / lean / lengthM,
    forceN,
    loadG: forceN / weightN,
    stressMpa,
    used: (SAFETY_FACTOR * stressMpa) / material.strengthMpa,
  };
}

interface Stance {
  seats: { x: number; innerM: number; topZ: number }[];
  /** Mass on each leg of the front pair, then of the rear one. */
  massKg: number[];
  lowest: LowPoint;
  clearanceM: number;
}

const ROUNDS = 200;

/**
 * Most a leg may move across itself, over its length. Beyond it the beam
 * formula is over a tenth out, Bisshopp and Drucker, 1945.
 */
export const MOST_BEND = 1 / 3;

/**
 * Leg height and bending depend on each other, so they are settled together
 * from legs that do not bend. Null when a leg would pass `MOST_BEND`.
 */
function settleLegs(
  { seats, massKg, lowest, clearanceM }: Stance,
  plate: LegPlate,
  speed: number
) {
  const under = seats.map(({ topZ }) => topZ - plate.thicknessMm / MM_PER_M);
  const plateZ = Math.min(...under);
  const low =
    plateZ < lowest.z ? { name: "Landing gear plate", z: plateZ } : lowest;
  let strokeM = 0;
  for (let round = 0; round < ROUNDS; round += 1) {
    const groundZ = low.z - clearanceM - strokeM;
    const loads = seats.map(({ topZ }, i) =>
      legLoad(plate, topZ - groundZ, massKg[i], speed)
    );
    if (loads.some(({ bend }) => bend > MOST_BEND)) return null;
    const next = Math.max(...loads.map((load) => load.strokeM));
    if (Math.abs(next - strokeM) < 1e-7)
      return { groundZ, lowest: low, strokeM: next, loads };
    strokeM = next;
  }
  return null;
}

/** The thinnest plate in whole mm that passes, up to half as thick as wide. */
function thinnest(
  stance: Stance,
  plate: Omit<LegPlate, "thicknessMm">,
  speed: number
) {
  const most = plate.widthMm / 2;
  for (let thicknessMm = 1; thicknessMm <= most; thicknessMm += 1) {
    const settled = settleLegs(stance, { ...plate, thicknessMm }, speed);
    if (settled?.loads.every(({ used }) => used <= 1)) return thicknessMm;
  }
  return null;
}

/** Corners across a bent plate from the left foot to the right. */
function profile(
  { innerM, heightM, plate }: Pick<GearPair, "innerM" | "heightM" | "plate">
): [outer: [number, number][], inner: [number, number][]] {
  const angle = plate!.angleDeg * RADIANS;
  const t = plate!.thicknessMm / MM_PER_M;
  const across = t / Math.cos(angle);
  const out = (down: number) => innerM + down * Math.tan(angle);
  const mirrored = (points: [number, number][]): [number, number][] => [
    ...points.map(([y, z]): [number, number] => [-y, z]),
    ...[...points].reverse(),
  ];
  return [
    mirrored([
      [out(heightM), -heightM],
      [innerM, 0],
    ]),
    mirrored([
      [out(heightM) - across, -heightM],
      [out(t) - across, -t],
    ]),
  ];
}

/** Area of a plate or of a pair of studs seen from the front, in m². */
export function frontArea(pair: GearPair): number {
  if (!pair.plate) return (2 * pair.heightM * STUD_MM) / MM_PER_M;
  const [outer, inner] = profile(pair);
  const loop = [...outer, ...[...inner].reverse()];
  return Math.abs(
    loop.reduce((sum, [y, z], i) => {
      const [nextY, nextZ] = loop[(i + 1) % loop.length];
      return sum + (y * nextZ - nextY * z) / 2;
    }, 0)
  );
}

const pairKg = (pair: GearPair) =>
  pair.plate
    ? (frontArea(pair) * pair.plate.widthMm * pair.plate.material.density) /
      MM_PER_M
    : 2 *
      (Math.PI / 4) *
      (STUD_MM / MM_PER_M) ** 2 *
      pair.heightM *
      STUD_MATERIAL.density;

/** The flat faces of a bent plate about its own middle, in metres. */
export function plateFaces(pair: GearPair): Face[] {
  const half = pair.plate!.widthMm / 2 / MM_PER_M;
  const [outer, inner] = profile(pair);
  const at = (x: number, [y, z]: [number, number]): Point => [
    x,
    y,
    z + pair.heightM / 2,
  ];
  const spans = outer.slice(1).flatMap((_, i): Face[] => {
    const [a, b, c, d] = [outer[i], outer[i + 1], inner[i + 1], inner[i]];
    return [
      [at(-half, a), at(half, a), at(half, b), at(-half, b)],
      [at(-half, c), at(half, c), at(half, d), at(-half, d)],
      [at(-half, a), at(-half, b), at(-half, c), at(-half, d)],
      [at(half, d), at(half, c), at(half, b), at(half, a)],
    ];
  });
  const last = outer.length - 1;
  const foot = (a: [number, number], b: [number, number]): Face => [
    at(-half, a),
    at(half, a),
    at(half, b),
    at(-half, b),
  ];
  return [
    ...spans,
    foot(inner[0], outer[0]),
    foot(outer[last], inner[last]),
  ];
}

/** Each stud of a pair about the middle of the pair, in metres. */
export const studsOf = ({ innerM, heightM }: GearPair) =>
  [-1, 1].map((side) => ({
    from: [0, side * innerM, heightM / 2] as Point,
    to: [0, side * innerM, -heightM / 2] as Point,
    outerMm: STUD_MM,
  }));

/**
 * The landing gear under the placed `parts`, sized for the heaviest load. The
 * masses and positions have to be settled, since they decide each leg's load.
 */
export function landingGear(
  draft: Draft,
  geometry: Geometry,
  /** Every other part, with the masses of the launch. */
  parts: Part[],
  result: Evaluation | null
): GearReading {
  const type = readChoice(draft, GEAR) as GearType | null;
  const fields = gearFields(draft);
  if (!type || !fields.length) return { status: "none" };
  const value = (field: NumberField) => {
    const reading = readNumber(draft, field);
    return reading.status === "ok" ? reading.value : null;
  };
  const legs = type === "legs";
  const material = TUBE_MATERIALS.find(
    ({ id }) => id === readChoice(draft, LEG_MATERIAL)
  );
  const thicknessMm = value(LEG_THICKNESS);
  const centre = balance(parts);
  const waiting = fields
    .filter(
      (field) =>
        field !== LEG_THICKNESS &&
        (field.kind === "number"
          ? value(field) === null
          : !readChoice(draft, field))
    )
    .map(({ label }) => label.toLowerCase());
  const needs = [
    ...waiting,
    ...unsized(draft, parts),
    ...(geometry.wing && geometry.thickness ? [] : ["the airframe dimensions"]),
    ...(result ? [] : ["the takeoff mass"]),
    ...(result && !centre ? ["confirmed part positions"] : []),
  ];
  if (needs.length || !result || !centre)
    return {
      status: "open",
      needs: [
        ...needs,
        ...(legs && thicknessMm === null ? ["plate thickness"] : []),
      ],
    };

  const [centreX] = centre;
  const { points, propellerZ } = lowPoints(draft, geometry, parts);
  const plate = {
    angleDeg: value(LEG_ANGLE)!,
    widthMm: value(LEG_WIDTH)!,
    material: material!,
  };
  const speed = value(TOUCHDOWN)!;
  const lengthMm = legs ? plate.widthMm : STUD_MM;
  const suggested = suggestedX(geometry, parts, centreX, lengthMm);
  const ids = ["gearFront", "gearRear"];
  const seats = ids.map((id, i) => {
    const entry = readText(draft.choices[keyFor(id, "x")] ?? "", coordinate);
    const x = entry.status === "ok" ? entry.value / MM_PER_M : suggested[i];
    return { x, ...seatAt(geometry, x, type) };
  });
  const apart = seats[1].x - seats[0].x;
  if (!(apart > lengthMm / MM_PER_M))
    return {
      status: "failed",
      message: "The rear landing gear has to stand behind the front one.",
    };
  const onFront = Math.min(1, Math.max(0, (seats[1].x - centreX) / apart));
  const stance: Stance = {
    seats,
    massKg: [onFront, 1 - onFront].map((share) =>
      // A pair with nothing on it still has to pass a landing.
      Math.max(0.05, share) * (result.loadedKg / 2)
    ),
    lowest: points.reduce((low, next) => (next.z < low.z ? next : low)),
    clearanceM: value(GEAR_CLEARANCE)! / MM_PER_M,
  };

  let settled: {
    groundZ: number;
    lowest: LowPoint;
    strokeM: number;
    loads: (LegLoad | null)[];
  } = {
    groundZ: stance.lowest.z - stance.clearanceM,
    lowest: stance.lowest,
    strokeM: 0,
    loads: [null, null],
  };
  let whole: LegPlate | null = null;
  let thinnestMm: number | null | undefined;
  if (legs) {
    thinnestMm = thinnest(stance, plate, speed);
    if (thicknessMm === null)
      return { status: "open", needs: ["plate thickness"], thinnestMm };
    whole = { ...plate, thicknessMm };
    const bent = settleLegs(stance, whole, speed);
    if (!bent)
      return {
        status: "failed",
        message: "The legs bend by more than a third of their length. Use a thicker plate.",
        thinnestMm,
      };
    settled = bent;
  }
  const { groundZ, strokeM, loads } = settled;
  const systems = parts.find(({ kind }) => kind === "systems");
  const underneath = geometry.body ? BELLY : geometry.wing!.label;
  const plan: GearPlan = {
    type,
    groundZ,
    bellyZ: points.find(({ name }) => name === underneath)!.z,
    lowest: settled.lowest,
    propellerZ,
    turns: points.some(({ name }) => name === PROPELLER),
    clearanceM: stance.clearanceM,
    strokeM,
    kg: 0,
    allowanceKg: systems?.kg ?? 0,
    thinnestMm,
  };
  const built = seats.map(({ x, innerM, topZ }, i): NewPart => {
    const heightM = topZ - groundZ;
    const footM = legs
      ? innerM + heightM * Math.tan(whole!.angleDeg * RADIANS)
      : innerM;
    const pair: GearPair = {
      type,
      innerM,
      footM,
      heightM,
      plate: whole,
      load: loads[i],
      gear: plan,
    };
    const kg = pairKg(pair);
    plan.kg += kg;
    return {
      id: ids[i],
      name: `${i ? "Rear" : "Front"} ${legs ? "legs" : "studs"}`,
      point: [x, 0, (topZ + groundZ) / 2],
      kg,
      sizeMm: [
        lengthMm,
        2 * footM * MM_PER_M + (legs ? 0 : STUD_MM),
        heightM * MM_PER_M,
      ].map((mm) => Number(toText(mm, 3))) as Point,
      gear: pair,
    };
  });
  return { status: "ok", plan, parts: built };
}

/** The gear already placed among `parts`, or why there is none. */
export function readGear(
  draft: Draft,
  geometry: Geometry,
  parts: Part[],
  result: Evaluation | null
): GearReading {
  const placed = parts.flatMap(({ gear }) => gear ?? []);
  return placed.length
    ? { status: "ok", plan: placed[0].gear }
    : landingGear(draft, geometry, parts, result);
}

/** Least lean sideways: 90° less the 63° overturn angle, Raymer p. 343. */
export const LEAST_SIDE_DEG = 27;
/** Least lean fore and aft, from the 15° tipback rule, Raymer p. 343. */
export const LEAST_LENGTH_DEG = 15;

export interface Stands {
  /** How far the aircraft leans before it tips over, in degrees. */
  sideDeg: number;
  forwardDeg: number;
  aftDeg: number;
}

/** How far it can lean, for the least steady of the balance points given. */
export function standsOf(parts: Part[], cgs: (Point | null)[]): Stands | null {
  const pairs = parts.filter(({ gear }) => gear);
  if (pairs.length < 2 || cgs.some((cg) => !cg)) return null;
  const [front, rear] = pairs;
  const leans = (cgs as Point[]).map(([x, y, z]) => {
    const height = z - front.gear!.gear.groundZ;
    const lean = (room: number) => Math.atan2(room, height) / RADIANS;
    const along = (x - front.point[0]) / (rear.point[0] - front.point[0]);
    const footM =
      front.gear!.footM + along * (rear.gear!.footM - front.gear!.footM);
    return {
      sideDeg: lean(footM - Math.abs(y)),
      forwardDeg: lean(x - front.point[0]),
      aftDeg: lean(rear.point[0] - x),
    };
  });
  const least = (key: keyof Stands) =>
    Math.min(...leans.map((lean) => lean[key]));
  return {
    sideDeg: least("sideDeg"),
    forwardDeg: least("forwardDeg"),
    aftDeg: least("aftDeg"),
  };
}

const mm = (metres: number) => `${toText(metres * MM_PER_M, 1)} mm`;

/** What the landing gear checks found, at launch and at landing. */
export function gearEvidence(
  draft: Draft,
  parts: Part[],
  reading: GearReading,
  cgs: (Point | null)[]
): EvidenceItem[] {
  if (!gearFields(draft).length) return [];
  const label = "Landing gear";
  const id = "landing-gear";
  if (reading.status === "none")
    return [
      {
        id,
        label,
        finding: "not-checked",
        detail: "Choose studs or bent legs on Equipment.",
      },
    ];
  if (reading.status === "open")
    return [
      {
        id,
        label,
        finding: "not-checked",
        detail: `Needs ${reading.needs.join(", ")}.`,
      },
    ];
  if (reading.status === "failed")
    return [{ id, label, finding: "not-met", detail: reading.message }];
  const { plan } = reading;
  const items: EvidenceItem[] = [];
  if (plan.propellerZ !== null) {
    const gap = plan.propellerZ - plan.groundZ - plan.strokeM;
    items.push({
      id: "propeller-ground",
      label: "Cruise propeller above the ground",
      finding: gap > 0 ? "met" : "warning",
      detail:
        gap > 0
          ? `${mm(gap)} left under the propeller circle once the gear has bent`
          : `The propeller has to stop level or folded. A blade pointing down would reach ${mm(-gap)} below the feet`,
    });
  }
  const loads = parts.flatMap(({ gear }) => gear?.load ?? []);
  if (loads.length) {
    const used = Math.max(...loads.map((load) => load.used));
    items.push({
      id: "gear-strength",
      label: "Landing leg strength",
      finding: used <= 1 ? "met" : "not-met",
      detail: `${toText(used * 100, 0)}% of the strength used at touchdown, with a safety factor of ${SAFETY_FACTOR}`,
    });
  }
  const stands = standsOf(parts, cgs);
  if (stands) {
    const along = Math.min(stands.forwardDeg, stands.aftDeg);
    let finding: EvidenceItem["finding"] = "met";
    if (Math.min(along, stands.sideDeg) <= 0) finding = "not-met";
    else if (stands.sideDeg < LEAST_SIDE_DEG || along < LEAST_LENGTH_DEG)
      finding = "warning";
    items.push({
      id: "gear-stance",
      label: "Stands without tipping over",
      finding,
      detail: `Tips after leaning ${toText(stands.sideDeg, 0)}° sideways, ${toText(stands.forwardDeg, 0)}° forward or ${toText(stands.aftDeg, 0)}° back. At least ${LEAST_SIDE_DEG}° sideways and ${LEAST_LENGTH_DEG}° fore and aft is usual`,
    });
  }
  if (plan.kg > plan.allowanceKg)
    items.push({
      id: "gear-mass",
      label: "Landing gear mass",
      finding: "not-met",
      detail: `The landing gear weighs ${toText(plan.kg, 2)} kg, but the subsystems share leaves ${toText(plan.allowanceKg, 2)} kg for it. Raise Subsystems on Sizing`,
    });
  return items;
}
