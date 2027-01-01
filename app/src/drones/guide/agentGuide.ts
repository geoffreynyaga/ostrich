import { z } from "zod";

import {
  ALTITUDE_UNIT,
  CEILING,
  CEILING_DATUM,
  CRUISE_ALTITUDES,
  CRUISE_DATUM,
  LAUNCH_ELEVATION,
} from "../model/altitudeFields";
import {
  CAMERA_FIELDS,
  LEAST_GAP,
  SIDE_LIMIT,
} from "../model/spatialFields";
import { CG_TARGET } from "../model/balanceLimits";
import { AIRFOIL, AIRFOIL_FORMAT } from "../model/airfoil";
import { BODY_SECTIONS, SECTIONS_FORMAT } from "../model/bodySections";
import { BOOM_FIELDS } from "../model/boom";
import { BOOM_WALL } from "../model/boomFields";
import { LIFT_TILT, LIFT_TILT_ANGLE } from "../model/liftTilt";
import { COMMERCIAL_AIRCRAFT } from "../model/commercialAircraft";
import { CONSTRAINT_FIELDS } from "../model/constraints";
import { CONTROLS_FIELDS, RUDDER_FIELDS } from "../model/controlFields";
import {
  COST_AIRFRAME,
  COST_ANNUAL_HOURS,
  COST_AVIONICS,
  COST_BATTERY,
  COST_BATTERY_CYCLES,
  COST_FUEL,
  COST_LIFE_YEARS,
  COST_LIFT,
  COST_MAINTENANCE_HR,
  COST_PAYLOAD,
  COST_PROPULSION,
} from "../model/cost";
import { DRAG_FIELDS } from "../model/dragBuildup";
import {
  ENGINE,
  ENGINE_INSTALL_KG,
  ENGINE_MOUNT,
  ENGINES,
  LIFT_BATTERY,
} from "../model/engine";
import { ENVELOPE_FIELDS } from "../model/envelope";
import {
  BLENDED_OUTLINE,
  BODY,
  BODY_SHAPE,
  BOOM_FIN,
  BOOM_SPACING,
  DIHEDRAL,
  FIN,
  FIN_BELOW,
  FOREPLANE,
  FRONT_WING,
  OUTLINE,
  ROOT_CHORD,
  SPAN,
  SWEEP,
  TAILPLANE,
  THICKNESS,
  TIP_CHORD,
  VTAIL,
  VTAIL_ANGLE,
  VTAIL_GAP,
  WING_BREAKS,
  WING_TIP,
  WINGLET,
} from "../model/designFields";
import { DESIGNS, type ExistingDesign } from "../model/designs";
import {
  ENERGY_FIELDS,
  HOVER_FM,
  HOVER_TIME_S,
  PACK_POWER,
  SURVEY_ENERGY_FIELDS,
  TRANSITION_TIME_S,
  VTOL_ENERGY_FIELDS,
} from "../model/energyFields";
import { OPTIONAL_PARTS } from "../model/equipment";
import { LAUNCH_SPEED, MAX_LIFT } from "../model/evidenceFields";
import { middleOf, type FieldSpec, type NumberField } from "../model/fields";
import { BATTERIES, HARDWARE } from "../model/hardware";
import {
  GEAR,
  GEAR_CLEARANCE,
  GEAR_FIELDS,
  LEG_ANGLE,
  LEG_MATERIAL,
  LEG_THICKNESS,
  LEG_WIDTH,
  PROPELLER_STOP,
  TOUCHDOWN,
} from "../model/landingGear";
import { LANDING, LAUNCH } from "../model/launchFields";
import {
  LAYOUT,
  LIFT,
  LIFT_BOOMS,
  LIFT_LAYOUT,
  LIFT_SIDE,
  MATERIAL_ID,
  TAIL,
} from "../model/layoutFields";
import { LIMITS, MASS_LIMIT } from "../model/limitFields";
import { MATERIALS } from "../model/materials";
import { LIFT_ID, LIFT_ROTORS_WHEN, LIFT_SYSTEMS } from "../model/liftSystem";
import { BRIEF_ID, PROFILE, ROLE } from "../model/missionFields";
import { OBJECTIVES, WEIGHT_MAX, weightId } from "../model/objectives";
import {
  COLLECTED_MASS,
  DELIVERED_MASS,
  ENVELOPE,
  MOUNT,
  PAYLOAD_EVENT,
  PAYLOAD_MASS,
} from "../model/payloadFields";
import { counts, DRIVE_PLACE } from "../model/powerSystem";
import { OUTBOUND_KM, PACK, RETURN_KM } from "../model/rangeFields";
import { commercialWing } from "../model/referenceAirframes";
import { exportStudy } from "../model/revisions";
import { METHOD, REACH, SEARCH_GROUPS, SEED } from "../model/searchFields";
import {
  BSFC_G_KWH,
  CONTROLLER_EFFICIENCY,
  MISSION_LOAD_FACTOR,
  MOTOR_EFFICIENCY,
  PROPULSION_SHARE,
  PROPULSION_TYPE,
  SIZING_FIELDS,
  SPECIFIC_ENERGY,
  STRUCTURE_MASS_MODE,
} from "../model/sizingFields";
import {
  RIB_GAP_BODY,
  RIB_GAP_TIP,
  RIB_MATERIAL,
  RIB_THICKNESS,
} from "../model/ribs";
import {
  LOAD_FACTOR,
  SPAR_MATERIAL,
  SPAR_OUTER,
  SPAR_PLY_0,
  SPAR_PLY_45,
  SPAR_SECTION,
  SPAR_WALL,
  SPAR_WIDTH,
} from "../model/spar";
import { createStudy } from "../model/study";
import {
  REQUIRED_TIME,
  STATION_TIME,
  TIME_MEASURE,
  TIME_UNIT,
} from "../model/timeFields";
import { BOOM_MOUNT, WING_HOLD, WING_PARTS } from "../model/wingFields";
import { FUSELAGES_PATH } from "./fuselageFile";

