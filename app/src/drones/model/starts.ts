import {
  GRAVITY_MPS2,
  KG_PER_LB,
  M_PER_FT,
  SECONDS_PER_HOUR,
} from "../../domain/constants";
import { DEFAULT_WING_AIRFOIL } from "../../domain/airfoil";
import { aileronSpan } from "./aileronSpan";
import { wingClashes } from "./wingClashes";
import { AIRFOIL } from "./airfoil";
import {
  altitudeUnit,
  CEILING,
  CEILING_DATUM,
  CRUISE_ALTITUDES,
  CRUISE_DATUM,
  LAUNCH_ELEVATION,
} from "./altitudeFields";
import { COMMERCIAL_AIRCRAFT } from "./commercialAircraft";
import { BODY_SECTIONS } from "./bodySections";
import {
  BOOM_FIELDS,
  BOOM_MATERIAL,
  BOOM_OUTER,
  BOOM_WALL,
  boomEntries,
  suggestBooms,
} from "./boom";
import {
  BODY,
  breaksOf,
  BOOM_FIN,
  BOOM_SPACING,
  DIHEDRAL,
  FIN,
  FOREPLANE,
  FRONT_WING,
  frontWingOf,
  geometryOf,
  hasBody,
  OUTLINE,
  ROOT_CHORD,
  SPAN,
  SWEEP,
  TAILPLANE,
  THICKNESS,
  TIP_CHORD,
  VTAIL,
  WINGLET,
  VTAIL_ANGLE,
  VTAIL_GAP,
  hasSections,
  hasWinglets,
} from "./designFields";
import { AILERON_INNER_PCT, AILERON_OUTER_PCT } from "./controlFields";
import { densityKgM3 } from "./energy";
import {
  AUXILIARY_POWER,
  CLIMB_RATE,
  HEADWIND,
  HOVER_FM,
  HOVER_TIME_S,
  PACK_POWER,
  RESERVE_SHARE,
} from "./energyFields";
import {
  ENGINE_INSTALL_KG,
  installationKg,
  isPetrol,
  selectedEngine,
} from "./engine";
import {
  BLADE_GAP_M,
  drawnDrive,
  equipment,
  PAYLOAD_SHARE,
  ROTOR_GAP,
  tailedBalanceX,
  tandemPayloadX,
} from "./equipment";
import { evaluate, LAUNCH_MARGIN, type Evaluation } from "./evaluate";
import { LAUNCH_SPEED, MAX_LIFT } from "./evidenceFields";
import {
  readChoice,
  readNumber,
  toText,
  usualOf,
  writeChoices,
  type FieldSpec,
  type NumberField,
} from "./fields";
import { fuselageOf, SHORT_POD } from "./fuselages";
import { meanChord, stationAt, stationsOf, type Station } from "./geometry";
import {
  GEAR,
  LEG_ANGLE,
  LEG_MATERIAL,
  LEG_WIDTH,
  TOUCHDOWN,
} from "./landingGear";
import { LAUNCH } from "./launchFields";
import {
  AIRFRAMES,
  referenceDimensions,
  referenceFuselage,
  startingTaper,
} from "./referenceAirframes";
import { selectedHardware } from "./hardware";
import { LAYOUT, MATERIAL_ID } from "./layoutFields";
import { coveringOf } from "./materials";
import {
  benchFigureOfMerit,
  drawnLift,
  LIFT_ID,
  rotorCount,
  tiltsFront,
  hasBooms,
  hasLiftRotors,
  selectedLift,
} from "./liftSystem";
import { SPAN_LIMIT } from "./limitFields";
import { drivePlaceOf, pushes } from "./powerSystem";
import { hasPhase, phasesOf, PROFILE, ROLE } from "./missionFields";
import {
  collects,
  COLLECTED_MASS,
  DELIVERED_MASS,
  delivers,
  ENVELOPE,
  envelopeMm,
  MOUNT,
  PAYLOAD_EVENT,
  PAYLOAD_MASS,
  payloadPlan,
} from "./payloadFields";
import { activeSizingGroups, motorCount } from "./powerSystem";
import { OUTBOUND_KM, PACK, RETURN_KM } from "./rangeFields";
import { fieldsOf } from "./requirements";
import {
  RIB_GAP_BODY,
  RIB_GAP_TIP,
  RIB_MATERIAL,
  RIB_THICKNESS,
  ribCount,
} from "./ribs";
import { METHOD, REACH } from "./searchFields";
import {
  AVIONICS_MASS,
  CRUISE_SPEED,
  PACK_EFFICIENCY,
  PROPULSION_SHARE,
  STRUCTURE_SHARE,
  SUBSYSTEMS_SHARE,
  USABLE_SHARE,
} from "./sizingFields";
import { LIFT_TILT, LIFT_TILT_ANGLE } from "./liftTilt";
import { LOAD_FACTOR, SPAR_MATERIAL, SPAR_OUTER, SPAR_WALL } from "./spar";
import type { Draft } from "./study";
import { isVee, onBooms, tailOf } from "./tail";
import {
  asksStationTime,
  REQUIRED_TIME,
  STATION_TIME,
  TIME_MEASURE,
  timeUnit,
} from "./timeFields";
import { BOOM_MOUNT, WING_HOLD, WING_PARTS } from "./wingFields";

/** A value to begin with, worked out from the rest of the study. */
export interface Start {
  field: FieldSpec;
  value: string;
  /** Where it comes from, in one line. */
  basis: string;
}

export interface Starts {
  /** By field, for entries in use, whether or not one has been made. */
  byId: Map<string, Start>;
  /**
   * The study with each untouched entry at its estimate. For drawing and for
   * showing entries only, since nobody has confirmed those values.
   */
  preview: Draft;
  /** Loaded mass of the preview, or what its wing lifts before that is known. */
  loadedKg: number | null;
  /** Whether the iterative mass-and-geometry loop closed for this preview. */
  missionStatus: "ok" | "blocked" | "failed" | "not-converged";
  /** Explanation when `missionStatus` is `"failed"`. */
  missionMessage?: string;
  missionIssues: { step: string; message: string }[];
}

const KEANE = "Keane et al.";
const RAYMER = "Raymer";
const GUNDLACH = "Gundlach";

const DEGREES = 180 / Math.PI;
const KMH_PER_MPS = SECONDS_PER_HOUR / 1000;

const threeFigures = (value: number) => Number(value.toPrecision(3));

/** Collects estimates, each one able to read the entries and starts before it. */
class Filler {
  draft: Draft;

  readonly starts: Start[] = [];

  readonly reference: ReturnType<typeof referenceDimensions>;

  constructor(draft: Draft) {
    this.reference = referenceDimensions(draft);
    this.draft = { ...draft, provisional: [] };
  }

  choose(field: FieldSpec, value: string, basis: string) {
    this.starts.push({ field, value, basis });
    if (this.draft.choices[field.id] === undefined)
      this.draft = writeChoices(this.draft, { [field.id]: value });
  }

