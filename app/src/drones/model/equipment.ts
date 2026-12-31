import { LAYOUT } from "./layoutFields";
import { cgRange } from "./balanceLimits";

import { aileronSpan, boomGapM } from "./aileronSpan";
import { AILERON_CHORD_PCT, AILERON_INNER_PCT, numOr } from "./controlFields";
import { circleToPolygonMm, halfSurfacePolygon } from "./discGeometry";
import { RIB_SEPARATION_M } from "./ribs";
import { readBoom } from "./boomFields";
import {
  FOREPLANE,
  WINGLET_ID,
  TAILPLANE,
  VTAIL,
  type Body,
  type Geometry,
  type Surface,
} from "./designFields";
import type { Evaluation } from "./evaluate";
import { coordinate, readChoice, readText, toText } from "./fields";
import type { Point } from "./mesh";
import { bodyCutAt, sideArea, stationAt } from "./geometry";
import { ENVELOPE, envelopeMm, MOUNT, payloadPlan } from "./payloadFields";
import { camberAt, isWing, sectionLoop, SMOOTH_SECTION } from "./section";
import type { Draft } from "./study";
import { onBooms } from "./tail";

import {
  ENGINE,
  FUEL_KG_PER_LITRE,
  isPetrol,
  LIFT_BATTERY,
  selectedEngine,
  selectedLiftBattery,
} from "./engine";
import { shaftAboveCentre } from "./engineShape";
import { equipmentSize } from "./equipmentSize";
import { selectedHardware } from "./hardware";
import {
  drawnLift,
  hasLiftRotors,
  LIFT_ID,
  doubleBooms,
  rotorCount,
  liftMotors,
  liftsBelow,
  selectedLift,
  squaresLift,
  tiltsFront,
} from "./liftSystem";
import { liftCantDeg } from "./liftTilt";
import {
  AVIONICS_PARTS,
  estimateSize,
  type SizeEstimate,
} from "./referenceParts";
import { landingGear, type GearPair } from "./landingGear";
import {
  clearTop,
  foremostStanding,
  settle,
  settleOnTop,
  standClear,
  standsInside,
} from "./resting";
import { drivePlaceOf, motorCount, pushes } from "./powerSystem";
import { readSpar } from "./spar";
import { BOOM_MOUNT, WING_PARTS, type BoomMount } from "./wingFields";
import { boomDrop, jointWidthMm, tubesBeside } from "./wingTubes";
export { motorCount } from "./powerSystem";

const BOOM_ROUNDS = 8;

/** Payload of a tandem behind its front wing, as a share of the wing spacing. */
const TANDEM_PAYLOAD = 0.33;

/** Payload of a tandem of wings, behind the root of the rear one in metres. */
export const tandemPayloadX = (aheadM: number, chordM: number) =>
  chordM / 4 - aheadM * (1 - TANDEM_PAYLOAD);

/**
 * Where a drone with its tail behind should balance, behind the wing root in
 * metres. It is the middle of its limits at the starting tail volume.
 */
export const tailedBalanceX = (quarterX: number, meanChordM: number) =>
  quarterX - 0.025 * meanChordM;

/** Payload along the body when nothing sets it, as a share of the length. */
export const PAYLOAD_SHARE = 0.22;
/** Room between the payload and the parts on either side of it. */
const PAYLOAD_GAP_M = 0.01;
/** Closest the battery starts to the nose, as a share of the body length. */
const BATTERY_FORE = 0.12;
/** The same, for a drone that still balances too far aft from there. */
const BATTERY_FOREMOST = 0.08;
/** Furthest aft of its target a drone may start, as a share of the mean chord. */
const AFT_SLACK = 0.06;
/** Closest the flight controller starts to the tail, as a share of the length. */
const COMPUTER_AFT = 0.75;

export { dimensions, positiveMm } from "./equipmentSize";
/** Usual place of an aileron servo, out along the half-span. */
const SERVO_PCT = 70;
/** Room between an aileron servo and the hinge line behind it. */
const SERVO_GAP_MM = 1;
/** Parts a design can go without, by the ID of the part. */
export const OPTIONAL_PARTS = {
  companion: "Companion computer",
  powerboard: "Power distribution board",
} as const;
export type OptionalPart = keyof typeof OPTIONAL_PARTS;
export const optionalParts = Object.keys(OPTIONAL_PARTS) as OptionalPart[];
export const fittedKey = (id: OptionalPart) => `equipment.${id}.fitted`;
export const isFitted = (draft: Draft, id: OptionalPart) =>
  draft.choices[fittedKey(id)] === "yes" &&
  !draft.provisional.includes(fittedKey(id));
export const setupId = (draft: Draft) =>
  [
    motorCount(draft),
    draft.choices.payloadShape ?? "cargo",
    ...(isPetrol(draft)
      ? [
          "petrol",
          draft.choices[ENGINE.id],
          pushes(draft) ? "pusher" : "tractor",
          draft.choices[LIFT_BATTERY.id],
        ]
      : [draft.choices.hardwareId, pushes(draft) && "pusher"]),
    tiltsFront(draft) && "tilt",
    doubleBooms(draft) && "eight",
    squaresLift(draft) && "x",
    onBooms(draft) && "tail-booms",
    drivePlaceOf(draft) !== "wing" && `boom-${drivePlaceOf(draft)}`,
    liftsBelow(draft) && "below",
    hasLiftRotors(draft) && draft.choices[LIFT_ID],
    ...optionalParts.filter((id) => isFitted(draft, id)),
  ]
    .filter(Boolean)
    .join("-");
export type Kind =
  | "battery"
  | "fuel"
  | "motor"
  | "lift"
  | "esc"
  | "computer"
  | "companion"
  | "powerboard"
  | "receiver"
  | "gps"
  | "servo"
  | "camera"
  | "cargo"
  | "structure"
  | "systems"
  | "gear"
  | "boom";