const designPath = (id: string) => `/agents/designs/${id}.json`;

const WRITTEN = new Date("2026-12-21T00:00:00Z");

/** One design as the file the app imports. */
export const designFile = ({ id, name, choices }: ExistingDesign): string =>
  `${JSON.stringify(
    exportStudy({ ...createStudy(name, choices, WRITTEN), id }),
    null,
    2
  )}\n`;

const ids = (surface: typeof FIN) =>
  [
    surface.span,
    surface.root,
    surface.tip,
    surface.sweep,
    surface.position,
    ...(surface.drop ? [surface.drop] : []),
    ...(surface.incidence ? [surface.incidence] : []),
  ].map(({ id }) => id);
const each = (keys: string[], when: string) =>
  Object.fromEntries(keys.map((key) => [key, when]));

const TO_SITE = "profile is return, station-return or one-way";
const BACK = "profile is return or station-return";
const STAYS = "profile is station-return or overhead";
const LOADED = "the aircraft carries a load at any point";
/** When a wing has each of its breaks, from the body outwards. */
const BROKEN = [
  "outline is cranked, three or four, or layout is bwb",
  "outline is three or four, or layout is bwb and blendedOutline is three or four",
  "outline is four, or layout is bwb and blendedOutline is four",
];
const NO_KIT = "hardwareId and engineId are left out";
const PETROL = `${PROPULSION_TYPE.id} is reciprocating`;
const ON_BODY = "tail is left out or body";
const ON_BOOMS = "tail is u, inverted-u, inverted-v or leaning";

/** What makes the app ask for an entry. Anything not here is always asked. */
export const WHEN: Record<string, string> = {
  [LANDING.id]: "launch is catapult, and then only net or parachute",
  [LIFT.id]: "launch is vtol",
  [TAIL.id]: "layout is conventional, and lift is not tail-sitter",
  [LIFT_BOOMS.id]: "launch is vtol and lift is separate",
  [LIFT_LAYOUT.id]: `${LIFT_ROTORS_WHEN}, with one boom per side and no tail on booms`,
  [LIFT_SIDE.id]: LIFT_ROTORS_WHEN,
  [OUTBOUND_KM.id]: TO_SITE,
  [RETURN_KM.id]: BACK,
  [PACK.id]: BACK,
  [CRUISE_ALTITUDES.outbound.id]: TO_SITE,
  [CRUISE_ALTITUDES.station.id]: STAYS,
  [CRUISE_ALTITUDES.return.id]: BACK,
  [STATION_TIME.id]: "profile is station-return and timeMeasure is not station",
  [DELIVERED_MASS.id]: "payloadEvent is deliver or exchange",
  [COLLECTED_MASS.id]: "payloadEvent is collect or exchange",
  ...each(
    [...Object.values(ENVELOPE), MOUNT].map(({ id }) => id),
    LOADED
  ),
  [OUTLINE.id]: "layout is not bwb",
  [BLENDED_OUTLINE.id]: "layout is bwb",
  ...each(
    Object.values(WINGLET).map(({ id }) => id),
    "wingTip is winglets"
  ),
  ...Object.assign(
    {},
    ...WING_BREAKS.map((entries, index) =>
      each(
        Object.values(entries).map(({ id }) => id),
        BROKEN[index]
      )
    )
  ),
  ...each(
    [
      BODY_SHAPE.id,
      ...Object.values(BODY).map(({ id }) => id),
      WING_HOLD.id,
    ],
    "layout is conventional, canard or tandem"
  ),
  [BODY_SECTIONS.id]: "bodyShape is sections",
  ...each(
    ids(FIN),
    `layout is canard, or layout is conventional and ${ON_BODY}`
  ),
  ...each(ids(TAILPLANE), `layout is conventional and ${ON_BODY}`),
  ...each([...ids(BOOM_FIN), FIN_BELOW.id], "tail is u or inverted-u"),
  ...each(
    [...ids(VTAIL), VTAIL_ANGLE.id],
    "tail is v, inverted-v or leaning"
  ),
  [VTAIL_GAP.id]: "tail is leaning",
  [VTAIL.span.id]: "tail is v",
  [BOOM_SPACING.id]: ON_BOOMS,
  ...each(ids(FOREPLANE), "layout is canard"),
  ...each(ids(FRONT_WING), "layout is tandem"),
  [PROPULSION_SHARE.id]: NO_KIT,
  ...each(
    [SPECIFIC_ENERGY.id, PACK_POWER.id],
    `hardwareId is left out, unless ${LIFT_BATTERY.id} names a battery`
  ),
  ...each(
    [
      ENGINE,
      ENGINE_INSTALL_KG,
      LIFT_BATTERY,
      BSFC_G_KWH,
      MISSION_LOAD_FACTOR,
      COST_FUEL,
    ].map(({ id }) => id),
    PETROL
  ),
  ...each(
    [CONTROLLER_EFFICIENCY.id, MOTOR_EFFICIENCY.id],
    `${PROPULSION_TYPE.id} is battery, or lift is separate`
  ),
  [ENGINE_MOUNT.id]: `the cruise motors or engine include one on the centreline, and ${PETROL} or tail is not body`,
  [DRIVE_PLACE.id]: `${ON_BOOMS}, motorCount is 2, ${PROPULSION_TYPE.id} is battery and lift is not tilt`,
  [LAUNCH_SPEED.id]: "launch is not vtol",
  ...each(
    [WING_PARTS, BOOM_MOUNT, ...BOOM_FIELDS].map(({ id }) => id),
    `${LIFT_ROTORS_WHEN}, or ${ON_BOOMS}`
  ),
  ...each([GEAR.id, GEAR_CLEARANCE.id], LIFT_ROTORS_WHEN),
  ...each([LIFT_TILT.id, LIFT_TILT_ANGLE.id], LIFT_ROTORS_WHEN),
  [PROPELLER_STOP.id]: `lift is separate, and ${PROPULSION_TYPE.id} is battery`,
  ...each(
    [TOUCHDOWN, LEG_ANGLE, LEG_WIDTH, LEG_THICKNESS, LEG_MATERIAL].map(
      ({ id }) => id
    ),
    `${LIFT_ROTORS_WHEN}, and ${GEAR.id} is legs`
  ),
  ...each(
    [SPAR_SECTION, SPAR_OUTER, SPAR_WALL, LOAD_FACTOR].map(({ id }) => id),
    "sparMaterial is not none"
  ),
  ...each(
    [RIB_GAP_BODY, RIB_GAP_TIP, RIB_THICKNESS].map(({ id }) => id),
    "ribMaterial is not none"
  ),
  ...each([HOVER_TIME_S.id, HOVER_FM.id, TRANSITION_TIME_S.id], "launch is vtol"),
  [COST_LIFT.id]: LIFT_ROTORS_WHEN,
  ...each(
    RUDDER_FIELDS.map(({ id }) => id),
    "layout is conventional, canard or tandem, and lift is not tail-sitter"
  ),
};