  /** The number now in force: the entry when usable, otherwise the estimate. */
  put(
    field: NumberField,
    estimate: number,
    basis: string,
    /** Whether a published size of the aircraft it began as still applies. */
    published = true
  ): number {
    const sample = published ? this.reference?.get(field) : undefined;
    this.choose(
      field,
      sample ? toText(sample.value, 8) : toText(estimate),
      sample?.basis ?? basis
    );
    const reading = readNumber(this.draft, field);
    return reading.status === "ok" ? reading.value : estimate;
  }

  /** Begins a field at its own published value, if it has one. */
  usual(field: NumberField) {
    const usual = usualOf(field, this.draft);
    if (usual) this.put(field, usual.value, usual.basis);
  }
}

function startRange(fill: Filler) {
  const out = fill.put(
    OUTBOUND_KM,
    10,
    `Short end of small-drone radio range, ${GUNDLACH} section 2.3`
  );
  fill.put(RETURN_KM, out, "Same route back");
  fill.choose(PACK, "same", "No crew or charger needed at the site");
}

function startAltitude(fill: Filler) {
  const feet = altitudeUnit(fill.draft) === "ft";
  const elevation = fill.put(LAUNCH_ELEVATION, 0, "Sea level. Set your site");
  const usual = `400 ft limit for small drones, ${KEANE} section 11.1`;
  fill.choose(CEILING_DATUM, "launch", "Local limits are given above ground");
  fill.choose(CRUISE_DATUM, "launch", "The same reference as the maximum");
  const raised = (field: typeof CEILING_DATUM) =>
    readChoice(fill.draft, field) === "sea" ? elevation : 0;
  const ceiling = fill.put(
    CEILING,
    (feet ? 400 : 120) + raised(CEILING_DATUM),
    usual
  );
  phasesOf(fill.draft).forEach(({ id }) =>
    fill.put(
      CRUISE_ALTITUDES[id],
      ceiling - raised(CEILING_DATUM) + raised(CRUISE_DATUM),
      `At the maximum, as in ${KEANE} section 11.1`
    )
  );
}

function startTime(fill: Filler) {
  const role = readChoice(fill.draft, ROLE);
  let measure = "endurance";
  if (hasPhase(fill.draft, "outbound")) {
    if (hasPhase(fill.draft, "station")) measure = "station";
    else if (role === "delivery" || role === "interceptor")
      measure = "deadline";
  }
  fill.choose(TIME_MEASURE, measure, "Suits the role and flight profile");
  const perUnit = timeUnit(fill.draft) === "h" ? 60 : 1;
  const deadline = readChoice(fill.draft, TIME_MEASURE) === "deadline";
  const required = fill.put(
    REQUIRED_TIME,
    (deadline ? 60 : 30) / perUnit,
    `Small electric drones fly 0.5 to 2 h, ${GUNDLACH} section 2.3`
  );
  if (asksStationTime(fill.draft))
    fill.put(STATION_TIME, required / 2, "Half of the required time");
}

const isTailless = (draft: Draft) =>
  ["flying-wing", "bwb"].includes(readChoice(draft, LAYOUT) ?? "");

const isCanard = (draft: Draft) => readChoice(draft, LAYOUT) === "canard";

const isTandem = (draft: Draft) => readChoice(draft, LAYOUT) === "tandem";

/** Raymer's low figure for packed avionics, in kg per cubic metre. */
const PACKED_DENSITY = 480;

function startPayload(fill: Filler) {
  const role = readChoice(fill.draft, ROLE);
  const camera = role === "survey" || role === "inspection";
  const byHand = readChoice(fill.draft, LAUNCH) === "hand";
  const tailless = isTailless(fill.draft);
  const small = `Small camera mounts weigh 1 to 5 lb, ${GUNDLACH} section 2.3`;
  let kg = camera ? 1 : 2;
  if (byHand) kg = 0.45;
  const launch = fill.put(
    PAYLOAD_MASS,
    kg,
    camera || byHand ? small : `${KEANE} Table 11.7, a 15 kg drone`
  );
  fill.choose(
    PAYLOAD_EVENT,
    role === "delivery" ? "deliver" : "retain",
    "Suits the role"
  );
  if (delivers(fill.draft) && launch > 0)
    fill.put(DELIVERED_MASS, launch, "The whole load");
  if (collects(fill.draft))
    fill.put(COLLECTED_MASS, launch || kg, "As much as it launches with");

  const { heaviestKg, carriesLoad } = payloadPlan(fill.draft);
  if (!carriesLoad) return;
  const side = 1000 * ((heaviestKg || kg) / PACKED_DENSITY) ** (1 / 3);
  Object.values(ENVELOPE).forEach((field) =>
    fill.put(
      field,
      Math.ceil(side / 5) * 5,
      `A cube at 480 kg/m³, packed electronics in ${RAYMER} chapter 11`
    )
  );
  fill.choose(
    MOUNT,
    tailless ? "belly" : "internal",
    tailless ? "A thin wing has little room inside" : "The body has room for it"
  );
}

/** Up to 15 m at 2.5 m/s, down to 6 m at 1.5 m/s, then to the ground at 0.5. */
const HOVER_START_S = 15 / 2.5 + 9 / 1.5 + 6 / 0.5;