export interface Part {
  id: string;
  name: string;
  kind: Kind;
  group: string;
  point: Point;
  kg: number | null;
  sizeMm: Point | null;
  /** What to draw while `sizeMm` is unknown. Never used in a check. */
  estimate?: SizeEstimate | null;
  propDiameterMm: number | null;
  propPitchMm?: number | null;
  /** Whether the motor lifts in a hover and tilts forward for cruise. */
  tilts?: true;
  /** Whether the propeller turns behind the engine. */
  pusher?: boolean;
  /** The petrol engine it is, once one is chosen. */
  engineId?: string;
  /** Height of an engine shaft over the middle of the box, in mm. */
  shaftMm?: number;
  outerBoom?: boolean;
  /** Which end of a tail boom a cruise motor sits on. */
  boomEnd?: "front" | "rear";
  /** Whether its distance out follows from the fore and aft spacing. */
  square?: boolean;
  /** Whether it stands on the floor inside the body or sits on top outside. */
  seat?: "floor" | "top";
  /** The part under the rack shelf it stands on. */
  shelfOver?: string;
  /** Axes that follow from the booms that carry the tail. */
  derived?: readonly Axis[];
  /** How many packs stacked in its height make up a battery. */
  modules?: number;
  /** Degrees a lift motor leans, positive towards the fuselage. */
  cantDeg?: number;
  /** Whether it hangs under its boom with the propeller facing down. */
  below?: true;
  /** Highest static bench thrust of a motor that lifts, once it is chosen. */
  benchKg?: number | null;
  /** Outside diameter of the tube that carries a lift motor. */
  boomMm?: number;
  /** The material of that tube. */
  boomMaterial?: string;
  /** How that tube meets the wing. */
  boomMount?: BoomMount;
  /** Width of the joint piece there, when the wing is in two parts. */
  jointMm?: number;
  /** The landing gear this part stands for, already sized. */
  gear?: GearPair;
  provisional: boolean;
  invalid: boolean;
}
export { coordinate };
export const axisKeys = ["x", "y", "z"] as const;
type Axis = (typeof axisKeys)[number];
/** The rear lift motor on the same boom as each front one. */
const BOOM_REAR: Record<string, string> = {
  lift4: "lift5",
  lift6: "lift7",
  lift0: "lift1",
  tilt0: "lift1",
  lift2: "lift3",
  tilt1: "lift3",
};
/**
 * The entry that holds one measure of a part. Both motors of a lift boom share
 * the rear one's distance out, so the boom always runs straight fore and aft.
 */
export const keyFor = (id: string, axis: string) =>
  `equipment.${(axis === "y" && BOOM_REAR[id]) || id}.${axis}`;
/** The axes of a part that are entered rather than worked out. */
export const enteredAxes = ({
  square,
  gear,
  derived,
  seat,
}: Pick<Part, "square" | "gear" | "derived" | "seat">) =>
  axisKeys.filter((axis) => {
    if (gear) return axis === "x";
    if (seat && axis === "z") return false;
    return !(square && axis === "y") && !derived?.includes(axis);
  });
export const placement = (
  id: string,
  point: Point,
  axes: readonly Axis[] = axisKeys
) =>
  Object.fromEntries(
    axes.map((axis) => [
      keyFor(id, axis),
      toText(point[axisKeys.indexOf(axis)] * 1000, 2),
    ])
  );

export function balance(parts: Part[]): Point | null {
  if (
    !parts.length ||
    parts.some((p) => p.provisional || p.invalid || p.kg === null)
  )
    return null;
  const total = parts.reduce((s, p) => s + p.kg!, 0);
  if (!(total > 0)) return null;
  return axisKeys.map(
    (_, i) => parts.reduce((s, p) => s + p.point[i] * p.kg!, 0) / total
  ) as Point;
}

/** The size to draw in mm, whether or not a person has settled it. */
export const drawnSize = (part: Part) =>
  part.sizeMm ?? part.estimate?.sizeMm ?? null;

/**
 * Height of a motor above its boom in mm, negative when it hangs below. A
 * tilting one sits on the tube's end.
 */
export const aboveBoom = (part: Part, boomMm: number) =>
  part.tilts || part.kind === "boom"
    ? 0
    : ((part.below ? -1 : 1) * ((drawnSize(part)?.[2] ?? 0) + boomMm)) / 2;

type Solid = Pick<Part, "point" | "sizeMm">;

export function overlaps(a: Solid, b: Solid) {
  if (!a.sizeMm || !b.sizeMm) return false;
  return a.point.every(
    (x, i) =>
      Math.abs(x - b.point[i]) * 2000 + 1e-7 < a.sizeMm![i] + b.sizeMm![i]
  );
}

/** Furthest aft point of a surface. */
const behind = ({ stations }: Surface) =>
  Math.max(...stations.map(({ x, chord }) => x + chord));

/** Space from a lift rotor tip to the wing, as a share of its radius. */
export const ROTOR_GAP = 0.1;

/** Half an inch between blades and airframe, as 14 CFR 23.925(d) asked for. */
export const BLADE_GAP_M = 0.0127;

/** Motor and propeller over the whole electric drive. */
const DRIVE_SHARE = (690 + 152) / 1201;

const SPREAD_STEP = 0.005;
const SPREAD_TRIES = 200;

/**
 * Moves each suggested centreline position clear of the parts before it, along
 * a body or across a wing without one. Positions a person set never move.
 */
function spread(
  parts: Part[],
  axis: 0 | 1,
  isFree: (id: string) => boolean,
  /** What else is in the way of a part. */
  obstacles: (part: Solid) => Solid[]
) {
  const drawn = (part: Part) => ({ ...part, sizeMm: drawnSize(part) });
  const settled = parts.filter((part) => !part.provisional).map(drawn);
  for (const part of parts) {
    if (!part.provisional || part.kind === "systems") continue;
    if (part.kind === "structure") continue;
    const trial = drawn(part);
    if (part.point[1] === 0 && isFree(part.id))
      for (let i = 0; i < SPREAD_TRIES; i++) {
        trial.point = [...part.point];
        trial.point[axis] += (i % 2 ? 1 : -1) * Math.ceil(i / 2) * SPREAD_STEP;
        if (
          !obstacles(trial).some((fixed) => overlaps(trial, fixed)) &&
          !settled.some((other) => overlaps(trial, other))
        ) {
          part.point = trial.point;
          break;
        }
      }
    settled.push({ ...trial, point: part.point });
  }
}

/**
 * Balances everything but the payload and fuel at `balanceX`, with the fuel just
 * ahead of the payload. The battery slides ahead of them. The flight controller
 * goes behind the payload or ahead of it, whichever balances closer.
 */