const ALL_COST_FIELDS = [
  COST_AIRFRAME,
  COST_PROPULSION,
  COST_LIFT,
  COST_AVIONICS,
  COST_PAYLOAD,
  COST_BATTERY,
  COST_BATTERY_CYCLES,
  COST_FUEL,
  COST_MAINTENANCE_HR,
  COST_ANNUAL_HOURS,
  COST_LIFE_YEARS,
];

const OPTIONAL = new Set([
  DRIVE_PLACE.id,
  PROPULSION_TYPE.id,
  ENGINE_MOUNT.id,
  LIFT_BATTERY.id,
  ALTITUDE_UNIT.id,
  TIME_UNIT.id,
  MASS_LIMIT.id,
  METHOD.id,
  REACH.id,
  SEED.id,
  ...SEARCH_GROUPS.map(({ id }) => id),
  ...CONTROLS_FIELDS.map(({ id }) => id),
  ...DRAG_FIELDS.map(({ id }) => id),
  ...CONSTRAINT_FIELDS.map(({ id }) => id),
  ...VTOL_ENERGY_FIELDS.map(({ id }) => id),
  ...SURVEY_ENERGY_FIELDS.map(({ id }) => id),
  ...ENVELOPE_FIELDS.map(({ id }) => id),
  ...ALL_COST_FIELDS.map(({ id }) => id),
]);

/** Wall thicknesses, which begin at the reference aircraft's published size. */
const WALLS: FieldSpec[] = [SPAR_WALL, BOOM_WALL];

/** The hard limits a number has to meet, read off the check the app runs. */
function limitsOf(field: NumberField): string {
  const json = z.toJSONSchema(field.schema) as Record<string, unknown>;
  const bound = (key: string) => {
    const value = json[key];
    return typeof value === "number" && Math.abs(value) < 1e9 ? value : null;
  };
  return [
    json.type === "integer" && "whole number",
    bound("exclusiveMinimum") !== null && `above ${bound("exclusiveMinimum")}`,
    bound("minimum") !== null && `${bound("minimum")} or more`,
    bound("exclusiveMaximum") !== null && `below ${bound("exclusiveMaximum")}`,
    bound("maximum") !== null && `up to ${bound("maximum")}`,
  ]
    .filter(Boolean)
    .join(", ");
}

interface Entry {
  id: string;
  /** Comment lines above the entry. */
  about: string[];
  /** Shown when the sample does not use this entry. */
  blank: string;
}

const needOf = (id: string) => {
  if (WHEN[id] && OPTIONAL.has(id)) return ` Optional, used when ${WHEN[id]}.`;
  if (WHEN[id]) return ` Needed when ${WHEN[id]}.`;
  return OPTIONAL.has(id) ? " Optional." : "";
};

function entryOf(field: FieldSpec): Entry {
  if (field.kind === "choice")
    return {
      id: field.id,
      about: [
        `${field.label}.${needOf(field.id)} ${field.hint}`,
        ...field.options.map(
          ({ value, label, note }) => `  ${value}: ${label}. ${note}.`
        ),
      ],
      blank: field.options.map(({ value }) => value).join(" | "),
    };
  if (field.kind === "sections")
    return {
      id: field.id,
      about: [
        `${field.label}.${needOf(field.id)} ${field.hint}`,
        `  ${SECTIONS_FORMAT}`,
      ],
      blank: "0 30 30 60 0; 20 100 100 50 0; 70 100 100 50 0; 100 20 20 60 20",
    };
  if (field.kind === "airfoil")
    return {
      id: field.id,
      about: [
        `${field.label}.${needOf(field.id)} ${field.hint}`,
        `  ${AIRFOIL_FORMAT}`,
      ],
      blank: "clark-y | 4412",
    };
  const unit = field.unit ? `, ${field.unit}` : "";
  const limits = limitsOf(field);
  const usual =
    typeof field.range === "object" && !WALLS.includes(field)
      ? middleOf(field.range)
      : undefined;
  const suggested = field.start ?? usual;
  return {
    id: field.id,
    about: [
      `${field.label}${unit}${limits ? ` (${limits})` : ""}.${needOf(field.id)} ${field.hint}`,
      ...(field.typical ? [`  Usual: ${field.typical}.`] : []),
      ...(suggested ? [`  The app suggests ${suggested}.`] : []),
      ...(field.cite ? [`  Source: ${field.cite}.`] : []),
    ],
    blank: field.unit || "number",
  };
}

const other = (id: string, about: string[], blank = ""): Entry => ({
  id,
  about,
  blank,
});

const surfaceFields = (surface: typeof FIN) => [
  surface.span,
  surface.root,
  surface.tip,
  surface.sweep,
  surface.position,
  ...(surface.drop ? [surface.drop] : []),
  ...(surface.incidence ? [surface.incidence] : []),
];