function startFlight(fill: Filler) {
  const byHand = readChoice(fill.draft, LAUNCH) === "hand";
  // Keane's drones take off at 16 m/s, cruise at 25 and climb at 5.
  const launch = fill.put(
    LAUNCH_SPEED,
    byHand ? 27.8 : 57.6,
    byHand
      ? `A 15 kt throw, ${GUNDLACH} problem 11.10`
      : `16 m/s, ${KEANE} Table 11.7`
  );
  const cruise = fill.put(
    CRUISE_SPEED,
    Math.round((launch * 25) / 16),
    `25 m/s for a 16 m/s launch, ${KEANE} chapters 5 and 11`
  );
  fill.put(
    CLIMB_RATE,
    threeFigures(cruise / KMH_PER_MPS / 5),
    `5 m/s at 25 m/s, ${KEANE} Table 11.1`
  );
  const avionics = fill.put(
    AVIONICS_MASS,
    byHand ? 0.45 : 1.3,
    byHand
      ? `Receiver and autopilot alone, ${KEANE} Table 15.1`
      : `Receiver, autopilot, batteries and wiring, ${KEANE} Table 15.1`
  );
  fill.put(
    AUXILIARY_POWER,
    Math.round((15 * avionics) / KG_PER_LB),
    `15 W per pound of avionics, ${GUNDLACH} section 6.3`
  );
  fill.put(HEADWIND, 0, "Still air. Set the wind you must fly in");
  fill.put(RESERVE_SHARE, 10, `${KEANE} Table 11.1, as for fuel`);
  fill.put(
    PACK_POWER,
    600,
    `Middle of 200 to 1900 for lithium-polymer, ${GUNDLACH} Table 8.2`
  );
  const tandem = isTandem(fill.draft);
  const spar = tandem
    ? `Wing spar of a 15 kg aircraft, ${KEANE} section 14.2, made smaller by the cube root of 2 because two wings share the bending`
    : `Wing spar of a 15 kg aircraft, ${KEANE} section 14.2`;
  fill.choose(SPAR_MATERIAL, "carbon", spar);
  fill.put(SPAR_OUTER, tandem ? 16 : 20, spar);
  fill.put(SPAR_WALL, tandem ? 1.6 : 2, spar);
  fill.put(LOAD_FACTOR, 4, `Usual choice, ${KEANE} section 11.3`);
  if (hasBooms(fill.draft)) {
    const tube = `Tail booms of a 15 kg aircraft, ${KEANE} Table 15.1`;
    fill.choose(BOOM_MATERIAL, "carbon", tube);
    fill.put(BOOM_OUTER, 22, tube);
    fill.put(BOOM_WALL, 1.4, tube);
  }
  if (hasLiftRotors(fill.draft)) {
    fill.put(
      HOVER_TIME_S,
      HOVER_START_S,
      "Climb to 15 m and land from there at ArduPilot's default speeds. Add any time you hold position"
    );
    const lift = selectedLift(fill.draft);
    if (lift)
      fill.put(
        HOVER_FM,
        Math.round(100 * benchFigureOfMerit(lift)),
        `From the bench test of ${lift.name}`
      );
    else fill.usual(HOVER_FM);
  }
  const engine = selectedEngine(fill.draft);
  if (engine)
    fill.put(
      ENGINE_INSTALL_KG,
      Number(installationKg(engine).toFixed(2)),
      `Propeller for ${engine.name} from ${GUNDLACH} Eq. 6.54. Tank, mount, servo and battery scaled with engine mass from ${KEANE} Table 15.1`
    );
  fill.put(
    USABLE_SHARE,
    80,
    "Usual practice is to land with 20% left. Check the cell maker's limit"
  );
  fill.put(
    PACK_EFFICIENCY,
    95,
    "Rule of thumb, not a published figure. Replace it with the pack's test data"
  );
  activeSizingGroups(fill.draft)
    .flatMap(({ fields }) => fields)
    .forEach((field) => {
      if (field.kind === "number" && !field.optional) fill.usual(field);
    });
  let maxLift = 1.3;
  let maxLiftBasis = `Without flaps, ${KEANE} Table 11.2`;
  if (isTailless(fill.draft)) {
    maxLift = 1.1;
    maxLiftBasis = `Lower without a tail, ${GUNDLACH} problem 11.10`;
  } else if (isCanard(fill.draft)) {
    maxLift = 1;
    maxLiftBasis = `Lower because the foreplane must stall before the wing, ${GUNDLACH} section 4.4.2. Set for 1.3 on the foreplane at a 10% static margin`;
  } else if (isTandem(fill.draft)) {
    maxLift = 1;
    maxLiftBasis = `Lower because the front wing must stall before the rear one, ${GUNDLACH} section 4.4.3. Set for 1.3 on the front wing at a 5% static margin`;
  }
  fill.put(MAX_LIFT, maxLift, maxLiftBasis);
}

/** Covers the rounding of the dimensions, so a check does not just miss. */
const ROUNDING_ROOM = 1.01;

/** Mass each square metre of wing lifts at the starting stall speed. */
function wingLoading(draft: Draft): number {
  const value = (field: NumberField, otherwise: number) => {
    const reading = readNumber(draft, field);
    return reading.status === "ok" ? reading.value : otherwise;
  };
  const metres =
    value(LAUNCH_ELEVATION, 0) * (altitudeUnit(draft) === "ft" ? M_PER_FT : 1);
  return (
    (densityKgM3(metres) * stallStart(draft) ** 2 * value(MAX_LIFT, 1.3)) /
    (2 * GRAVITY_MPS2 * ROUNDING_ROOM)
  );
}

/** Stall speed in m/s, a tenth under the launch speed. */
function stallStart(draft: Draft): number {
  const launch = readNumber(draft, LAUNCH_SPEED);
  return (
    (launch.status === "ok" ? launch.value : 57.6) / KMH_PER_MPS / LAUNCH_MARGIN
  );
}

/** Loaded mass the drawn lifting surfaces are big enough to lift. */
function liftedMass(draft: Draft): number | null {
  const { liftingM2 } = geometryOf(draft);
  return liftingM2 === null ? null : liftingM2 * wingLoading(draft);
}

/** Foreplane share of the lifting area, from Raymer's tail volume section. */
const FOREPLANE_SHARE = 0.25;

/** Main wing share of the lifting area. Raymer calls equal wings a tandem. */
function mainWingShare(draft: Draft): number {
  if (isTandem(draft)) return 0.5;
  return isCanard(draft) ? 1 - FOREPLANE_SHARE : 1;
}