function slideToBalance(
  parts: Part[],
  balanceX: number,
  payloadHalfM: number,
  /** The furthest forward the battery may go, the usual place first. */
  [usualX, foremostX]: [number, number],
  /** The furthest aft the flight controller may go. */
  rearmostX: number,
  /** How far aft of `balanceX` the usual place may leave the drone. */
  slackM: number,
  /** Whether a part is where the app suggests, and so may move. */
  isFree: (id: string) => boolean
) {
  const partOf = (id: string) => parts.find((part) => part.id === id);
  const halfOf = (part?: Part) => ((part && drawnSize(part)?.[0]) ?? 0) / 2000;
  const [battery, computer] = [partOf("battery")!, partOf("computer")!];
  const fuel = partOf("fuel");
  const beside = payloadHalfM + PAYLOAD_GAP_M;
  if (fuel && isFree("fuel")) fuel.point[0] = balanceX - beside - halfOf(fuel);
  const room = (part?: Part) => (part ? 2 * halfOf(part) + PAYLOAD_GAP_M : 0);
  const momentOf = (part: Part, x = part.point[0]) =>
    (part.kg ?? 0) * (x - balanceX);
  const fixed = parts
    .filter(
      (part) =>
        part !== battery &&
        part !== computer &&
        !["Payload", "Fuel"].includes(part.group)
    )
    .reduce((sum, part) => sum + momentOf(part), 0);
  const slide = (part: Part, moment: number, low: number, high: number) =>
    Math.max(low, Math.min(high, balanceX - moment / (part.kg || Infinity)));

  const totalKg = parts.reduce((sum, part) => sum + (part.kg ?? 0), 0);
  const trial = (side: number, lowX: number) => {
    const ahead = balanceX - beside - room(fuel);
    let computerX = computer.point[0];
    if (side > 0) computerX = balanceX + beside + halfOf(computer);
    if (side < 0) computerX = ahead - halfOf(computer);
    const aftmost = ahead - (side < 0 ? room(computer) : 0) - halfOf(battery);
    const batteryX = isFree("battery")
      ? slide(battery, fixed + momentOf(computer, computerX), lowX, aftmost)
      : battery.point[0];
    const rest = fixed + momentOf(battery, batteryX);
    if (side > 0) computerX = slide(computer, rest, computerX, rearmostX);
    const moment = rest + momentOf(computer, computerX);
    return { computerX, batteryX, moment, fits: lowX <= aftmost };
  };
  const closest = (lowX: number) =>
    (isFree("computer") ? [1, -1] : [0])
      .map((side) => trial(side, lowX))
      .reduce((a, b) => {
        if (a.fits !== b.fits) return a.fits ? a : b;
        return Math.abs(b.moment) < Math.abs(a.moment) ? b : a;
      });
  const usual = closest(usualX);
  const best = usual.moment > slackM * totalKg ? closest(foremostX) : usual;
  computer.point[0] = best.computerX;
  battery.point[0] = best.batteryX;
  // With no room left in the nose, the receiver comes forward as well.
  const receiver = partOf("receiver")!;
  if (best.moment <= slackM * totalKg || !isFree("receiver")) return;
  const ahead = balanceX - beside - room(fuel);
  const behindBattery =
    best.batteryX + halfOf(battery) + 0.001 + halfOf(receiver);
  const fitsAhead = behindBattery + halfOf(receiver) <= ahead;
  const foremost = fitsAhead
    ? behindBattery
    : Math.max(best.computerX + halfOf(computer), balanceX + payloadHalfM) +
      PAYLOAD_GAP_M +
      halfOf(receiver);
  receiver.point[0] = Math.min(
    receiver.point[0],
    slide(
      receiver,
      best.moment - momentOf(receiver),
      foremost,
      fitsAhead ? ahead - halfOf(receiver) : Infinity
    )
  );
}

const halfWide = ([length, width, height]: Point): Point => [
  length,
  width / 2,
  height,
];

/** Lowest point of the body above a box of `length` centred at `x`. */
function underside(body: Body, x: number, length: number) {
  const SAMPLES = 8;
  return Math.min(
    ...Array.from({ length: SAMPLES + 1 }, (_, i) => {
      const at = x - body.noseX + (i / SAMPLES - 0.5) * length;
      const { centre, height } = bodyCutAt(body, at);
      return centre - height / 2;
    })
  );
}

/** Radius of the propeller to draw in metres. */
const drawnRadius = ({ propDiameterMm, estimate }: Part) =>
  (propDiameterMm ?? estimate?.propDiameterMm ?? 0) / 2000;

/** Whether a lift rotor `at` metres out stays clear of every cruise propeller. */
const isClear = (drives: Part[], at: number, reach: number) =>
  drives.every(
    (part) =>
      Math.abs(at - Math.abs(part.point[1])) >= reach + drawnRadius(part) - 1e-9
  );

const OUT_STEPS = 200;

/**
 * Search the half-wing for the shortest balanced boom. Ties favour the
 * inboard attachment. Infeasible layouts remain visible for clearance review.
 */
function boomStation(
  [inner, outer]: [number, number],
  rules: ((at: number) => boolean)[],
  lengthAt: (at: number) => number
) {
  const places = Array.from(
    { length: OUT_STEPS + 1 },
    (_, i) => inner + (i / OUT_STEPS) * (outer - inner)
  );
  const candidates = rules.reduce((left, rule) => {
    const kept = left.filter(rule);
    return kept.length ? kept : left;
  }, places);
  let best = candidates[0];
  let shortest = lengthAt(best);
  for (const y of candidates.slice(1)) {
    const length = lengthAt(y);
    if (length < shortest - 1e-9) {
      shortest = length;
      best = y;
    }
  }
  return best;
}

/**
 * Room for petrol to expand on a hot day. Raymer asks for 3 to 5% more than the
 * fuel, 6th ed., p. 326.
 */
const FUEL_EXPANSION = 1.05;

/** A tank that holds the fuel, twice as long as it is wide. */
function tankSize(kg: number | null, known: boolean): SizeEstimate | null {
  if (!kg) return null;
  const litres = (FUEL_EXPANSION * kg) / FUEL_KG_PER_LITRE;
  const side = Math.cbrt((litres / 2) * 1e6);
  return {
    name: `${toText(litres, 2)} L, the fuel with 5% room to expand`,
    sizeMm: [2 * side, side, side],
    source: "",
    propDiameterMm: null,
    confirmable: known,
    note: "Enter the outside of the tank you choose",
  };
}

function startingEnvelope(preview: Draft): SizeEstimate | null {
  const sides = Object.values(ENVELOPE).map(({ id, schema }) => {
    const reading = readText(preview.choices[id] ?? "", schema);
    return reading.status === "ok" ? reading.value : null;
  });
  return sides.includes(null)
    ? null
    : {
        name: "Starting payload size",
        sizeMm: sides as Point,
        source: "",
        propDiameterMm: null,
        confirmable: false,
      };
}

/** The cruise motor or engine to draw, chosen or judged from its mass. */
export function drawnDrive(draft: Draft, driveKg: number | null) {
  const engine = isPetrol(draft) ? selectedEngine(draft) : null;
  if (engine)
    return { propDiameterMm: engine.propDiameterMm, sizeMm: engine.boxMm };
  if (isPetrol(draft)) return null;
  const kit = selectedHardware(draft);
  if (kit)
    return { propDiameterMm: kit.propDiameterMm, sizeMm: kit.motor.sizeMm };
  const share = DRIVE_SHARE / motorCount(draft);
  return estimateSize("motor", driveKg === null ? null : driveKg * share);
}