/** Every entry the app reads, in the order it is worth settling them. */
export const SECTIONS: { title: string; entries: Entry[] }[] = [
  {
    title:
      "Launch and layout. Settle these first, they decide what else is asked",
    entries: [
      ...[
        LAUNCH,
        LANDING,
        LAYOUT,
        TAIL,
        LIFT,
        LIFT_BOOMS,
        LIFT_LAYOUT,
        LIFT_SIDE,
      ].map(entryOf),
      other(
        "referenceAirframe",
        [
          "A real aircraft to size from. Optional. Its published figures become estimates for entries left out.",
          "  Use the id of a design listed under Existing designs, or mission to size from the mission alone.",
        ],
        "mission"
      ),
      other(
        MATERIAL_ID,
        [
          "What the airframe is made of, in a few words. Optional. It changes no result.",
          `  Such as ${MATERIALS.join(", ")}. It sets how the aircraft looks in 3D.`,
          "  To allow for a lighter or heavier airframe, change structureShare.",
        ],
        "text"
      ),
    ],
  },
  {
    title: "Mission",
    entries: [
      other(BRIEF_ID, [
        "The person's own words. Optional. Kept for reading, never calculated from.",
      ]),
      ...[ROLE, PROFILE, OUTBOUND_KM, RETURN_KM, PACK].map(entryOf),
      other("mapOrigin", [
        "Where the map starts, as JSON text with name, latitude and longitude. Optional. It changes no result.",
      ]),
    ],
  },
  {
    title: "Altitude, all in altitudeUnit",
    entries: [
      ALTITUDE_UNIT,
      LAUNCH_ELEVATION,
      CEILING,
      CEILING_DATUM,
      CRUISE_DATUM,
      ...Object.values(CRUISE_ALTITUDES),
    ].map(entryOf),
  },
  {
    title: "Time, all in timeUnit",
    entries: [TIME_UNIT, TIME_MEASURE, REQUIRED_TIME, STATION_TIME].map(
      entryOf
    ),
  },
  {
    title: "Payload",
    entries: [
      PAYLOAD_MASS,
      PAYLOAD_EVENT,
      DELIVERED_MASS,
      COLLECTED_MASS,
      ...Object.values(ENVELOPE),
      MOUNT,
    ].map(entryOf),
  },
  {
    title:
      "Shape. The app can suggest all of these, so leave out what is not known",
    entries: [
      OUTLINE,
      BLENDED_OUTLINE,
      SPAN,
      ROOT_CHORD,
      ...WING_BREAKS.flatMap(({ share, chord }) => [share, chord]),
      TIP_CHORD,
      SWEEP,
      ...WING_BREAKS.map(({ sweep }) => sweep),
      DIHEDRAL,
      ...WING_BREAKS.map(({ dihedral }) => dihedral),
      WING_TIP,
      ...Object.values(WINGLET),
      AIRFOIL,
      THICKNESS,
      BODY_SHAPE,
      ...Object.values(BODY),
      BODY_SECTIONS,
      ...surfaceFields(TAILPLANE),
      ...surfaceFields(FOREPLANE),
      ...surfaceFields(FRONT_WING),
      ...surfaceFields(FIN),
      BOOM_SPACING,
      ...surfaceFields(BOOM_FIN),
      FIN_BELOW,
      ...surfaceFields(VTAIL),
      VTAIL_ANGLE,
      VTAIL_GAP,
    ].map(entryOf),
  },
  {
    title: "Motors, battery and equipment",
    entries: [
      other(
        "motorCount",
        [
          `Motors used in cruise: ${counts.join(", ")}. Optional, taken as 2, or as 1 when ${ON_BOOMS}. One goes on the body, at the end that ${ENGINE_MOUNT.id} names, and two or more along the wing. A pair can go on the ends of the tail booms, which ${DRIVE_PLACE.id} sets. Leave it out when lift is tilt, where the front pair tilts forward and is the motor of hardwareId.`,
        ],
        counts.join(" | ")
      ),
      entryOf(DRIVE_PLACE),
      other(
        "hardwareId",
        [
          "Matched motor, propeller, controller and battery, from the table under Power systems.",
          `  Ignored when ${PETROL}.`,
          "  Leave out to size the battery from its specific energy instead.",
        ],
        "id"
      ),
      entryOf({
        ...PROPULSION_TYPE,
        label: "Cruise power",
        options: PROPULSION_TYPE.options.map((option) =>
          option.value === "reciprocating"
            ? { ...option, note: "One petrol engine, named in engineId" }
            : option
        ),
      }),
      other(
        ENGINE.id,
        [
          `Petrol engine that turns the cruise propeller, from the table under Petrol engines. Needed when ${PETROL}.`,
          "  Lift rotors stay electric, so lift cannot be tilt.",
        ],
        "id"
      ),
      ...[ENGINE_INSTALL_KG, BSFC_G_KWH, ENGINE_MOUNT].map(entryOf),
      other(
        LIFT_BATTERY.id,
        [
          `Battery for the lift rotors and electronics when ${PETROL}, from the table under Batteries. Optional.`,
          "  Leave out to size it from its specific energy instead.",
        ],
        "id"
      ),
      other(
        LIFT_ID,
        [
          "Motor, propeller and controller of each rotor that only lifts, from the table under Lift motors.",
          `  Needed when ${LIFT_ROTORS_WHEN}. Separate lift uses four or eight rotors. Tilt uses this set for the rear two. Its voltage has to match the battery.`,
        ],
        "id"
      ),
      ...[WING_HOLD, WING_PARTS, BOOM_MOUNT].map(entryOf),
      ...BOOM_FIELDS.map(entryOf),
      ...[LIFT_TILT, LIFT_TILT_ANGLE].map(entryOf),
      ...GEAR_FIELDS.map(entryOf),
      ...[
        SPAR_MATERIAL,
        SPAR_SECTION,
        SPAR_OUTER,
        SPAR_WALL,
        SPAR_WIDTH,
        SPAR_PLY_0,
        SPAR_PLY_45,
        LOAD_FACTOR,
        STRUCTURE_MASS_MODE,
      ].map(entryOf),
      ...[RIB_MATERIAL, RIB_GAP_BODY, RIB_GAP_TIP, RIB_THICKNESS].map(entryOf),
      other(
        "payloadShape",
        ["How the load is drawn: cargo or camera. Optional, taken as cargo."],
        "cargo | camera"
      ),
      ...Object.entries(OPTIONAL_PARTS).map(([id, label]) =>
        other(`equipment.${id}.fitted`, [`${label}. Optional.`], "yes")
      ),
      other("equipment.battery.x", [
        "Position of a part's centre in mm, from the leading edge of the wing root: x backwards, y to the right, z up.",
        "  The same three entries exist for battery, payload, computer, gps, receiver, companion, powerboard, systems,",
        "  structure, left and right (the servos), motor0 to motor3, esc0 to esc3 and lift0 to lift3. Two booms per side add lift4 to lift7.",
        "  With a petrol engine there is engine and fuel in place of motor0 to motor3 and esc0 to esc3.",
        "  With lift tilt they are tilt0, tilt1, tiltEsc0, tiltEsc1, lift1 and lift3.",
        "  Parts inside a body have no z. They stand on its floor, and electronics placed over another part go on a printed rack above it.",
        "  The GPS has no z. It sits on top of the body, or of the wing without one.",
        "  A front lift motor has no y. It takes the y of the rear one on its boom: lift1 and lift5 on the left, lift3 and lift7 on the right.",
        "  With one boom per side and liftLayout x no lift motor has a y. It is half the front to rear spacing.",
        "  With a tail on booms the inner pair takes its spacing from the tail. It is half of boomSpacing.",
        "  The landing gear has only an x, in gearFront and gearRear. The rest follows from its height.",
        "  A load under the body is payloadBelly, and one under the wings is payloadLeft and payloadRight.",
        "  Leave them all out unless the person gave positions. The app suggests a layout to confirm.",
      ]),
      other(
        "equipment.computer.length",
        [
          "Size of a part in mm, with .width and .height, for computer, gps, receiver, companion, powerboard, left, right, engine and fuel (the tank).",
          "  Leave out to use a named reference product.",
        ],
        "mm"
      ),
      ...[LEAST_GAP, SIDE_LIMIT, ...CAMERA_FIELDS].map(entryOf),
      other(
        "equipment.battery.removal",
        [
          "Which way a part comes out of the aircraft: up, down, front or rear. Optional, for battery and each payload part.",
          "  Whatever is in its path is reported. Add .openingLength and .openingWidth in mm for a hatch in the top or bottom, or .openingWidth and .openingHeight for one in the front or rear.",
        ],
        "up | down | front | rear"
      ),
      other(
        "cgForwardMm",
        [
          "Foremost balance point allowed, mm behind the leading edge of the wing root. Optional.",
          "  Leave out for the limit the app works out. Set it only from a stability analysis. Never estimate it.",
        ],
        "mm"
      ),
      other(
        "cgAftMm",
        ["Rearmost balance point allowed, in the same way."],
        "mm"
      ),
      entryOf(CG_TARGET),
    ],
  },
  { title: "Control surfaces", entries: CONTROLS_FIELDS.map(entryOf) },
  {
    title: "Flight, mass and efficiency",
    entries: [...SIZING_FIELDS, MISSION_LOAD_FACTOR].map(entryOf),
  },
  { title: "Component drag", entries: DRAG_FIELDS.map(entryOf) },
  { title: "Performance constraints", entries: CONSTRAINT_FIELDS.map(entryOf) },
  {
    title: "Energy",
    entries: [
      ...ENERGY_FIELDS,
      ...VTOL_ENERGY_FIELDS,
      ...SURVEY_ENERGY_FIELDS,
    ].map(entryOf),
  },
  { title: "Flight envelope", entries: ENVELOPE_FIELDS.map(entryOf) },
  { title: "Evidence", entries: [MAX_LIFT, LAUNCH_SPEED].map(entryOf) },
  { title: "Cost", entries: ALL_COST_FIELDS.map(entryOf) },
  {
    title: "Limits, priorities and search",
    entries: [
      ...LIMITS.map(entryOf),
      ...OBJECTIVES.map((objective) =>
        other(
          weightId(objective),
          [
            `${objective.label}, 0 to ${WEIGHT_MAX}. Optional, taken as 0. ${objective.hint}`,
          ],
          `0 to ${WEIGHT_MAX}`
        )
      ),
      ...[METHOD, REACH, SEED, ...SEARCH_GROUPS].map(entryOf),
    ],
  },
];