/** The wing and tail for one loaded mass, around whatever is entered. */
function startShape(fill: Filler, massKg: number) {
  const tailless = isTailless(fill.draft);
  const stall = stallStart(fill.draft);
  const area = (mainWingShare(fill.draft) * massKg) / wingLoading(fill.draft);

  if (readChoice(fill.draft, LAYOUT) !== "bwb")
    fill.choose(OUTLINE, "straight", "The simplest wing to build");
  const aspect = readChoice(fill.draft, LAYOUT) === "bwb" ? 6 : 9;
  const fixedSpan = readNumber(fill.draft, SPAN).status === "ok";
  const span = fill.put(
    SPAN,
    threeFigures(Math.sqrt(aspect * area)),
    aspect === 9
      ? `Aspect ratio 9, ${KEANE} Table 11.1`
      : `Aspect ratio 6, low end in ${KEANE} section 3.1`
  );
  const taper = startingTaper(tailless);
  const breaks = breaksOf(fill.draft);
  const shares: number[] = [];
  breaks.forEach((entry, index) => {
    const before = (shares[index - 1] ?? 0) * 100;
    shares.push(
      fill.put(
        entry.share,
        threeFigures(before + (100 - before) / (breaks.length + 1 - index)),
        breaks.length === 1
          ? `Midspan, ${GUNDLACH} problem 4.2`
          : "Panels of equal width out to the tip"
      ) / 100
    );
  });
  const [first = 1] = shares;
  const middle = tailless ? 0.5 : 1 - first * (1 - taper);
  /** Chord at each break over the root, on a straight taper past the first. */
  const ratios = shares.map(
    (share) => middle + ((taper - middle) * (share - first)) / (1 - first)
  );
  const edges = [0, ...shares, 1];
  const ends = [1, ...ratios, taper];
  const meanOfRoot = ratios.length
    ? edges
        .slice(1)
        .reduce(
          (sum, at, i) => sum + ((at - edges[i]) * (ends[i] + ends[i + 1])) / 2,
          0
        )
    : (1 + taper) / 2;
  // With span constrained, forcing the entire stall area into chord can
  // drive both chord and the volume-sized tail outside this starting model.
  const useAspect = fixedSpan && span ** 2 / area < 6;
  const startingArea = useAspect ? span ** 2 / 6 : area;
  const root = fill.put(
    ROOT_CHORD,
    threeFigures(startingArea / span / meanOfRoot),
    useAspect
      ? `Fixed span at aspect ratio 6, ${KEANE} section 3.1. This wing is too small for the estimated launch speed. Increase span or review launch speed.`
      : `Stalls at ${Math.round(stall * KMH_PER_MPS)} km/h, a tenth under launch`
  );
  const panels = breaks.map(({ chord }, index) => ({
    y: (span / 2) * shares[index],
    chord: fill.put(
      chord,
      threeFigures(ratios[index] * root),
      tailless && index === 0
        ? `Half the root, ${GUNDLACH} problem 4.2`
        : "On the taper"
    ),
  }));
  const tip = fill.put(
    TIP_CHORD,
    threeFigures(taper * root),
    `${taper} of the root, ${RAYMER} section 4.3`
  );
  panels.push({ y: span / 2, chord: tip });
  const sweep = fill.put(
    SWEEP,
    tailless
      ? 30
      : Number((Math.atan((root - tip) / 4 / (span / 2)) * DEGREES).toFixed(1)),
    tailless
      ? `Balance without a tail, shape from ${GUNDLACH} problem 4.2`
      : "Straight quarter-chord line, for a straight spar"
  );
  const sweeps = [sweep];
  for (const entry of breaks)
    sweeps.push(
      fill.put(
        entry.sweep,
        sweeps[sweeps.length - 1],
        "The same as the panel inside it"
      )
    );
  fill.put(
    DIHEDRAL,
    tailless ? 0 : 2,
    `${tailless ? "Swept mid wing" : "Unswept mid or high wing"}, ${RAYMER} Table 4.2`
  );
  fill.put(THICKNESS, 15, `Little gain below this, ${KEANE} section 3.1`);
  const flyingWing = readChoice(fill.draft, LAYOUT) === "flying-wing";
  fill.choose(
    AIRFOIL,
    flyingWing ? "23112" : DEFAULT_WING_AIRFOIL,
    flyingWing
      ? "Reflexed camber reduces the pitching moment the elevons must trim"
      : "Widely used and flat underneath, Gudmundsson section 8.2.10"
  );
  fill.put(
    SPAN_LIMIT,
    threeFigures(1.2 * span),
    `A fifth over the span, the usual study range in ${RAYMER} chapter 19`
  );
  if (hasWinglets(fill.draft)) {
    fill.put(WINGLET.height, tip, `The tip chord, ${RAYMER} section 7.8`);
    fill.put(
      WINGLET.root,
      70,
      `From the thickest part of the wing section, ${RAYMER} Fig. 7.34`
    );
    fill.put(WINGLET.tip, 40, `Taper 0.4, ${RAYMER} section 4.3`);
    fill.put(
      WINGLET.sweep,
      sweeps[sweeps.length - 1],
      `The same as the wing, ${RAYMER} section 7.8`
    );
  }
  if (tailless) return;

  const stations = stationsOf(
    { x: 0, chord: root },
    panels.map((panel, index) => ({
      ...panel,
      sweepDeg: sweeps[index],
    }))
  );
  const mean = meanChord(stations);
  const size = {
    span,
    area:
      2 *
      panels.reduce((sum, { y, chord }, index) => {
        const inner = index ? panels[index - 1] : { y: 0, chord: root };
        return sum + ((inner.chord + chord) / 2) * (y - inner.y);
      }, 0),
    chord: mean.chord,
    quarterX: mean.x + mean.chord / 4,
    stations,
  };
  if (isTandem(fill.draft)) startFrontWing(fill, size, { root, tip, sweep });
  else startBodyAndTail(fill, massKg, size);
}

interface WingSize {
  span: number;
  area: number;
  chord: number;
  /** Wing quarter-chord point behind the root leading edge. */
  quarterX: number;
  /** The right half of the wing, root to tip. */
  stations: Station[];
}

/** Its motor is on the nose, where a new study has one. */
const USUAL_BODY = "mfe-fighter";

const FIN_ASPECT = 1.5;

/** Main spar of Decode-1 to the bulkhead of its engine, Keane Table 11.3. */
const REAR_BULKHEAD_M = 0.2;

/** Root chord of a fin that starts `before` metres behind the balance point. */
function finDepth(volumeM3: number, before: number): number {
  let depth = 0;
  for (let round = 0; round < 50; round += 1)
    depth = Math.sqrt(volumeM3 / ((before + depth / 4) * FIN_ASPECT));
  return depth;
}

/** Nose ahead of the front wing of a tandem, in chords, by where the motors are. */
const NOSE_CHORDS = { onNose: 0.7, onWing: 1.9 };

/**
 * Arm of a fin that ends where the body does, `room` behind the wing's quarter
 * chord. A shorter arm needs a deeper fin, so the two are settled together.
 */
function finArm(volumeM3: number, room: number): number {
  let arm = room;
  for (let round = 0; round < 50; round += 1)
    arm = Math.max(
      room / 2,
      room - 0.75 * Math.sqrt(volumeM3 / (arm * FIN_ASPECT))
    );
  return arm;
}

// Estimate overall length from peers with the same launch arrangement.
// Each ratio uses both published dimensions of a single aircraft.
const vtolRatios = COMMERCIAL_AIRCRAFT.flatMap((craft) =>
  craft.layout === "conventional" &&
  craft.launch === "vtol" &&
  !craft.engine &&
  craft.lengthM
    ? [craft.lengthM / craft.spanM]
    : []
).sort((a, b) => a - b);
const vtolLengthPerSpan =
  (vtolRatios[Math.floor((vtolRatios.length - 1) / 2)] +
    vtolRatios[Math.floor(vtolRatios.length / 2)]) /
  2;

/** Width, height and outline of the body, around an internal payload box. */
function startBodySection(
  fill: Filler,
  scale: number,
  length: number,
  /** Middle of the payload, as a share of the body length. */
  payloadAt: number
): number {
  const sample = AIRFRAMES.find(({ id }) => id === "decode1")!;
  const basis = `Scaled by span from Decode-1, ${KEANE} Tables ${sample.tables}`;
  const box = envelopeMm(fill.draft);
  const inside = readChoice(fill.draft, MOUNT) === "internal" && box;
  const [boxLength, boxWidth, boxHeight] = (inside || [0, 0, 0]).map(
    (side) => side / 1000
  );
  // The box corners just touch a round body whose ends close like an ellipse.
  const offCentre = hasSections(fill.draft) ? 0 : Math.abs(2 * payloadAt - 1);
  const furthest = offCentre + boxLength / length;
  const around =
    furthest < 1
      ? Math.hypot(boxWidth, boxHeight) / Math.sqrt(1 - furthest ** 2)
      : 0;
  const [, height] = (
    [
      [BODY.width, sample.width],
      [BODY.height, sample.height],
    ] as const
  ).map(([field, dimension]) => {
    const scaled = dimension * scale;
    return fill.put(
      field,
      threeFigures(Math.max(scaled, ROUNDING_ROOM * around)),
      ROUNDING_ROOM * around > scaled
        ? "Clearance for the internal payload box"
        : basis
    );
  });
  if (hasSections(fill.draft)) {
    const own = referenceFuselage(fill.draft);
    if (onBooms(fill.draft))
      fill.choose(
        BODY_SECTIONS,
        SHORT_POD,
        "Front of the Decode-1 body, from a picture in flight"
      );
    else
      fill.choose(
        BODY_SECTIONS,
        (own ?? fuselageOf(USUAL_BODY)!).sections,
        own
          ? `${own.name}. ${own.note}`
          : "Outline of the MakeFlyEasy Fighter, a survey aircraft with its motor on the nose"
      );
  }
  return height;
}