/** Without a rear tail, use the midpoint of the actual trim interval. */
function trimTarget(draft: Draft, geometry: Geometry, parts: Part[]) {
  const { forwardMm, aftMm, crossed, invalid } = cgRange(draft, geometry, parts);
  return crossed || invalid || forwardMm === null || aftMm === null
    ? null
    : (forwardMm + aftMm) / 2000;
}

function centreBattery(parts: Part[], target: number, nose: number, bay: number) {
  const battery = parts.find((part) => part.id === "battery");
  if (!battery?.kg) return;
  const moment = parts.reduce((sum, part) =>
    part === battery ? sum : sum + (part.kg ?? 0) * (part.point[0] - target), 0);
  const half = (drawnSize(battery)?.[0] ?? 0) / 2000;
  if (2 * half > bay) return;
  const x = Math.max(nose + half, Math.min(nose + bay - half, target - moment / battery.kg));
  battery.point[0] = x;
}

// Keane et al., Small Unmanned Fixed-wing Aircraft Design, Table 15.1.
// Reference grams are ratios within each budget, never additional aircraft mass.
// Component centres are editable layout suggestions, not installation clearances.
export function equipment(
  draft: Draft,
  geometry: Geometry,
  result: Evaluation | null,
  landing = false,
  /** The draft with its starting values filled in, for drawing only. */
  preview = draft,
  /** Mass of the sized power parts, for drawing only, until it is worked out. */
  roughKg: Partial<Record<string, number>> = {}
) {
  const { wing, body } = geometry;
  const parts: Part[] = [];
  if (!wing) return parts;
  const flyingWing = readChoice(draft, LAYOUT) === "flying-wing";
  const root = wing.stations[0].chord;
  const half = wing.stations[wing.stations.length - 1].y;
  const foreplane = geometry.surfaces.find(({ id }) => id === FOREPLANE.id);
  const frontWing = geometry.surfaces.find(isWing);
  const nose = body?.noseX ?? 0;
  const bay = body ? body.length : root;
  const plan = payloadPlan(draft);
  const motors = motorCount(draft);
  const kit = selectedHardware(draft);
  const petrol = isPetrol(draft) && !tiltsFront(draft);
  const engine = selectedEngine(draft);
  const lift = selectedLift(draft);
  const liftShown =
    lift ??
    selectedLift(preview) ??
    drawnLift(
      kit,
      result?.loadedKg ?? roughKg.Loaded ?? null,
      tiltsFront(draft),
      rotorCount(draft)
    );
  const products: Partial<Record<Kind, { kg: number; sizeMm: Point } | null>> =
    {
      ...(kit && { motor: kit.motor, esc: kit.esc, battery: kit.battery }),
      lift,
    };
  const liftBattery = selectedLiftBattery(draft);
  if (liftBattery) products.battery = liftBattery;
  const drives: Partial<
    Record<Kind, { propDiameterMm: number; propPitchMm: number } | null>
  > = { motor: petrol ? engine : kit, lift };
  const budgets = new Map(result?.items.map((item) => [item.label, item.kg]));
  const payload = landing ? plan.landingKg : plan.phases[0]?.massKg;
  if (result && payload != null) budgets.set("Payload", payload);
  if (landing && result?.energy.fuel)
    budgets.set("Fuel", result.energy.fuel.reserveKg);
  const boom = readBoom(preview);
  const boomMm = boom.status === "ok" ? boom.tube.outerMm : undefined;
  const boomMaterial = boom.status === "ok" ? boom.tube.material.id : undefined;
  const engineShown: SizeEstimate | null = engine && {
    name: `${engine.name} drawing`,
    sizeMm: engine.boxMm,
    source: engine.source,
    propDiameterMm: engine.propDiameterMm,
    confirmable: true,
  };
  const estimate = (
    kind: Kind,
    group: string,
    kg: number | null
  ): SizeEstimate | null => {
    if (group === "Payload") return startingEnvelope(preview);
    if (kind === "lift")
      return { ...liftShown, source: "", confirmable: false };
    if (kind === "fuel") {
      const loadedKg = result?.energy.fuel?.loadedKg;
      return tankSize(loadedKg ?? kg, loadedKg !== undefined);
    }
    if (kind === "motor" && petrol) return engineShown;
    return estimateSize(kind, kg);
  };
  const add = (
    id: string,
    name: string,
    kind: Kind,
    group: string,
    suggested: Point,
    share = 1,
    extra: Partial<Part> = {}
  ) => {
    let provisional = false;
    let invalid = false;
    const point = axisKeys.map((axis, i) => {
      if (!enteredAxes(extra).includes(axis)) return suggested[i];
      const key = keyFor(id, axis);
      const text = draft.choices[key];
      if (text === undefined || draft.provisional.includes(key))
        provisional = true;
      const reading = readText(text ?? "", coordinate);
      if (reading.status === "ok") return reading.value / 1000;
      if (text !== undefined) invalid = true;
      return suggested[i];
    }) as Point;
    const mass = budgets.get(group);
    const drive = drives[kind];
    const hardware = products[kind];
    const sizeMm =
      group === "Payload"
        ? envelopeMm(draft)
        : (hardware?.sizeMm ?? equipmentSize(draft, id));
    const kg = mass === undefined ? null : (hardware?.kg ?? mass * share);
    parts.push({
      id,
      name,
      kind,
      group,
      point,
      kg,
      sizeMm,
      ...(kind === "battery" && {
        modules: (liftBattery ?? kit?.battery)?.modules,
      }),
      ...(kind === "lift" && { cantDeg: liftCantDeg(preview) ?? undefined }),
      estimate: sizeMm
        ? null
        : estimate(
            kind,
            group,
            kg ?? (group in roughKg ? roughKg[group]! * share : null)
          ),
      propDiameterMm: drive?.propDiameterMm ?? null,
      propPitchMm:
        drive?.propPitchMm ?? (kind === "lift" ? liftShown.propPitchMm : null),
      provisional,
      invalid,
      ...extra,
    });
  };
  const centre = (fraction: number): Point => [
    nose + fraction * bay,
    0,
    body ? 0 : camberAt(wing.airfoil, fraction) * root,
  ];
  const tailed = geometry.surfaces.some(
    ({ id }) => id === TAILPLANE.id || id === VTAIL.id
  );
  /** Where a conventional drone should balance. Null for other layouts. */
  const balanceX =
    body && tailed && geometry.mac
      ? tailedBalanceX(
          geometry.mac.x + geometry.mac.chord / 4,
          geometry.mac.chord
        )
      : null;
  // Dropping the payload moves the balance little when it sits there.
  let payloadX = nose + PAYLOAD_SHARE * bay;
  if (balanceX !== null) payloadX = balanceX;
  else if (frontWing)
    payloadX = tandemPayloadX(
      -frontWing.stations[0].x,
      frontWing.stations[0].chord
    );
  const payloadAt = (payloadX - nose) / bay;
  const outside = ["belly", "wing"].includes(readChoice(draft, MOUNT) ?? "");
  const inside = plan.carriesLoad && !outside;
  const floor: Partial<Part> = body ? { seat: "floor" } : {};
  const payloadHalfM = inside
    ? ((envelopeMm(draft) ?? startingEnvelope(preview)?.sizeMm)?.[0] ?? 0) / 2000
    : 0;
  add(
    "battery",
    petrol ? "Lift and electronics battery" : "Main battery",
    "battery",
    "Battery",
    centre(frontWing ? 0.22 : 0.49),
    1,
    floor
  );
  if (petrol) add("fuel", "Fuel tank", "fuel", "Fuel", centre(0.36), 1, floor);
  const wingAt = (y: number, fraction: number): Point => {
    const { x, chord, z } = stationAt(wing.stations, Math.abs(y));
    return [x + fraction * chord, y, z];
  };
  /** Midway between the upper and lower surface, where a part has most room. */
  const inWingAt = (y: number, fraction: number): Point => {
    const [x, , z] = wingAt(y, fraction);
    const chord = wingAt(y, 1)[0] - wingAt(y, 0)[0];
    return [x, y, z + camberAt(wing.airfoil, fraction) * chord];
  };
  /** Just ahead of the hinge line of the aileron it drives. */
  const servoAt = (y: number): Point => {
    const [length, width] = AVIONICS_PARTS.servo.sizeMm.map((mm) => mm / 1000);
    const hinge = 1 - numOr(preview, AILERON_CHORD_PCT, 25) / 100;
    const hingeX = Math.min(
      ...[-1, 1].map((end) => {
        const out = Math.min(half, Math.abs(y) + (end * width) / 2);
        return wingAt(out, hinge)[0];
      })
    );
    const [edge] = wingAt(y, 0);
    const middle = hingeX - length / 2 - SERVO_GAP_MM / 1000;
    return inWingAt(y, (middle - edge) / (wingAt(y, 1)[0] - edge));
  };
  if (plan.carriesLoad) {
    const camera = draft.choices.payloadShape === "camera";
    const name = camera ? "Camera payload" : "Payload";
    const kind = camera ? "camera" : "cargo";
    const mount = readChoice(draft, MOUNT);
    const rough = startingEnvelope(preview);
    const [length, width, height] = (
      envelopeMm(draft) ??
      rough?.sizeMm ?? [0, 0, 0]
    ).map((mm) => mm / 1000);
    /** Lowest point of the wing section below its chord line, over the chord. */
    const below = Math.min(
      ...sectionLoop(wing.airfoil, geometry.thickness ?? 0, SMOOTH_SECTION).map(
        ([, z]) => z
      )
    );
    // Each mount has its own ID, so a position never carries over to another.
    if (mount === "wing")
      for (const side of [-1, 1]) {
        const y = Math.min(
          half,
          Math.max(half * 0.25, ((body?.width ?? 0) + width) / 2)
        );
        const [edge] = wingAt(y, 0);
        const chord = wingAt(y, 1)[0] - edge;
        const size = envelopeMm(draft);
        add(
          side < 0 ? "payloadLeft" : "payloadRight",
          `${name}, ${side < 0 ? "left" : "right"}`,
          kind,
          "Payload",
          [
            edge + Math.max(length / 2, chord / 4),
            side * y,
            wingAt(Math.max(0, y - width / 4), 0)[2] +
              below * chord -
              height / 2,
          ],
          1 / 2,
          {
            sizeMm: size && halfWide(size),
            estimate:
              size || !rough
                ? null
                : { ...rough, sizeMm: halfWide(rough.sizeMm) },
          }
        );
      }
    else {
      const [x] = centre(payloadAt);
      const under = body ? underside(body, x, length) : below * root;
      add(
        mount === "belly" ? "payloadBelly" : "payload",
        name,
        kind,
        "Payload",
        mount === "belly" ? [x, 0, under - height / 2] : centre(payloadAt),
        1,
        mount === "belly" ? {} : floor
      );
    }
  }
  const companion = isFitted(draft, "companion");
  const companionKg = companion ? AVIONICS_PARTS.companion.kg : 0;
  const gpsKg = AVIONICS_PARTS.gps.kg;
  const avionicsKg = 0.414 + 0.035 + companionKg;
  // A larger electronics allowance does not make the GPS module heavier.
  const gpsShare =
    gpsKg /
    Math.max(avionicsKg, budgets.get("Avionics") ?? roughKg.Avionics ?? 0);
  const perKg = (1 - gpsShare) / (avionicsKg - gpsKg);
  add(
    "computer",
    "Flight controller",
    "computer",
    "Avionics",
    // A foreplane or front wing moves the neutral point forward, so balance needs weight in the nose.
    centre(foreplane || frontWing ? 0.13 : 0.68),
    // The table weighs its autopilot together with a GPS.
    (0.414 - gpsKg) * perKg,
    floor
  );
  const { mac } = geometry;
  const quarterX = mac ? mac.x + mac.chord / 4 : root / 4;
  add(
    "gps",
    "GPS + compass",
    "gps",
    "Avionics",
    [quarterX, 0, 0],
    gpsShare,
    { seat: "top" }
  );
  if (companion)
    add(
      "companion",
      OPTIONAL_PARTS.companion,
      "companion",
      "Avionics",
      centre(0.585),
      companionKg * perKg,
      floor
    );
  add(
    "receiver",
    "Radio receiver",
    "receiver",
    "Avionics",
    centre(0.81),
    0.035 * perKg,
    floor
  );
  const tilts = tiltsFront(draft);
  const square = squaresLift(draft);
  const driveShare = DRIVE_SHARE / motors;
  const driveKg = budgets.get("Propulsion") ?? roughKg.Propulsion ?? null;
  const driveShown = drawnDrive(draft, driveKg);
  const sweptM = (driveShown?.propDiameterMm ?? 0) / 2000;
  if (petrol) {
    const pusher = pushes(draft);
    const size = equipmentSize(draft, "engine") ?? engineShown?.sizeMm;
    const reach = (size?.[0] ?? 0) / 2000;
    const shaftMm = engine && size ? shaftAboveCentre(engine.id, size[2]) : 0;
    add(
      "engine",
      "Engine + propeller",
      "motor",
      "Propulsion",
      [pusher ? nose + bay + reach : nose - reach, 0, -shaftMm / 1000],
      1,
      { pusher, shaftMm, engineId: engine?.id }
    );
  }
  const { booms: tailBooms } = geometry;
  const tailSurfaces = geometry.surfaces.filter(
    ({ id }) => id !== WINGLET_ID
  );
  const drivePlace = drivePlaceOf(draft);
  const boomEnd = tailBooms && drivePlace !== "wing" ? drivePlace : null;
  const driveLength = (driveShown?.sizeMm[0] ?? 0) / 1000;
  const besideBoom = Math.max(0.05, (tailBooms?.jointMm ?? 0) / 2000 + 0.02);
  for (let i = 0; i < motors && !tilts && !petrol; i++) {
    const centreline = motors === 1 || (motors === 3 && i === 2);
    const clear = body ? body.width / 2 + sweptM * (1 + ROTOR_GAP) : 0;
    // The lift motors take the inner wing. On a swept flying wing the outer
    // stations also move the drives aft toward the mean chord.
    const near = i < 2 && (motors >= 4 || (!flyingWing && !hasLiftRotors(draft)));
    const out = Math.min(half, Math.max(half * (near ? 0.32 : 0.68), clear));
    const from = boomEnd ? tailBooms!.y : out;
    const y = centreline ? 0 : (i % 2 ? 1 : -1) * from;
    const suffix = motors === 1 ? "" : " " + (i + 1);
    const mount: Point = centreline ? [nose, 0, 0] : wingAt(y, 0);
    const pusher = boomEnd === "rear" || (centreline && pushes(draft));
    if (pusher && centreline)
      mount[0] += bay + (driveShown?.sizeMm[0] ?? 0) / 2000;
    else if (kit) mount[0] -= kit.motor.sizeMm[0] / 2000;
    if (!centreline && driveShown) {
      // The blades turn ahead of the wing over the whole width they sweep.
      const edges = [from - sweptM, from + sweptM].map(
        (at) => wingAt(Math.min(half, Math.max(0, at)), 0)[0]
      );
      const front = Math.min(...edges) - BLADE_GAP_M;
      mount[0] = Math.min(mount[0], front + driveShown.sizeMm[0] / 2000);
    }
    if (boomEnd) mount[2] = tailBooms!.z;
    if (boomEnd === "rear") {
      // The blades turn behind the boom and every tail edge.
      const aft = Math.max(
        ...tailSurfaces.flatMap(({ stations }) =>
          stations.map(({ x, chord }) => x + chord)
        )
      );
      mount[0] = Math.max(
        tailBooms!.toX + driveLength / 2,
        aft + BLADE_GAP_M - driveLength / 2
      );
    }
    add(
      "motor" + i,
      "Motor + propeller" + suffix,
      "motor",
      "Propulsion",
      mount,
      driveShare,
      {
        ...(pusher && { pusher }),
        ...(boomEnd && { boomEnd, derived: ["y", "z"] as const }),
      }
    );
    add(
      "esc" + i,
      "ESC" + suffix,
      "esc",
      "Propulsion",
      centreline
        ? centre(0.35)
        : inWingAt(y + (boomEnd ? Math.sign(y) * besideBoom : 0), 0.4),
      359 / 1201 / motors,
      centreline ? floor : {}
    );
  }
  for (const side of [-1, 1]) {
    add(
      side < 0 ? "left" : "right",
      side < 0 ? "Left servo" : "Right servo",
      "servo",
      "Subsystems",
      servoAt((side * half * SERVO_PCT) / 100),
      58 / (116 + 300 + 42)
    );
  }
  const powerboard = isFitted(draft, "powerboard");
  const powerboardG = powerboard ? 1000 * AVIONICS_PARTS.powerboard.kg : 0;
  if (powerboard)
    add(
      "powerboard",
      OPTIONAL_PARTS.powerboard,
      "powerboard",
      "Subsystems",
      centre(0.42),
      powerboardG / (116 + 300 + 42),
      floor
    );
  add(
    "systems",
    "Wiring + other systems",
    "systems",
    "Subsystems",
    centre(0.94),
    (300 + 42 - powerboardG) / (116 + 300 + 42)
  );
  const quarters = [wing, ...(frontWing ? [frontWing] : [])].map(
    ({ stations }) => ({
      x: stations[0].x + stations[0].chord / 4,
      area: sideArea(stations),
    })
  );
  add("structure", "Airframe mass centre", "structure", "Structure", [
    flyingWing && geometry.mac
      ? geometry.mac.x + geometry.mac.chord / 4
      : quarters.reduce((sum, { x, area }) => sum + x * area, 0) /
        quarters.reduce((sum, { area }) => sum + area, 0),
    0,
    0,
  ]);
  const free = (id: string) => draft.choices[keyFor(id, "x")] === undefined;
  const target = result && (foreplane || flyingWing) && free("battery")
    ? trimTarget(draft, geometry, parts)
    : null;
  if (target !== null) {
    // Keep the removable load at the balance point, so delivery barely moves it.
    for (const part of parts) {
      if (!free(part.id)) continue;
      if ((part.group === "Payload" && part.point[1] === 0) ||
          (foreplane && part.id === "systems") ||
          (flyingWing && part.id === "computer"))
        part.point[0] = target;
    }
    centreBattery(parts, target, nose, bay);
    if (flyingWing) {
      for (const part of parts) {
        if ((part.id === "computer" || part.id === "battery") &&
            draft.choices[keyFor(part.id, "z")] === undefined)
          part.point[2] = camberAt(wing.airfoil, part.point[0] / root) * root;
      }
    }
  }
  if (balanceX !== null)
    slideToBalance(
      parts,
      balanceX,
      payloadHalfM,
      [BATTERY_FORE, BATTERY_FOREMOST].map((share) =>
        foremostStanding(
          body!,
          parts.find(({ id }) => id === "battery")!,
          nose + share * bay
        )
      ) as [number, number],
      nose + COMPUTER_AFT * bay,
      AFT_SLACK * geometry.mac!.chord,
      free
    );
  const spar = readSpar(preview);
  const obstacles = (part: Solid) =>
    spar.status === "ok"
      ? tubesBeside(geometry, spar.tube.outerMm, part).map(({ box }) => box)
      : [];
  if (body) standClear(body, parts, free, obstacles);
  spread(
    parts.filter(({ seat }) => !seat),
    body ? 0 : 1,
    (id) => draft.choices[keyFor(id, body ? "x" : "y")] === undefined,
    obstacles
  );
  settle(body, parts);
  const gps = parts.find(({ id }) => id === "gps")!;
  if (free("gps"))
    gps.point = clearTop(geometry, gps, parts, quarterX) ?? gps.point;
  settleOnTop(geometry, parts);
  const mounted = readChoice(preview, BOOM_MOUNT) as BoomMount | null;
  const sparMm = spar.status === "ok" ? spar.tube.outerMm : 0;
  if (hasLiftRotors(draft)) {
    const launchPayloadKg = plan.phases[0]?.massKg;
    const structurePart = parts.find(({ kind }) => kind === "structure");
    // Anchor the booms on the longitudinal CG of the rest of the aircraft at
    // launch so launch and landing share one fixed boom position and front and
    // rear lift motors share hover load evenly.
    let cgX = structurePart?.point[0] ?? root / 4;
    let momentX = 0;
    let totalMass = 0;
    const payloadParts = parts.filter(({ group }) => group === "Payload");
    for (const part of parts) {
      const kg =
        part.group === "Payload" &&
        result &&
        launchPayloadKg != null &&
        payloadParts.length > 0
          ? launchPayloadKg / payloadParts.length
          : part.kg;
      if (kg !== null && kg > 0) {
        momentX += part.point[0] * kg;
        totalMass += kg;
      }
    }
    if (totalMass > 0) cgX = momentX / totalMass;

    const radius = Math.max(
      liftShown.propDiameterMm / 2000,
      tilts ? sweptM : 0
    );
    const reach = radius * (1 + ROTOR_GAP);
    const inner = Math.min(half, (body?.width ?? 0) / 2 + reach);
    const edgesAt = (y: number, fraction: number, on = wing) => {
      const tip = on.stations[on.stations.length - 1].y;
      const beside = Math.min(tip, Math.abs(y));
      return [beside - radius, beside + radius].map((at) => {
        const { x, chord } = stationAt(
          on.stations,
          Math.min(tip, Math.max(0, at))
        );
        return x + fraction * chord;
      });
    };
    const foremostWing = frontWing ?? wing;
    const tail = geometry.surfaces.find(({ id }) => id === TAILPLANE.id);
    const tailOutline = tail && halfSurfacePolygon(tail);
    const foreTip = foreplane
      ? foreplane.stations[foreplane.stations.length - 1].y
      : 0;
    const foreRear = foreplane ? behind(foreplane) : -Infinity;
    const wingMotors = parts.filter(
      (part) => part.kind === "motor" && !part.boomEnd
    );
    const aftAt = (y: number, inFront: boolean) => {
      if (!inFront) return Math.max(...edgesAt(y, 1)) + reach;
      // Without a clear place along the wing, the front pair goes further ahead.
      const foremost =
        Math.min(
          ...wingMotors
            .filter(
              (part) =>
                part.point[0] >
                  Math.min(...edgesAt(part.point[1], 0, foremostWing)) -
                    2 * reach &&
                Math.abs(part.point[1] - y) < reach + drawnRadius(part) - 1e-9
            )
            .map((part) => part.point[0] - (drawnSize(part)?.[0] ?? 0) / 2000)
        ) - reach;
      return Math.min(
        foremost,
        Math.min(...edgesAt(y, 0, foremostWing)) - reach,
        // Balances the hover, as the centre of gravity is ahead of the wing.
        foreplane ? foreRear + reach : Infinity
      );
    };
    // Gundlach pp. 136–137: allow the propeller radius plus clearance.
    // The extra 10% of radius is a layout allowance, not a certified limit.
    const { booms } = geometry;
    const tailFront = Math.min(
      ...tailSurfaces.flatMap(({ stations }) => stations.map(({ x }) => x))
    );
    const boomSpanAt = (y: number): [number, number] => {
      const frontMax = aftAt(y, true);
      const rearMin = aftAt(y, false);
      const minHalf = Math.max(
        (rearMin - frontMax) / 2,
        cgX - frontMax,
        rearMin - cgX
      );
      if (square) {
        const arm = Math.max(minHalf, y);
        return [cgX - arm, cgX + arm];
      }
      let frontX = cgX - minHalf;
      let rearX = cgX + minHalf;
      // Never push the front rotor into a foreplane; keep clearance over symmetry.
      if (foreplane && y - reach < foreTip && frontX < foreRear + reach) {
        frontX = Math.min(frontMax, foreRear + reach);
        rearX = Math.max(rearMin, 2 * cgX - frontX);
      }
      // The rear rotor stops short of a tail that stands on the booms.
      if (booms)
        rearX = Math.max(rearMin, Math.min(rearX, tailFront - reach));
      return [frontX, rearX];
    };
    const entered = (
      id: string,
      axis: Axis,
      suggested: number
    ) => {
      const entry = readText(draft.choices[keyFor(id, axis)] ?? "", coordinate);
      return entry.status === "ok" ? entry.value / 1000 : suggested;
    };
    const frontId = (i: number) => (tilts ? "tilt" + i / 2 : "lift" + i);
    const pulling = parts.filter((part) => part.boomEnd === "front");
    // Motors ahead of the lift rotors move the balance point that places both.
    for (let round = 0; pulling.length && round < 20; round += 1) {
      const [frontX] = boomSpanAt(booms!.y);
      for (const [i, motor] of pulling.entries()) {
        const clearX = entered(frontId(2 * i), "x", frontX) - reach;
        const x = entered(motor.id, "x", clearX);
        if (totalMass > 0 && motor.kg)
          cgX += (motor.kg * (x - motor.point[0])) / totalMass;
        motor.point = [x, motor.point[1], motor.point[2]];
      }
    }
    const drives = wingMotors.filter(
      ({ point: [x, y] }) =>
        x > boomSpanAt(Math.max(inner, Math.abs(y)))[0] - reach
    );
    const jointMm =
      mounted && readChoice(preview, WING_PARTS) === "two"
        ? jointWidthMm(mounted, boomMm ?? 0, sparMm)
        : undefined;
    // Plan for the outer end of the suggested 55–70% range. Once the
    // booms are placed, aileronSpan chooses the side with more roll moment.
    const limit =
      (half * numOr(preview, AILERON_INNER_PCT, 70)) / 100 -
      Math.max(boomMm ?? 0, jointMm ?? 0) / 2000 -
      boomGapM(preview);
    const station = (minimum: number) => boomStation(
      [minimum, half],
      [
        (y) => {
          if (!square) return true;
          const [frontX, rearX] = boomSpanAt(y);
          return 2 * y >= rearX - frontX - 1e-9;
        },
        (y) => isClear(drives, y, reach),
        // Check the disc against the actual outline near tapered tail tips.
        (y) =>
          !tailOutline ||
          circleToPolygonMm(boomSpanAt(y)[1], y, reach, tailOutline) >= 0,
        // The front pair stays behind the foreplane, or outside its tips.
        (y) =>
          !foreplane ||
          y - reach >= foreTip ||
          boomSpanAt(y)[0] - reach >= foreRear,
        // Keep both the socket and its outer rib inboard of the hinge.
        (y) => y <= limit,
        // Prefer a separate hinge rib. Where the two supports must share a
        // rib, maximise remaining space before minimising boom length.
        (y) => y <= limit - RIB_SEPARATION_M,
        // Prefer to keep the swept disc inside the wing span.
        (y) => y + radius <= half,
      ],
      (y) => {
        if (y > limit - RIB_SEPARATION_M) return y;
        const [front, rear] = boomSpanAt(y);
        return rear - front;
      }
    );
    const out = booms?.y ?? station(inner);
    const [suggestedFront, suggestedRear] = boomSpanAt(out);
    const rearward = [1, 3].map((i) => entered("lift" + i, "x", suggestedRear));
    const forward = [0, 2].map((i) => entered(frontId(i), "x", suggestedFront));
    const squareY =
      Math.abs(rearward[0] + rearward[1] - forward[0] - forward[1]) / 4;
    /** Height of a boom at `x`, on the straight line past each wing it meets. */
    const boomHeight = (y: number, x: number, under: boolean) => {
      const passing = (on: Surface, slope: number) => {
        const tip = on.stations[on.stations.length - 1].y;
        const at = stationAt(on.stations, Math.min(tip, y));
        const drop =
          under && geometry.thickness
            ? boomDrop(on, geometry.thickness, y, boomMm ?? 0, slope)
            : 0;
        return { x: at.x + at.chord / 2, z: at.z - drop };
      };
      if (!frontWing) return passing(wing, 0).z;
      // The room below each wing depends on the slope, so the two settle together.
      let slope = 0;
      for (let round = 0; round < BOOM_ROUNDS; round++) {
        const [rear, front] = [wing, frontWing].map((on) => passing(on, slope));
        slope = (rear.z - front.z) / (rear.x - front.x);
      }
      const rear = passing(wing, slope);
      return rear.z + (x - rear.x) * slope;
    };
    const carried = {
      boomMm,
      boomMaterial,
      boomMount: mounted ?? undefined,
      jointMm,
      square,
    };
    const below = liftsBelow(draft);
    for (let i = 0; i < rotorCount(draft); i++) {
      const outer = i >= 4;
      const side = i % 4 < 2 ? -1 : 1;
      const inFront = i % 2 === 0;
      const sideName = side < 0 ? "left" : "right";
      let y = side * out;
      if (outer) {
        const innerY = booms ? out : Math.abs(entered(side < 0 ? "lift1" : "lift3", "y", y));
        const outerY = station(Math.min(half, innerY + 2 * reach));
        y = entered(side < 0 ? "lift5" : "lift7", "y", side * outerY);
      } else if (square) y = side * squareY;
      else if (!booms) y = entered(side < 0 ? "lift1" : "lift3", "y", y);
      const beside = Math.min(half, Math.abs(y));
      const [frontX, rearX] = square
        ? [suggestedFront, suggestedRear]
        : boomSpanAt(beside);
      const x = inFront ? frontX : rearX;
      const boomZ = booms && !outer ? booms.z : boomHeight(beside, x, outer || mounted === "under");
      const mount = booms && !outer ? { derived: ["y", "z"] as const } : {};
      if (tilts && inFront) {
        add(
          frontId(i),
          `Tilting motor, front ${sideName}`,
          "motor",
          "Propulsion",
          [x, y, boomZ],
          driveShare,
          {
            ...carried,
            ...mount,
            tilts: true,
            benchKg: kit && kit.motor.testThrustG / 1000,
          }
        );
        add(
          "tiltEsc" + (i < 2 ? 0 : 1),
          `ESC, front ${sideName}`,
          "esc",
          "Propulsion",
          // Beside the boom and its joint piece.
          inWingAt(
            side *
              Math.min(
                half,
                beside + Math.max(0.05, (jointMm ?? 0) / 2000 + 0.02)
              ),
            0.4
          ),
          359 / 1201 / motors
        );
        continue;
      }
      add(
        "lift" + i,
        `Lift motor, ${inFront ? "front" : "rear"} ${sideName}${outer ? " outer" : ""}`,
        "lift",
        "Lift rotors",
        [
          x,
          y,
          boomZ +
            ((below ? -1 : 1) * ((boomMm ?? 0) + liftShown.sizeMm[2])) / 2000,
        ],
        1 / liftMotors(draft),
        {
          ...carried,
          ...mount,
          // A two-piece wing splits only at the inner boom.
          ...(outer && { outerBoom: true, boomMount: "under" as const, jointMm: undefined }),
          ...(below && { below }),
          benchKg: lift?.test.thrustKg ?? null,
        }
      );
    }
    // The servos follow an aileron that the booms have moved.
    const [aileronIn, aileronOut] = aileronSpan(preview, geometry, parts);
    if (SERVO_PCT <= aileronIn || SERVO_PCT >= aileronOut)
      for (const servo of parts.filter(({ kind }) => kind === "servo")) {
        const out = (half * (aileronIn + aileronOut)) / 200;
        const at = servoAt((servo.id === "left" ? -1 : 1) * out);
        servo.point = axisKeys.map((axis, i) =>
          entered(servo.id, axis, at[i])
        ) as Point;
      }
  }
  if (!hasLiftRotors(draft)) return parts;
  // The feet stay where the launch puts them, whatever is left at landing.
  const gear = landing
    ? equipment(draft, geometry, result)
    : landingGear(draft, geometry, parts, result).parts;
  for (const { id, name, point, kg, sizeMm, gear: pair } of gear ?? []) {
    if (!pair) continue;
    const systems = parts.find(({ kind }) => kind === "systems")!;
    systems.kg = Math.max(0, systems.kg! - kg!);
    add(id, name, "gear", "Subsystems", point, 0, { kg, sizeMm, gear: pair });
  }
  // Move the battery and controller together after adding the lift motors
  // and feet. Preserve their separation and any positions already entered.
  if (target !== null && foreplane && body && free("computer")) {
    const pair = parts.filter((p) => p.id === "battery" || p.id === "computer");
    const mass = pair.reduce((sum, p) => sum + (p.kg ?? 0), 0);
    const moment = parts.reduce((sum, p) => sum + (p.kg ?? 0) * (p.point[0] - target), 0);
    const shift = mass > 0 ? -moment / mass : 0;
    const clear = pair.every((p) => {
      const [x, y, z] = p.point;
      const sizeMm = drawnSize(p);
      const halfLength = (sizeMm?.[0] ?? 0) / 2000;
      if (x + shift - halfLength < nose || x + shift + halfLength > nose + bay) return false;
      if (!standsInside(body, p, x + shift)) return false;
      const moved: Solid = { point: [x + shift, y, z], sizeMm };
      if (obstacles(moved).some((box) => overlaps(moved, box))) return false;
      return !parts.some((other) => !pair.includes(other) &&
        overlaps(moved, { point: other.point, sizeMm: drawnSize(other) }));
    });
    if (clear) {
      for (const p of pair) p.point[0] += shift;
      settle(body, parts);
    }
  }
  return parts;
}