/** Entries the app writes for itself, which a file should leave out. */
export const APP_WRITTEN = ["equipmentSetup"];

/** Every top-level key the app writes under `derived` when exporting a study JSON. */
export const DERIVED_FIELDS: [string, string][] = [
  [
    "note",
    "States that `derived` is output only and ignored when the file is imported.",
  ],
  [
    "units",
    "Metres and degrees, except where a name ends in `Mm` or a value carries its own unit.",
  ],
  [
    "axes",
    "Origin at the wing root leading edge; X points aft, Y right and Z up.",
  ],
  [
    "terms",
    "Short definitions for `stations`, `sections`, `ribs`, `controls`, `parts` and `airfoils`.",
  ],
  [
    "estimates",
    "Unconfirmed values used to draw the aircraft (`id`, `label`, `value`, `unit`, `basis`).",
  ],
  [
    "geometry",
    "Planform geometry of the wing, body, tail surfaces and any winglets, plus `mac`, `areaM2`, `spanM`, `wettedM2` and `thickness`.",
  ],
  [
    "airfoils",
    "Airfoil section `coordinates` as `[x, z]` chord fractions (upper surface then lower), scaled to thickness.",
  ],
  [
    "body",
    "Body `sectionShape`, `interpolation`, `noseEnd`, `tailEnd`, `volumeM3`, `wettedM2`, `sections` and 40 interpolated `cuts` in mm, and `tailBoom` (or `null`).",
  ],
  [
    "wing",
    "`rootLeadingEdgeMm`, `mount` (`high`, `mid` or `low`), `bodySideYMm`, `exposedAreaM2`, `centreSection`, `quarterChordXMm`, `incidenceDeg`, `twistDeg` and `tipShape`.",
  ],
  [
    "tailplane",
    "Tailplane `rootLeadingEdgeMm`, `rootZMm`, `thicknessShare`, `thicknessMm`, `incidenceDeg`, `twistDeg`, `dihedralDeg` and `tipShape` (or `null`).",
  ],
  [
    "foreplane",
    "Present on canard layouts with the same fields as `tailplane`.",
  ],
  [
    "frontWing",
    "Present on tandem layouts with the same fields as `tailplane`. `wing` is then the rear wing.",
  ],
  [
    "fin",
    "Fin `rootLeadingEdgeMm`, `baseZMm`, `tipZMm`, `footZMm`, `thicknessShare`, `thicknessMm`, `tipShape` and `basis` (or `null`).",
  ],
  [
    "spar",
    "Wing spar `rightHalf` points in m from its start to the tip, with one more where the dihedral changes, `outerMm`, `wallMm`, `material`, `largestFitMm` and `kg` for both halves (or `null`).",
  ],
  [
    "ribs",
    "Wing ribs: `formula`, `eachSideY`, `thicknessMm`, `material`, `outline`, `skinAllowanceMm`, `sparHoleMm`, `sparHoleClearanceMm`, `kg` and `boomRibIndexes` (or `null`).",
  ],
  [
    "frontSpar",
    "Present on tandem layouts, for the front wing, with the same fields as `spar`.",
  ],
  [
    "frontRibs",
    "Present on tandem layouts, for the front wing, with the same fields as `ribs`.",
  ],
  [
    "tailRibs",
    "Rib sets for the tailplane, foreplane and fin (`on`, `bothSides`, `places`, `thicknessMm`, `material`, `formula`, `estimated`).",
  ],
  [
    "controls",
    "`surfaces` (each control surface in neutral with `id`, `on`, `bothSides`, span/chord/hinge/deflection geometry and `estimated`) and `noRudder`.",
  ],
  [
    "booms",
    "Lift booms: `from`, `to`, `outerMm`, `wallMm`, `material`, `lengthMm`, `fromCentrelineMm`, `fromBodySideMm`, `throughWing`, `throughFrontWing` on tandem layouts, `overhangMm` and `kg`.",
  ],
  [
    "landingGear",
    "VTOL landing gear: `type`, `groundZMm`, `bellyZMm`, `lowestPoint`, `lowestZMm`, `propellerZMm`, `propellerTurnsOnGround`, `clearanceMm`, `bendMm`, `kg` and `pairs` with `heightMm`, `topHalfWidthMm`, `footHalfWidthMm`, `plate` and `load` (or `null`).",
  ],
  [
    "parts",
    "Equipment items with `at`, `sizeMm`, `propDiameterMm`, `propPitchMm`, `prop` disc plane/position/side, `pusher`, `tilts`, shape fields, `kg`, `kgBasis`, `kgIncludes`, catalogue product/electrical fields, `estimated` and `basis`.",
  ],
  [
    "products",
    "Chosen catalogue `name` and `maker` for cruise propulsion, `battery`, and lift propulsion when lift rotors are fitted (or `null` when not chosen).",
  ],
  [
    "mounts",
    "`cruiseMotor.offsetFromNoseCentreMm` `[y, z]` for a nose-mounted tractor motor, or `null`.",
  ],
  [
    "clearancesMm",
    "`liftPropeller` minimum horizontal clearances to `wing`, `body` and `tail`, and to `frontWing` on tandem layouts (or `null`).",
  ],
  [
    "conflicts",
    "Geometric intersections between structural tubes (`between` and `at`).",
  ],
  [
    "extents",
    "Outer bounding boxes in m for the whole aircraft (`min`, `max`) and the airframe alone (`airframeMin`, `airframeMax`).",
  ],
  ["material", "Airframe material label from `choices.material` (or `null`)."],
  [
    "materialSetsMass",
    "Always `false`; airframe mass comes from `structureShare`, not the material label.",
  ],
  [
    "materials",
    "Structural material properties used by the spar, booms, ribs and landing gear (`label`, `densityKgM3`, `modulusGpa`, `strengthMpa`, `source`).",
  ],
  [
    "massKg",
    "`takeoff`, `landing`, `groups` breakdown, `structureKnownKg` and `structureLeftKg` (or `null` before the study evaluates).",
  ],
  [
    "balance",
    "`cgMm` (`launch` and `landing`), `cgLimitsMm`, `neutralPointXMm`, `staticMarginPct` (`launch` and `landing`) and `tailVolume` (`horizontal` and `vertical`).",
  ],
  [
    "inertiaKgM2",
    "Moments and product of inertia about the launch CG: `roll`, `pitch`, `yaw` and `rollYaw` (or `null`).",
  ],
  [
    "diagnostics",
    "Machine-readable engineering rules report (`schemaVersion`, `missionVerdict`, `canClaimMissionPass`, `counts`, `blockingRuleIds`, `rules` with measurements, severity and provenance, and `summaries`).",
  ],
  [
    "notModelled",
    "List of airframe, hardware and installation details the app does not model yet.",
  ],
];