function startBodyAndTail(
  fill: Filler,
  massKg: number,
  { span, area, chord, quarterX, stations }: WingSize
) {
  const canard = isCanard(fill.draft);
  // Geometric similarity to the Decode-1 UAV, not a mass regression.
  // For a canard, allow a spar spacing ahead of the wing as well as aft,
  // plus the foreplane nose clearance used below. This is a layout assumption.
  const sample = AIRFRAMES.find(({ id }) => id === "decode1")!;
  const scale = span / sample.span;
  const aft =
    sample.sparDistance + 0.75 * Math.max(sample.tailChord, sample.finChord);
  const foreChord = Math.sqrt(
    (area * FOREPLANE_SHARE) / (1 - FOREPLANE_SHARE) / 9
  );
  const forward = canard
    ? sample.sparDistance * scale + 1.25 * foreChord
    : (sample.frontBulkhead + sample.noseExtension) * scale;
  const boomed = onBooms(fill.draft);
  // The body ends behind the engine and clear of the wing, as on Decode-1.
  const pod =
    forward +
    Math.max(
      REAR_BULKHEAD_M * scale,
      stations[0].chord + BLADE_GAP_M - quarterX
    );
  const usual = boomed ? pod : forward + aft * scale;
  const basis = `Scaled by span from Decode-1, ${KEANE} Tables ${sample.tables}`;
  const vtol = !canard && !boomed && readChoice(fill.draft, LAUNCH) === "vtol";
  let layoutBasis = `${basis}. Nose to wing spar plus spar spacing and tail overhang`;
  if (canard)
    layoutBasis = `${basis}. Allow one spar spacing on each side of the wing and nose clearance for the foreplane`;
  else if (boomed)
    layoutBasis = `${basis}. Nose to the bulkhead behind the wing, since the booms carry the tail`;
  const length = fill.put(
    BODY.length,
    threeFigures(vtol ? span * vtolLengthPerSpan : usual),
    vtol
      ? `Span × ${toText(vtolLengthPerSpan, 3)}, the median length-to-span ratio of ${vtolRatios.length} conventional electric VTOL aircraft in the catalogue`
      : layoutBasis,
    !boomed
  );
  const startBody = (nose: number) =>
    startBodySection(
      fill,
      scale,
      length,
      (nose + tailedBalanceX(quarterX, chord)) / length
    );
  if (canard) startBodySection(fill, scale, length, PAYLOAD_SHARE);

  const surface = (
    part: typeof FIN,
    size: number,
    aspect: number,
    arm: number,
    source: string
  ) => {
    const wide = fill.put(
      part.span,
      threeFigures(Math.sqrt(aspect * size)),
      source
    );
    const depth = threeFigures(size / wide);
    const base = fill.put(part.root, depth, source);
    fill.put(part.tip, base, "Untapered, the simplest to build");
    fill.put(part.sweep, 0, "Unswept, the simplest to build");
    fill.put(
      part.position,
      threeFigures(part.side * (quarterX + part.side * arm - base / 4)),
      `Arm of ${toText((100 * arm) / length, 0)}% of the body. ${canard && part === FIN ? "Fin trailing edge at the aft end" : "Decode-1 spar spacing scaled to body length, Keane et al. chapter 11"}`
    );
    return base;
  };

  const startFin = (arm: number) =>
    surface(
      FIN,
      (0.04 * span * area) / arm,
      FIN_ASPECT,
      arm,
      `Tail volume 0.04, ${KEANE} section 4.9`
    );
  if (canard) {
    const ahead = (sample.sparDistance * scale * length) / usual;
    const fore = surface(
      FOREPLANE,
      (area * FOREPLANE_SHARE) / (1 - FOREPLANE_SHARE),
      9,
      ahead,
      `A quarter of the lifting area, ${RAYMER} section 6.5, at the aspect ratio of the wing`
    );
    const nose = fill.put(
      BODY.nose,
      threeFigures(ahead + 1.25 * fore - quarterX),
      "One foreplane chord ahead of the foreplane"
    );
    startFin(finArm(0.04 * span * area, length - nose - quarterX));
    return;
  }
  if (boomed) {
    const ahead = threeFigures(forward - quarterX);
    startBody(fill.put(BODY.nose, ahead, layoutBasis, false));
    startBoomTail(fill, massKg, {
      span,
      area,
      chord,
      quarterX,
      stations,
      arm: sample.sparDistance * scale,
    });
    return;
  }
  const tailArm = (sample.sparDistance * scale * length) / usual;
  if (isVee(fill.draft)) {
    const { total, slope } = veeOf({ span, area, chord }, tailArm);
    const flat = fill.put(
      VTAIL.span,
      threeFigures(Math.sqrt(4 * total) * Math.cos(slope)),
      `Tail volumes 0.5 and 0.04, aspect ratio 4, ${KEANE} chapters 4 and 11. ${VEE_AREA}`
    );
    const base = startVee(fill, total, flat, slope);
    fill.put(
      VTAIL.position,
      threeFigures(quarterX + tailArm - base / 4),
      `Decode-1 spar spacing scaled to body length, ${KEANE} chapter 11`
    );
    const nose = fill.put(
      BODY.nose,
      threeFigures(length - quarterX - tailArm - 0.75 * base),
      "The tail ends where the body does"
    );
    startBody(nose);
    return;
  }
  const fin = startFin(tailArm);
  const tail = surface(
    TAILPLANE,
    (0.5 * chord * area) / tailArm,
    4,
    tailArm,
    `Tail volume 0.5, aspect ratio 4, ${KEANE} chapters 4 and 11`
  );
  const nose = fill.put(
    BODY.nose,
    threeFigures(length - quarterX - tailArm - 0.75 * Math.max(tail, fin)),
    "The tail ends where the body does"
  );
  startBody(nose);
}

/** Where a tandem of equal wings balances, behind the front wing as a share of their spacing. */
const TANDEM_BALANCE = 0.4;

/** Degrees that leave the elevator nearly level in cruise at that balance point. */
const TANDEM_INCIDENCE = 4;