const SAMPLE = DESIGNS[0];

function annotated(): string {
  const lines = SECTIONS.flatMap(({ title, entries }) => [
    "",
    `        // ----- ${title} -----`,
    ...entries.flatMap(({ id, about, blank }) => {
      const value = SAMPLE.choices[id];
      return [
        ...about.map((line) => `        // ${line}`),
        value === undefined
          ? `        // "${id}": "${blank}",`
          : `        "${id}": ${JSON.stringify(value)},`,
      ];
    }),
  ]);
  return `{
  "format": "ostrich-drone-study",
  "study": {
    "schema": 1,
    // Any text no other study uses, such as a new UUID. See rule 5.
    "id": "replace-with-a-new-uuid",
    // 1 to 80 characters, shown in the list of studies.
    "name": "${SAMPLE.name}",
    "createdAt": "${WRITTEN.toISOString()}",
    "updatedAt": "${WRITTEN.toISOString()}",
    "version": 0,
    "draft": {
      "choices": {${lines.join("\n")}
      },
      // Ids of entries in choices that you suggested and the person has not agreed to. See rule 3.
      "provisional": [],
      // Ids of entries the app must not change.
      "locked": [],
      "parent": null
    },
    // Saved versions. Each carries a checksum, so leave this empty and let the app fill it.
    "revisions": [],
    "pins": []
  }
}`;
}