/** The front wing, body and fin of a tandem. The front wing copies the rear one. */
function startFrontWing(
  fill: Filler,
  { span, area, quarterX }: WingSize,
  { root, tip, sweep }: { root: number; tip: number; sweep: number }
) {
  const sample = AIRFRAMES.find(({ id }) => id === "decode1")!;
  const scale = span / sample.span;
  const equal = `The same as the rear wing, ${RAYMER} section 6.5`;
  fill.put(FRONT_WING.span, span, equal);
  const frontRoot = fill.put(FRONT_WING.root, root, equal);
  fill.put(FRONT_WING.tip, tip, equal);
  fill.put(FRONT_WING.sweep, sweep, equal);
  const spacing = fill.put(
    FRONT_WING.position,
    threeFigures(sample.sparDistance * scale),
    `Decode-1 spar spacing scaled by span, ${KEANE} Tables ${sample.tables}`
  );
  // The fin stands behind the rear wing, and its arm starts at the balance point.
  const volume = 0.04 * span * 2 * area;
  const before = (1 - TANDEM_BALANCE) * spacing + root - quarterX;
  const depth = threeFigures(finDepth(volume, before));
  const fin = `Tail volume 0.04 on the area of both wings, ${KEANE} section 4.9`;
  fill.put(FIN.span, threeFigures(FIN_ASPECT * depth), fin);
  const finRoot = fill.put(FIN.root, depth, fin);
  fill.put(FIN.tip, finRoot, "Untapered, the simplest to build");
  fill.put(FIN.sweep, 0, "Unswept, the simplest to build");
  const finX = fill.put(FIN.position, root, "Starts where the rear wing ends");
  const nose =
    frontRoot *
    (motorCount(fill.draft) === 1 ? NOSE_CHORDS.onNose : NOSE_CHORDS.onWing);
  fill.put(
    BODY.nose,
    threeFigures(spacing + nose),
    "Balances the usual equipment ahead of the neutral point"
  );
  const length = fill.put(
    BODY.length,
    threeFigures(spacing + nose + finX + finRoot),
    "From the nose to the end of the fin"
  );
  const height = startBodySection(
    fill,
    scale,
    length,
    (spacing + nose + tandemPayloadX(spacing, frontRoot)) / length
  );
  fill.put(
    FRONT_WING.drop,
    threeFigures(height / 4),
    `A quarter of the body height. The front wing goes low and the rear one high, ${RAYMER} p. 853`
  );
  fill.put(
    FRONT_WING.incidence,
    TANDEM_INCIDENCE,
    `Trims cruise with little elevator when the balance point is ${toText(100 * TANDEM_BALANCE, 0)}% of the way from the front wing to the rear one`
  );
}

const VEE_AREA = `Same area as a separate tailplane and fin, ${RAYMER} section 6.5`;

/** Tailplane and fin areas for the usual tail volumes at one arm. */
const tailAreas = (
  { span, area, chord }: Pick<WingSize, "span" | "area" | "chord">,
  arm: number
) => ({
  level: (0.5 * chord * area) / arm,
  upright: (0.04 * span * area) / arm,
});

/** Area and slope of a V that replaces both, Raymer page 160. */
function veeOf(wing: Pick<WingSize, "span" | "area" | "chord">, arm: number) {
  const { level, upright } = tailAreas(wing, arm);
  return {
    total: level + upright,
    slope: Math.atan(Math.sqrt(upright / level)),
  };
}

/** Everything about a V but its place, from its area and its width. */
function startVee(
  fill: Filler,
  total: number,
  flat: number,
  slope: number,
  basis = VEE_AREA
) {
  const angle = fill.put(
    VTAIL_ANGLE,
    Number((slope * DEGREES).toFixed(1)),
    `arctan √(fin area ÷ tailplane area), ${RAYMER} section 6.5`
  );
  const base = fill.put(
    VTAIL.root,
    threeFigures((total * Math.cos(angle / DEGREES)) / flat),
    basis
  );
  fill.put(VTAIL.tip, base, "Untapered, the simplest to build");
  fill.put(VTAIL.sweep, 0, "Unswept, the simplest to build");
  return base;
}

/** Boom distance over propeller diameter, Keane Tables 11.8 to 11.17. */
const BOOMS_PER_PROPELLER = 1.1;
/** The most slender tailplane in Raymer Table 4.3, on a sailplane. */
const MOST_TAIL_ASPECT = 10;
/** Middle of the 1.3 to 2 that Raymer Table 4.3 gives a tail with one free end. */
const LEANING_ASPECT = 1.65;
/** The least room left between two leaning tails, as a share in percent. */
const LEAST_TAIL_GAP = 5;

/** The booms and the tail on them. `arm` is the least the tail is given. */
function startBoomTail(
  fill: Filler,
  massKg: number,
  { arm: usualArm, quarterX, stations, ...wing }: WingSize & { arm: number }
) {
  const { draft } = fill;
  const vee = isVee(draft);
  const leaning = tailOf(draft) === "leaning";
  const reading = (field: NumberField) => {
    const entry = readNumber(draft, field);
    return entry.status === "ok" ? entry.value : 0;
  };
  const drive = drawnDrive(
    draft,
    (massKg * reading(PROPULSION_SHARE)) / 100 || null
  );
  const propeller = (drive?.propDiameterMm ?? 0) / 1000;
  const behind = pushes(draft) ? propeller : 0;
  const atEnds = drivePlaceOf(draft) === "wing" ? 0 : propeller;
  const lift = hasLiftRotors(draft)
    ? (selectedLift(draft) ??
      drawnLift(selectedHardware(draft), massKg, tiltsFront(draft), rotorCount(draft)))
    : null;
  const radius = Math.max(
    (lift?.propDiameterMm ?? 0) / 2000,
    tiltsFront(draft) ? propeller / 2 : 0
  );
  const reach = radius * (1 + ROTOR_GAP);
  const clear = Math.max(
    BOOMS_PER_PROPELLER * behind,
    behind && behind + reading(BOOM_OUTER) / 1000 + 2 * BLADE_GAP_M,
    atEnds && atEnds * (1 + ROTOR_GAP) + reading(BODY.width),
    lift ? 2 * reach + Math.max(reading(BODY.width), behind) : 0
  );
  const slopeAt = (arm: number) => (vee ? veeOf(wing, arm).slope : 0);
  /** Width and chord of the tail between the booms. */
  const sizeAt = (arm: number, entered?: number) => {
    const { level, upright } = tailAreas(wing, arm);
    const area = vee ? level + upright : level;
    const usual = Math.sqrt(4 * area) * Math.cos(slopeAt(arm));
    const spacing = entered ?? Math.max(clear, usual);
    return {
      spacing,
      fromTail: spacing > clear,
      chord: Math.max(
        (area * Math.cos(slopeAt(arm))) / spacing,
        spacing / MOST_TAIL_ASPECT
      ),
    };
  };
  // The tail stands behind the rear rotors, which turn behind the wing.
  let arm = usualArm;
  for (let round = 0; lift && round < 20; round += 1) {
    const { spacing, chord: joined } = sizeAt(arm);
    const chord = leaning
      ? Math.sqrt(veeOf(wing, arm).total / 2 / LEANING_ASPECT)
      : joined;
    const edges = [-radius, radius].map((out) => {
      const at = stationAt(
        stations,
        Math.min(wing.span / 2, spacing / 2 + out)
      );
      return at.x + at.chord;
    });
    arm = Math.max(
      usualArm,
      ROUNDING_ROOM * (Math.max(...edges) + 2 * reach) - quarterX + chord / 4
    );
  }
  const first = sizeAt(arm);
  let source = `${BOOMS_PER_PROPELLER} times the propeller diameter, ${KEANE} Tables 11.8 to 11.17`;
  if (first.fromTail) source = `Tail aspect ratio 4, ${KEANE} Table 11.1`;
  else if (atEnds > 2 * reach)
    source = `Cruise propellers clear of the body, ${GUNDLACH} section 4.6`;
  else if (lift)
    source = `Lift rotors clear of the body and the propeller, ${GUNDLACH} section 4.6`;
  const spacing = fill.put(BOOM_SPACING, threeFigures(first.spacing), source);
  const { chord } = sizeAt(arm, spacing);
  const slender =
    chord * MOST_TAIL_ASPECT <= spacing &&
    `Tail aspect ratio ${MOST_TAIL_ASPECT}, the highest in ${RAYMER} Table 4.3`;
  let base: number;
  if (leaning) {
    const { total, slope } = veeOf(wing, arm);
    const length = Math.sqrt((LEANING_ASPECT * total) / 2);
    const gap = fill.put(
      VTAIL_GAP,
      Math.max(
        LEAST_TAIL_GAP,
        Math.round(100 - (200 * length * Math.cos(slope)) / spacing)
      ),
      `Each tail has aspect ratio ${LEANING_ASPECT}, ${RAYMER} Table 4.3`
    );
    base = startVee(fill, total, spacing * (1 - gap / 100), slope);
  } else if (vee) {
    const slope = slopeAt(arm);
    const total = (chord * spacing) / Math.cos(slope);
    base = startVee(fill, total, spacing, slope, slender || VEE_AREA);
  } else {
    base = fill.put(
      BOOM_FIN.root,
      threeFigures(chord),
      slender || `Tail volume 0.5, ${KEANE} section 4.9`
    );
    fill.put(BOOM_FIN.tip, base, "Untapered, the simplest to build");
    fill.put(BOOM_FIN.sweep, 0, "Unswept, the simplest to build");
    fill.put(
      BOOM_FIN.span,
      threeFigures(tailAreas(wing, arm).upright / 2 / base),
      `Two fins share tail volume 0.04, ${KEANE} section 4.9`
    );
  }
  fill.put(
    (vee ? VTAIL : BOOM_FIN).position,
    threeFigures(quarterX + arm - base / 4),
    arm > usualArm
      ? "Behind the rear lift rotors"
      : `Decode-1 spar spacing scaled by span, ${KEANE} Table 11.8`
  );
}

function startWingJoints(fill: Filler) {
  const foam = coveringOf(fill.draft.choices[MATERIAL_ID]) === "foam";
  const tube = readChoice(fill.draft, SPAR_MATERIAL) !== "none";
  if (hasBody(fill.draft))
    fill.choose(
      WING_HOLD,
      foam && tube ? "tubes" : "frames",
      foam && tube
        ? "As on foam aircraft such as the HeeWing T2 Cruza and Skywalker X8"
        : `Leaves the body clear for equipment, ${RAYMER} section 8.3.2`
    );
  if (!hasBooms(fill.draft)) return;
  fill.choose(
    WING_PARTS,
    "two",
    "Shorter to carry and to make. Check your transport case and mould or printer size"
  );
  const whole = readChoice(fill.draft, WING_PARTS) === "one";
  const tandem = isTandem(fill.draft);
  let mountBasis = `A joint piece holds both parts, the spar and the boom, ${KEANE} section 17.4.1`;
  if (whole) mountBasis = "Leaves a wing in one part whole";
  if (tandem)
    mountBasis = "The boom is too thick to run through the two short chords";
  fill.choose(BOOM_MOUNT, whole || tandem ? "under" : "between", mountBasis);
}

/**
 * The booms of a tandem bend between the wings as well as past them, so their
 * tube follows from where the motors stand and not from a published drone.
 */
function startTandemBooms(fill: Filler, entered: Draft, result: Evaluation) {
  if (!isTandem(fill.draft) || !hasLiftRotors(fill.draft)) return;
  const geometry = geometryOf(fill.draft);
  const parts = equipment(fill.draft, geometry, result).map((part) => ({
    ...part,
    provisional: false,
  }));
  const [best] = suggestBooms(
    parts,
    geometry.wing,
    geometry.thickness,
    frontWingOf(geometry)
  );
  if (!best) return;
  const entries: Record<string, string> = boomEntries(best.tube);
  for (const field of BOOM_FIELDS) {
    const value = entries[field.id];
    fill.starts.push({
      field,
      value,
      basis: "Lightest tube on sale that holds these motors within the limits",
    });
    if (entered.choices[field.id] === undefined)
      fill.draft = writeChoices(fill.draft, { [field.id]: value });
  }
}

/** The section depth at the lift motors is known only after sizing. */
function fitLiftBooms(fill: Filler, entered: Draft, result: Evaluation) {
  if (!hasLiftRotors(fill.draft) || entered.choices[BOOM_MOUNT.id] !== undefined ||
      readChoice(fill.draft, BOOM_MOUNT) !== "between") return;

  const clearsWing = (candidate: Draft) => {
    const geometry = geometryOf(candidate);
    const parts = equipment(candidate, geometry, result);
    return wingClashes(candidate, geometry, parts).length === 0;
  };
  if (clearsWing(fill.draft)) return;
  const under = writeChoices(fill.draft, { [BOOM_MOUNT.id]: "under" });
  if (clearsWing(under)) {
    fill.draft = under;
  } else {
    if (entered.choices[WING_PARTS.id] !== undefined) return;
    const whole = writeChoices(under, { [WING_PARTS.id]: "one" });
    if (!clearsWing(whole)) return;
    fill.draft = whole;
    fill.starts.push({
      field: WING_PARTS, value: "one",
      basis: "Leaves room for the boom where a wing joint would interfere",
    });
  }
  fill.starts.push({
    field: BOOM_MOUNT, value: "under",
    basis: "Clears the wing and its spar at the suggested motor positions",
  });
}

function startLandingGear(fill: Filler) {
  if (!hasLiftRotors(fill.draft)) return;
  const petrol = isPetrol(fill.draft);
  fill.choose(
    GEAR,
    petrol ? "legs" : "studs",
    petrol
      ? "The engine runs on the ground with its propeller turning"
      : "The cruise motor stays off on the ground"
  );
  fill.put(
    TOUCHDOWN,
    1.5,
    `A hard landing, ${RAYMER} section 11.4, and ArduPilot's default descent speed above 6 m`
  );
  fill.usual(LEG_ANGLE);
  fill.usual(LEG_WIDTH);
  fill.choose(
    LEG_MATERIAL,
    "carbon",
    "Takes a harder landing than aluminium for its mass"
  );
}

function startLiftTilt(fill: Filler) {
  if (!hasLiftRotors(fill.draft)) return;
  fill.choose(LIFT_TILT, "inward", "The usual way for a QuadPlane, ArduPilot");
  fill.usual(LIFT_TILT_ANGLE);
}

function startRibs(fill: Filler) {
  const { spanM, wing } = geometryOf(fill.draft);
  if (!spanM || !wing) return;
  const foam = coveringOf(fill.draft.choices[MATERIAL_ID]) === "foam";
  const cut = `${KEANE} section 14.1`;
  fill.choose(
    RIB_MATERIAL,
    foam ? "nylon" : "birch",
    foam ? `As in ${KEANE} section 3.4` : `Laser-cut ribs, as in ${cut}`
  );
  if (foam) {
    const basis = `Four or five ribs in each half of a foam wing, ${KEANE} section 3.4`;
    const gap = threeFigures((spanM / 2 / 4) * 1000);
    fill.put(RIB_GAP_BODY, gap, basis);
    fill.put(RIB_GAP_TIP, gap, basis);
  } else {
    const { count, gapMm } = ribCount(wing);
    const basis = `INT(span ÷ mean chord) + 1 gives ${count} ribs in each half, Gudmundsson section 6.5`;
    const gap = threeFigures(gapMm);
    fill.put(RIB_GAP_BODY, gap, basis);
    fill.put(RIB_GAP_TIP, gap, basis);
  }
  fill.usual(RIB_THICKNESS);
}