const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
const table = (heads: string[], rows: (string | number)[][]) =>
  [row(heads), row(heads.map(() => "---")), ...rows.map(row)].join("\n");

const span = (values: number[], decimals: number) =>
  `${Math.min(...values).toFixed(decimals)} to ${Math.max(...values).toFixed(decimals)}`;

function rulesOfThumb(): string {
  const vtol = COMMERCIAL_AIRCRAFT.filter(
    ({ lift, wingAreaM2 }) => lift === "separate" && wingAreaM2
  );
  const stalls = COMMERCIAL_AIRCRAFT.filter(
    ({ lift, stallMps, cruiseMps }) =>
      lift === "separate" && stallMps && cruiseMps
  );
  const lengths = COMMERCIAL_AIRCRAFT.filter(
    ({ lift, lengthM }) => lift === "separate" && lengthM
  );
  const empties = COMMERCIAL_AIRCRAFT.filter(({ emptyKg }) => emptyKg);
  const loads = COMMERCIAL_AIRCRAFT.filter(
    ({ lift, payloadKg }) => lift === "separate" && payloadKg
  );
  return table(
    ["Figure", "Range", "From"],
    [
      [
        "Takeoff mass over wing area, kg/m^2",
        span(
          vtol.map((a) => a.takeoffKg / a.wingAreaM2!),
          0
        ),
        `${vtol.length} with a published wing area`,
      ],
      [
        "Aspect ratio, span^2 over wing area",
        span(
          vtol.map((a) => a.spanM ** 2 / a.wingAreaM2!),
          1
        ),
        `${vtol.length} with a published wing area`,
      ],
      [
        "Overall length over span",
        span(
          lengths.map((a) => a.lengthM! / a.spanM),
          2
        ),
        `${lengths.length} aircraft`,
      ],
      [
        "Slowest cruise over stall speed",
        span(
          stalls.map((a) => a.cruiseMps![0] / a.stallMps!),
          2
        ),
        `${stalls.length} with both speeds`,
      ],
      [
        "Heaviest payload, % of takeoff mass",
        span(
          loads.map((a) => (100 * a.payloadKg!) / a.takeoffKg),
          0
        ),
        `${loads.length} with a payload that excludes the battery`,
      ],
      [
        "Mass without battery or load, % of takeoff mass",
        span(
          empties.map((a) => (100 * a.emptyKg!) / a.takeoffKg),
          0
        ),
        `${empties.length} with a published empty mass`,
      ],
    ]
  );
}

const NOT_PUBLISHED = "-";

const aircraft = () =>
  table(
    [
      "referenceAirframe",
      "Aircraft",
      "Launch, layout, lift",
      "Span m",
      "Length m",
      "Wing area m^2",
      "Takeoff kg",
      "Payload kg",
      "Cruise m/s",
      "Stall m/s",
      "Endurance",
      "Material",
    ],
    COMMERCIAL_AIRCRAFT.map((a) => [
      a.id,
      `[${a.name}](${a.url})${a.engine ? ", engine in cruise" : ""}`,
      [a.launch, a.layout, a.lift].filter(Boolean).join(", "),
      a.spanM,
      a.lengthM ?? NOT_PUBLISHED,
      a.wingAreaM2 ?? `${commercialWing(a).areaM2.toFixed(2)} estimated`,
      a.takeoffKg,
      a.payloadKg ?? NOT_PUBLISHED,
      a.cruiseMps ? [...new Set(a.cruiseMps)].join(" to ") : NOT_PUBLISHED,
      a.stallMps ?? NOT_PUBLISHED,
      a.endurance ?? NOT_PUBLISHED,
      a.material ?? NOT_PUBLISHED,
    ])
  );

const PLAIN: [RegExp, string][] = [
  [/°/g, "degrees"],
  [/±/g, "+/- "],
  [/×/g, "x"],
  [/÷/g, "/"],
  [/²/g, "^2"],
  [/³/g, "^3"],
  [/[·–—−]/g, "-"],
  [/§/g, "section "],
  [/φ/g, "phi"],
  [/ó/g, "o"],
];

/** Some servers send this file without naming its encoding, so keep to ASCII. */
const plain = (text: string) =>
  PLAIN.reduce((result, [from, to]) => result.replace(from, to), text);

const complete = DESIGNS.slice(0, 3);
const DESIGN_LINKS = table(
  ["File", "Design", "What it holds"],
  DESIGNS.map(({ id, name, figures }, index) => [
    `[${id}.json](${designPath(id)})`,
    name,
    index < complete.length ? `Complete study. ${figures}` : figures,
  ])
);