/** What the calculations use for each optional entry while it is blank. */
function optionalStarts(draft: Draft, starts: Starts): Start[] {
  const { preview } = starts;
  const drawn = geometryOf(preview);
  const [inner, outer] = aileronSpan(
    preview,
    drawn,
    equipment(draft, drawn, null, false, preview, roughMasses(starts))
  );
  const placed: Partial<Record<string, number>> = {
    [AILERON_INNER_PCT.id]: inner,
    [AILERON_OUTER_PCT.id]: outer,
  };
  return fieldsOf(preview).flatMap((field) => {
    if (field.kind !== "number" || !field.optional) return [];
    const usual = usualOf(field, preview);
    if (!usual) return [];
    const value = placed[field.id] ?? usual.value;
    return {
      field,
      value: toText(value),
      basis:
        value === usual.value
          ? usual.basis
          : "Moved clear of the lift booms",
    };
  });
}

/** Battery or fuel share of the mass when the flight cannot be worked out yet. */
const BATTERY_SHARE = 0.2;
const MASS_ROUNDS = 12;
const MASS_TOLERANCE = 1e-3;

/** Loaded mass for the usual shares, from Gundlach Example 3.2. */
function roughMass(draft: Draft): number {
  const share = (field: NumberField, otherwise: number) => {
    const reading = readNumber(draft, field);
    return (reading.status === "ok" ? reading.value : otherwise) / 100;
  };
  const avionics = readNumber(draft, AVIONICS_MASS);
  const fixed =
    (payloadPlan(draft).heaviestKg ?? 0) +
    (avionics.status === "ok" ? avionics.value : 1.3);
  const free =
    1 -
    BATTERY_SHARE -
    share(STRUCTURE_SHARE, 25) -
    share(SUBSYSTEMS_SHARE, 5) -
    share(PROPULSION_SHARE, 10);
  return Math.max(fixed, 0.1) / Math.max(free, 0.1);
}

/** Trial motor mass and hover energy belong to the preview alone. */
function trialLift(shape: Filler, draft: Draft, massKg: number) {
  if (
    !hasLiftRotors(draft) ||
    isPetrol(draft) ||
    draft.choices[LIFT_ID] !== undefined ||
    draft.locked.includes(LIFT_ID)
  )
    return;
  const kit = selectedHardware(draft);
  const tilts = tiltsFront(draft);
  if (tilts && !kit) return;
  const candidate = drawnLift(kit, massKg, tilts, rotorCount(draft));
  if (!candidate) return;
  shape.draft = writeChoices(shape.draft, { [LIFT_ID]: candidate.id });
  if (draft.choices[HOVER_FM.id] !== undefined) return;
  const merit = Math.round(100 * benchFigureOfMerit(candidate));
  shape.draft = writeChoices(shape.draft, { [HOVER_FM.id]: String(merit) });
  shape.choose(
    HOVER_FM,
    String(merit),
    `Estimated from ${candidate.name}, Gundlach Eq. 8.10`
  );
}

/**
 * An estimate for every entry in use that has a published source. Entries already made are
 * read, never replaced, so each estimate fits around them. The wing and the
 * mass depend on one another and are repeated until the mass settles.
 */
export function startsOf(draft: Draft): Starts {
  const mission = new Filler(draft);
  if (readChoice(mission.draft, PROFILE)) {
    startRange(mission);
    startAltitude(mission);
    startTime(mission);
  }
  startPayload(mission);
  startFlight(mission);
  startWingJoints(mission);
  startLandingGear(mission);
  startLiftTilt(mission);
  mission.put(REACH, 20, `The usual study range in ${RAYMER} chapter 19`);
  mission.choose(METHOD, "evolution", "Finds better designs in the same tries");

  let massKg = roughMass(mission.draft);
  let shape = new Filler(mission.draft);
  let solved = false;
  let missionStatus: Starts["missionStatus"] = "blocked";
  let missionMessage: string | undefined;
  let missionIssues: Starts["missionIssues"] = [
    { step: LAYOUT.step, message: LAYOUT.label },
  ];
  if (readChoice(mission.draft, LAYOUT)) {
    for (let round = 0; round < MASS_ROUNDS; round += 1) {
      shape = new Filler(mission.draft);
      trialLift(shape, draft, massKg);
      startShape(shape, massKg);
      startRibs(shape);
      const result = evaluate(shape.draft);
      missionStatus = result.status;
      missionIssues =
        result.status === "blocked"
          ? [
              ...result.missing.map(({ step, label }) => ({
                step,
                message: label,
              })),
              ...result.conflicts,
            ]
          : [];
      missionMessage = result.status === "failed" ? result.message : undefined;

      if (result.status !== "ok") break;
      const change = Math.abs(result.loadedKg / massKg - 1);
      massKg = result.loadedKg;
      if (change < MASS_TOLERANCE) {
        solved = true;
        startTandemBooms(shape, draft, result);
        fitLiftBooms(shape, draft, result);
        break;
      }
      missionStatus = "not-converged";
    }
  }

  const used = new Set(
    [...fieldsOf(shape.draft), REACH, METHOD].map(({ id }) => id)
  );
  const starts = [...mission.starts, ...shape.starts].filter(({ field }) =>
    used.has(field.id)
  );
  const found: Starts = {
    byId: new Map(starts.map((start) => [start.field.id, start])),
    preview: shape.draft,
    loadedKg: solved ? massKg : liftedMass(shape.draft),
    missionStatus,
    missionMessage,
    missionIssues,
  };
  optionalStarts(draft, found).forEach((start) =>
    found.byId.set(start.field.id, start)
  );
  return found;
}

/** Estimates standing in for entries nobody has made, on one step or on all. */
export const openStarts = (
  draft: Draft,
  { byId }: Starts,
  step?: string
): Start[] =>
  [...byId.values()].filter(
    ({ field }) =>
      draft.choices[field.id] === undefined &&
      (step === undefined || field.step === step)
  );

/** Enters estimates as the designer's own choices. */
export const confirmStarts = (draft: Draft, starts: Start[]): Draft =>
  writeChoices(
    draft,
    Object.fromEntries(starts.map(({ field, value }) => [field.id, value]))
  );

/** Power part masses to draw at, until the flight can be worked out. */
export function roughMasses({ preview, loadedKg }: Starts) {
  if (loadedKg === null) return {};
  const propulsion = readNumber(preview, PROPULSION_SHARE);
  return {
    Loaded: loadedKg,
    Battery: BATTERY_SHARE * loadedKg,
    Fuel: BATTERY_SHARE * loadedKg,
    ...(propulsion.status === "ok" && {
      Propulsion: (propulsion.value / 100) * loadedKg,
    }),
  };
}