/** The guide an agent reads before it writes a study file. */
export const agentGuide = (): string =>
  plain(`# How to write a drone study file for Ostrich

Ostrich is a browser app for the early design of a fixed-wing or VTOL drone. A study is one JSON file. You write the file, a person imports it, and the app does the calculations and draws the aircraft. There is no API and nothing to log in to. Studies stay in the person's browser.

Links here are relative to the site that served this file.

## Steps

1. Ask the person for the mission: what it carries, how far, how long, how high, and how it launches and lands.
2. Pick the closest file under [Existing designs](#existing-designs), or start from the [annotated file](#annotated-file).
3. Change its entries. Follow the rules below.
4. Save it as a .json file without comments and give it to the person.
5. The person opens /drones on this site and drops the file anywhere on the page. It opens on the 3D design.
6. Steps with something missing or wrong are marked in red. Ask the person what they show, correct the file, and give it a new id.

## Rules

1. Every value in choices is text, including numbers: "15", not 15. Use the unit in the comment. Leave out thousands separators and units.
2. Leave out what you do not know. The app marks a missing entry in yellow, or suggests a value with its source and labels it an estimate. Both are better than a guess.
3. If you suggest a value yourself, put it in choices and put its id in provisional. The app shows it as an estimate and calculates nothing from it until the person confirms it. Tell the person where each one came from.
4. Never put a calculated result in the file. Mass, wing area, energy and balance are worked out by the app and have no entry.
5. Give every file a new id. If the browser already holds a study with that id, the import keeps the person's own entries and ignores yours.
6. Spell ids and options exactly as shown. An unknown id is ignored without a message, and an unknown option counts as not chosen.
7. Leave revisions and pins empty and parent null. A saved version whose checksum does not match makes the app refuse the whole file.

## What the app does not work out

- Jet fuel. Energy covers batteries and petrol engines only.
- Energy used in the change between hover and forward flight. A VTOL needs more battery than the result shows.
- Materials. The material entry is a label. Structure is a share of takeoff mass, so a foam or carbon airframe differs only in the structureShare you give it.
- Hover layouts other than four rotors or eight separate lift rotors.
- Stability of the whole aircraft. The static margin counts the wing and tail alone, and the balance limits are worked out from the same two surfaces unless the person gives their own.

## Smallest useful file

The app opens this on Design with a full set of suggested dimensions to confirm.

\`\`\`json
${JSON.stringify(
  exportStudy({
    ...createStudy(
      "Hand-launched mapper",
      {
        launch: "hand",
        layout: "conventional",
        role: "survey",
        profile: "overhead",
        payloadMass: "0.45",
      },
      WRITTEN
    ),
    id: "replace-with-a-new-uuid",
  }),
  null,
  2
)}
\`\`\`

## Annotated file

Every entry the app reads, with what it is, its unit, its limits and when it is needed. Values are from the ${SAMPLE.name} design. An entry that design does not use is commented out. JSON has no comments, so remove them all before saving.

\`\`\`jsonc
${annotated()}
\`\`\`

## Exported file

When a person exports a study from Ostrich, the JSON file includes a top-level \`derived\` object beside \`format\` and \`study\`. It holds the drawn airframe, equipment layout, structural sizes, mass breakdown, balance and inertia worked out from \`study\` at export time. It is output only: Ostrich ignores \`derived\` when importing a file, so do not write it by hand.

\`derived\` is \`null\` until \`layout\`, wing geometry and \`thickness\` are resolved. Values are in metres and degrees unless a field name ends in \`Mm\` or carries its own unit. Coordinates use the wing root leading edge as the origin, with X aft, Y right and Z up. Any figure the person has not confirmed is listed in \`derived.estimates\` or named in \`estimated\` on a part or control surface.

${table(["Field", "What it holds"], DERIVED_FIELDS)}

## Existing designs

Each file imports as it is. The person can also pick one in the app at /drones/create, under Start from. The first ${complete.length} are complete studies with every entry filled in. The rest name a real aircraft in referenceAirframe, and the app fills in its published figures as PROVISIONAL.

${DESIGN_LINKS}

## Fuselages

[fuselages.json](${FUSELAGES_PATH}) holds the bodies of real drones: length, width and height, and the width, height, corner radius and place of each cross-section in millimetres. Each says whether its sizes are published or read from pictures. Nearly all are boxes with rounded corners, not tubes.

To draw a body, pick the aircraft closest in layout and size. Set bodyShape to sections and copy its bodySections. Then set bodyLength, bodyWidth and bodyHeight for the new design. The cross-sections are shares of those three, so the outline stretches to fit.

## Published figures

Figures from the maker or seller linked in each row, for judging whether a new design is reasonable. An estimated wing area is worked out from the takeoff mass and stall speed where both are published, and otherwise from a usual aspect ratio. A dash means not published.

${aircraft()}

### Ranges across the VTOL aircraft with separate lift rotors

Use these to check a design. They are not limits.

${rulesOfThumb()}

## Power systems

For hardwareId. Thrust is on a test stand at full throttle, for one motor.

${table(
  [
    "hardwareId",
    "Motor, propeller and battery",
    "Battery V",
    "Battery Wh",
    "Battery kg",
    "Thrust kg",
  ],
  HARDWARE.map(({ id, name, battery, motor }) => [
    id,
    name,
    battery.volts,
    battery.wh.toFixed(0),
    battery.kg,
    (motor.testThrustG / 1000).toFixed(2),
  ])
)}

## Petrol engines

For ${ENGINE.id}. The weight covers the engine, exhaust and ignition. The makers do not publish fuel consumption, so ask the person for bsfcGKwh.

${table(
  [ENGINE.id, "Engine", "Rated W", "At rpm", "Weight kg", "Propellers, inch"],
  ENGINES.map(({ id, name, ratedW, rpm, kg, props }) => [
    id,
    name,
    Math.round(ratedW),
    rpm,
    kg,
    props,
  ])
)}

## Batteries

For ${LIFT_BATTERY.id}, with a petrol engine. The voltage has to match the lift motors.

${table(
  [LIFT_BATTERY.id, "Battery", "V", "Wh", "Weight kg"],
  BATTERIES.map(({ id, name, volts, wh, kg }) => [
    id,
    name,
    volts,
    wh.toFixed(0),
    kg,
  ])
)}

## Lift motors

For ${LIFT_ID}. Four are fitted, or eight with two booms per side. Together they have to lift more than the takeoff mass.

${table(
  [LIFT_ID, "Motor and propeller", "Rotors", "Battery V", "Thrust per rotor, kg"],
  LIFT_SYSTEMS.map(({ id, name, rotors, volts, test }) => [
    id,
    name,
    rotors ? `${rotors} only` : "4 or 8",
    volts,
    test.thrustKg.toFixed(2),
  ])
)}
`);
