import { z } from "zod";

import {
  readChoice,
  readNumber,
  type ChoiceField,
  type FieldSpec,
  type NumberField,
} from "./fields";
import {
  bodyWettedArea,
  bodyWidthAt,
  meanChord,
  sideArea,
  stationAt,
  stationsOf,
  trueSideArea,
  type BodyLine,
  type Station,
} from "./geometry";
import { equipmentSize } from "./equipmentSize";
import { selectedEngine } from "./engine";
import { pushes } from "./powerSystem";
import { wingAirfoil } from "./airfoil";
import { BODY_SECTIONS, readSections } from "./bodySections";
import { readBoom } from "./boomFields";
import { LAYOUT } from "./layoutFields";
import {
  isWing,
  perimeterOf,
  surfaceThickness,
  TAIL_AIRFOIL,
  TAIL_THICKNESS,
} from "./section";
import { featureAssembly, FEATURE_KEY } from "./features";
import type { Draft } from "./study";
import { isVee, onBooms, tailOf } from "./tail";
import { MM_PER_M } from "./tube";
import {
  BOOM_MOUNT,
  WING_HOLD,
  WING_PARTS,
  type BoomMount,
  type WingHold,
} from "./wingFields";
import { readSpar, sparAt, sparAxis } from "./spar";
import { sparStart } from "./wingRoot";
import { boomDrop, jointWidthMm } from "./wingTubes";

const number = (
  id: string,
  label: string,
  unit: string,
  schema: z.ZodType<number, number>,
  hint: string,
  advice: Pick<NumberField, "typical" | "cite"> = {}
): NumberField => ({
  id,
  kind: "number",
  label,
  unit,
  step: "design",
  schema,
  hint,
  ...advice,
});

const size = z.number().positive("Enter a size above zero.");
const angle = z
  .number()
  .gt(-90, "Keep the angle between -90 and 90.")
  .lt(90, "Keep the angle between -90 and 90.");

export const SPAN = number(
  "span",
  "Span",
  "m",
  size,
  "Tip to tip, measured flat as seen from above."
);
export const ROOT_CHORD = number(
  "rootChord",
  "Root chord",
  "m",
  size,
  "Wing depth from leading to trailing edge on the centreline, including any part hidden by the body."
);
export const TIP_CHORD = number(
  "tipChord",
  "Tip chord",
  "m",
  size,
  "Wing depth at the tip.",
  {
    typical:
      "0.4 to 0.5 of the root chord with little sweep, 0.2 to 0.3 when swept",
    cite: "Raymer, Aircraft Design, 6th ed., section 4.3, taper ratio",
  }
);
export const SWEEP = number(
  "sweep",
  "Leading-edge sweep",
  "°",
  angle,
  "Angle of the leading edge behind a line straight out from the side. Negative sweeps forward. With a break, this is the first panel."
);
export const DIHEDRAL = number(
  "dihedral",
  "Dihedral",
  "°",
  angle,
  "Upward tilt of each half from level. Negative droops the tips. With a break, this is the first panel.",
  {
    typical:
      "Unswept: 5 to 7 for a low wing, 0 to 2 for a high one. Swept: 3 to 7 low, -5 to -2 high",
    cite: "Raymer, Aircraft Design, 6th ed., Table 4.2",
  }
);
export const THICKNESS = number(
  "thickness",
  "Section thickness",
  "%",
  z
    .number()
    .positive("Enter a thickness above zero.")
    .lt(100, "Thickness is a share of the chord, so it stays under 100."),
  "Greatest thickness of the wing airfoil as a share of its chord. The wing airfoil is made thicker or thinner to match and keeps its camber. A tandem layout has it on both wings. The tailplane, foreplane, fin and winglets use a symmetric NACA 0012 section (12% thickness)."
);

const PANEL_COUNTS = [
  { value: "straight", label: "One panel a side", note: "Root to tip" },
  { value: "cranked", label: "Two panels a side", note: "With a break" },
  { value: "three", label: "Three panels a side", note: "With two breaks" },
  { value: "four", label: "Four panels a side", note: "With three breaks" },
];
export const OUTLINE: ChoiceField = {
  id: "outline",
  kind: "choice",
  label: "Wing outline",
  step: "design",
  hint: "Each panel of a half has a taper, sweep and dihedral of its own. A break is where one panel meets the next.",
  options: PANEL_COUNTS,
};
/** A blended wing body always has a break, at the edge of its centre body. */
export const BLENDED_OUTLINE: ChoiceField = {
  ...OUTLINE,
  id: "blendedOutline",
  hint: "The first panel is the centre body. Each panel has a taper, sweep and dihedral of its own.",
  options: PANEL_COUNTS.slice(1),
  fallback: "cranked",
};

/** The entries for one break in the wing and the panel outside it. */
export interface WingBreak {
  share: NumberField;
  chord: NumberField;
  sweep: NumberField;
  dihedral: NumberField;
}

const wingBreak = (
  ids: Record<keyof WingBreak, string>,
  name: string,
  panel: string,
  shareHint: string
): WingBreak => ({
  share: number(
    ids.share,
    `${name} position`,
    "%",
    z
      .number()
      .positive("Enter a share above zero.")
      .lt(100, "The break must lie inside the tip."),
    shareHint
  ),
  chord: number(
    ids.chord,
    `${name} chord`,
    "m",
    size,
    "Wing depth at the break."
  ),
  sweep: number(
    ids.sweep,
    `${panel} sweep`,
    "°",
    angle,
    "Leading-edge sweep from this break to the next one, or to the tip."
  ),
  dihedral: {
    ...number(
      ids.dihedral,
      `${panel} dihedral`,
      "°",
      angle,
      "Upward tilt from level of the panel outside this break. Leave it blank to keep the angle of the panel inside it. A different angle bends the spar at the break, so the two parts need an angled joiner there."
    ),
    optional: true,
  },
});

/** Every break a wing can have, from the body outwards. */
export const WING_BREAKS: WingBreak[] = [
  wingBreak(
    {
      share: "breakShare",
      chord: "breakChord",
      sweep: "outerSweep",
      dihedral: "outerDihedral",
    },
    "Break",
    "Second panel",
    "Where the inner panel ends, as a share of the half-span. On a blended wing body this is the edge of the centre body."
  ),
  ...[
    ["Second break", "Third panel"],
    ["Third break", "Fourth panel"],
  ].map(([name, panel], index) =>
    wingBreak(
      {
        share: `break${index + 2}Share`,
        chord: `break${index + 2}Chord`,
        sweep: `panel${index + 3}Sweep`,
        dihedral: `panel${index + 3}Dihedral`,
      },
      name,
      panel,
      "Where this break is, as a share of the half-span. It must be farther out than the break before it."
    )
  ),
];
export const [
  {
    share: BREAK_SHARE,
    chord: BREAK_CHORD,
    sweep: OUTER_SWEEP,
    dihedral: OUTER_DIHEDRAL,
  },
] = WING_BREAKS;

export const WING_TIP: ChoiceField = {
  id: "wingTip",
  kind: "choice",
  label: "Wing tip",
  step: "design",
  fallback: "plain",
  hint: "Winglets lower the drag that comes with lift, most at low speed and with a short wing. They add skin, weight and bending in the wing, and only the skin is counted here. Set at the wrong angle to the air they save nothing. For tips that lean outwards, use another wing panel with a steep dihedral. Raymer, Aircraft Design, 6th ed., sections 7.8 and 12.6.",
  options: [
    { value: "plain", label: "Plain", note: "Cut off square" },
    { value: "winglets", label: "Winglets", note: "Upright at each tip" },
  ],
};
export const WINGLET = {
  height: number(
    "wingletHeight",
    "Winglet height",
    "m",
    size,
    "From the wing tip up. It raises the aspect ratio A that sets the drag from lift to A × (1 + height ÷ span)², which holds for a well shaped winglet.",
    {
      typical: "The tip chord of the wing or more",
      cite: "Raymer, Aircraft Design, 6th ed., section 7.8 and Eq. 12.11",
    }
  ),
  root: number(
    "wingletRoot",
    "Winglet root chord",
    "%",
    z
      .number()
      .positive("Enter a share above zero.")
      .max(100, "A winglet cannot be longer than the wing tip under it."),
    "Depth of the winglet where it meets the wing, as a share of the tip chord. Both end at the same trailing edge.",
    {
      typical: "70, which starts it at the thickest part of the wing section",
      cite: "Raymer, Aircraft Design, 6th ed., Fig. 7.34",
    }
  ),
  tip: number(
    "wingletTip",
    "Winglet tip chord",
    "%",
    z.number().positive("Enter a share above zero."),
    "Depth at the top of the winglet, as a share of its root chord."
  ),
  sweep: number(
    "wingletSweep",
    "Winglet sweep",
    "°",
    angle,
    "Leading-edge sweep, positive backwards.",
    {
      typical: "About the same as the wing",
      cite: "Raymer, Aircraft Design, 6th ed., section 7.8",
    }
  ),
};

const bodyNumber = (...entry: Parameters<typeof number>): NumberField => ({
  ...number(...entry),
  step: "fuselage",
});

export const BODY = {
  length: bodyNumber(
    "bodyLength",
    "Body length",
    "m",
    size,
    "Nose to tail of the body, without tail surfaces.",
    {
      typical: "6 to 8 body diameters for the least drag around a fixed volume",
      cite: "Raymer, Aircraft Design, 6th ed., section 6.5, fineness ratio",
    }
  ),
  width: bodyNumber(
    "bodyWidth",
    "Body width",
    "m",
    size,
    "At the widest point."
  ),
  height: bodyNumber(
    "bodyHeight",
    "Body height",
    "m",
    size,
    "At the tallest point."
  ),
  nose: bodyNumber(
    "bodyNose",
    "Nose ahead of wing",
    "m",
    z.number(),
    "Distance from the nose back to the wing root leading edge."
  ),
};

export const BODY_SHAPE: ChoiceField = {
  id: "bodyShape",
  kind: "choice",
  label: "Body shape",
  step: "fuselage",
  hint: "Cross-sections give the body a nose, flat sides and a tail, which packs square equipment better than an ellipse.",
  fallback: "ellipse",
  options: [
    {
      value: "sections",
      label: "Cross-sections",
      note: "Rounded boxes from nose to tail",
    },
    { value: "ellipse", label: "One ellipse", note: "Nose to tail" },
  ],
};

interface SurfaceFields {
  id: string;
  label: string;
  vertical: boolean;
  span: NumberField;
  root: NumberField;
  tip: NumberField;
  sweep: NumberField;
  position: NumberField;
  /** +1 when `position` is measured aft of the wing, -1 when ahead of it. */
  side: 1 | -1;
  /** How far the root is below that of the wing. */
  drop?: NumberField;
  /** Angle of its chord to that of the wing. */
  incidence?: NumberField;
}

const surface = (
  id: string,
  label: string,
  side: 1 | -1,
  vertical = false,
  hints: Partial<Record<"span" | "root" | "tip", string>> = {},
  /** What the drawn surface is called, where it differs from the entries. */
  drawnAs = id
): SurfaceFields => {
  const where = side === 1 ? "behind" : "ahead of";
  const spanLabel = vertical ? "height" : "span";
  return {
    id: drawnAs,
    label,
    vertical,
    side,
    span: number(
      `${id}Span`,
      `${label} ${spanLabel}`,
      "m",
      size,
      hints.span ??
        (vertical ? "From the top of the body to the tip." : "Tip to tip.")
    ),
    root: number(
      `${id}Root`,
      `${label} root chord`,
      "m",
      size,
      hints.root ?? "At the base."
    ),
    tip: number(
      `${id}Tip`,
      `${label} tip chord`,
      "m",
      size,
      hints.tip ?? "At the tip."
    ),
    sweep: number(
      `${id}Sweep`,
      `${label} sweep`,
      "°",
      angle,
      "Leading-edge sweep, positive backwards."
    ),
    position: number(
      `${id}Position`,
      `${label} position`,
      "m",
      z.number(),
      `How far its root leading edge is ${where} the wing root leading edge.`
    ),
  };
};

export const FOREPLANE = surface("foreplane", "Foreplane", -1);
export const FRONT_WING: SurfaceFields & {
  drop: NumberField;
  incidence: NumberField;
} = {
  ...surface("frontWing", "Front wing", -1),
  drop: number(
    "frontWingDrop",
    "Front wing drop",
    "m",
    z.number(),
    "How far its root is below the rear wing root. A lower front wing keeps its wake off the rear wing.",
    { cite: "Raymer, Aircraft Design, 6th ed., p. 853" }
  ),
  incidence: number(
    "frontWingIncidence",
    "Front wing incidence",
    "°",
    z
      .number()
      .min(-10, "Enter between -10 and 10 degrees.")
      .max(10, "Enter between -10 and 10 degrees."),
    "Angle of its chord to the rear wing's, positive nose up. More of it lifts the nose, so cruise needs less elevator."
  ),
};
export const TAILPLANE = surface("tailplane", "Tailplane", 1);
export const FIN = surface("fin", "Fin", 1, true);

/** Each fin of a tail on two booms. */
export const BOOM_FIN = surface(
  "boomFin",
  "Fin",
  1,
  true,
  {
    span: "From the bottom to the top. Both fins are the same.",
    root: "At the bottom. A tailplane level with the booms takes the chord of the fin there.",
    tip: "At the top. The tailplane of an inverted U-tail has this chord.",
  },
  FIN.id
);
export const FIN_BELOW: NumberField = {
  ...number(
    "boomFinBelow",
    "Fin below the boom",
    "%",
    z
      .number()
      .min(0, "Enter zero or more.")
      .lt(100, "Some of the fin has to stand above the boom."),
    "Share of the fin height that reaches below the boom. Leave it blank for a fin that starts at the boom. A longer fin below the boom needs taller landing gear."
  ),
  optional: true,
};
/** Both halves of a V-tail, either way up. */
export const VTAIL = surface(
  "vTail",
  "V-tail",
  1,
  false,
  {
    span: "Tip to tip, measured flat as seen from above.",
    root: "On the centreline, where the two halves meet. Leaning tails have it at the top.",
    tip: "At the outer end. On an inverted V-tail and on leaning tails this end sits on the boom.",
  },
  TAILPLANE.id
);
export const VTAIL_GAP = number(
  "vTailGap",
  "Gap between the tails",
  "%",
  z
    .number()
    .positive("Enter a gap above zero, or choose an inverted V-tail.")
    .lt(100, "Enter a gap below 100, so the tails lean towards each other."),
  "Space between the tops of the two leaning tails, as a share of the distance between the booms."
);
export const VTAIL_ANGLE = number(
  "vTailAngle",
  "V-tail angle",
  "°",
  z
    .number()
    .positive("Enter an angle above zero.")
    .lt(90, "Keep the angle under 90."),
  "Slope of each half from level. A steeper V does more of the work of a fin and less of the work of a tailplane.",
  {
    typical: "Near 45",
    cite: "Angle whose tangent is the square root of fin area over tailplane area, Raymer, Aircraft Design, 6th ed., page 160",
  }
);
export const BOOM_SPACING = number(
  "boomSpacing",
  "Distance between booms",
  "m",
  size,
  "From the middle of one boom to the middle of the other. The fins, the tailplane and any lift motors all follow it, so they always line up. It has to leave room for the body and the propeller.",
  {
    typical: "1.1 times the propeller diameter or more",
    cite: "Keane et al., Small Unmanned Fixed-wing Aircraft Design, Tables 11.8 to 11.17",
  }
);

const EXTRA_SURFACES: Record<string, SurfaceFields[]> = {
  canard: [FOREPLANE, FIN],
  tandem: [FRONT_WING, FIN],
  conventional: [TAILPLANE, FIN],
};

/** The surfaces besides the wing that have entries of their own. */
export function extraSurfaces(draft: Draft): SurfaceFields[] {
  if (isVee(draft)) return [VTAIL];
  if (onBooms(draft)) return [BOOM_FIN];
  return EXTRA_SURFACES[readChoice(draft, LAYOUT) ?? ""] ?? [];
}

/** The entry that moves the whole tail fore and aft. */
export const tailPosition = (draft: Draft): NumberField =>
  (extraSurfaces(draft)[0] ?? TAILPLANE).position;

export const hasBody = (draft: Draft) => extraSurfaces(draft).length > 0;

export const hasSections = (draft: Draft): boolean =>
  hasBody(draft) && readChoice(draft, BODY_SHAPE) === "sections";

export const outlineField = (draft: Draft): ChoiceField =>
  readChoice(draft, LAYOUT) === "bwb" ? BLENDED_OUTLINE : OUTLINE;

/** The breaks the chosen outline has, from the body outwards. */
export function breaksOf(draft: Draft): WingBreak[] {
  const outline = readChoice(draft, outlineField(draft));
  return WING_BREAKS.slice(
    0,
    Math.max(
      0,
      PANEL_COUNTS.findIndex(({ value }) => value === outline)
    )
  );
}

/** What is wrong with the order of the breaks, or null. */
export function breakConflict(draft: Draft): string | null {
  const shares = breaksOf(draft).map(({ share }) => readNumber(draft, share));
  const wrong = shares.some((share, index) => {
    const before = shares[index - 1];
    return (
      share.status === "ok" &&
      before?.status === "ok" &&
      share.value <= before.value
    );
  });
  return wrong
    ? "Each wing break must be farther out than the one before it. Change the break positions."
    : null;
}

export const hasWinglets = (draft: Draft): boolean =>
  readChoice(draft, WING_TIP) === "winglets";

/** What the main wing is called, as the rear one of a tandem. */
export const wingLabel = (draft: Draft) =>
  readChoice(draft, LAYOUT) === "tandem" ? "Rear wing" : "Wing";

export interface FieldGroup {
  title: string;
  fields: FieldSpec[];
}

/** The dimensions the chosen layout needs, grouped by part. */
export function designGroups(draft: Draft): FieldGroup[] {
  const breaks = breaksOf(draft);
  const groups: FieldGroup[] = [
    {
      title: wingLabel(draft),
      fields: [
        outlineField(draft),
        SPAN,
        ROOT_CHORD,
        ...breaks.flatMap(({ share, chord }) => [share, chord]),
        TIP_CHORD,
        SWEEP,
        ...breaks.map(({ sweep }) => sweep),
        DIHEDRAL,
        ...breaks.map(({ dihedral }) => dihedral),
        THICKNESS,
      ],
    },
    {
      title: "Wing tips",
      fields: [
        WING_TIP,
        ...(hasWinglets(draft) ? Object.values(WINGLET) : []),
      ],
    },
  ];
  if (hasBody(draft))
    groups.push({
      title: "Body",
      fields: [
        BODY_SHAPE,
        ...Object.values(BODY),
        ...(hasSections(draft) ? [BODY_SECTIONS] : []),
      ],
    });
  const boomed = onBooms(draft);
  extraSurfaces(draft).forEach((part) => {
    const { label, span, root, tip, sweep, position, drop, incidence } = part;
    const vee = part === VTAIL;
    groups.push({
      title: boomed && !vee ? "Booms and fins" : label,
      fields: [
        ...(boomed ? [BOOM_SPACING] : []),
        ...(boomed && vee ? [] : [span]),
        ...(boomed && !vee ? [FIN_BELOW] : []),
        root,
        tip,
        sweep,
        ...(vee ? [VTAIL_ANGLE] : []),
        ...(tailOf(draft) === "leaning" ? [VTAIL_GAP] : []),
        position,
        ...(drop ? [drop] : []),
        ...(incidence ? [incidence] : []),
      ],
    });
  });
  return groups;
}

export const designFields = (draft: Draft): FieldSpec[] =>
  designGroups(draft).flatMap(({ fields }) => fields);

export interface Surface {
  id: string;
  label: string;
  vertical: boolean;
  /** Name of its section, which has a thickness of its own. */
  airfoil: string;
  /** Root to tip along one side, or up the fin. Leaning tails start off the centreline. */
  stations: Station[];
  /** Height of its root above the wing root, when the body does not set it. */
  seatZ?: number;
  /** How far each of two fins stands from the centreline, in metres. */
  pairY?: number;
  /** Angle of its chord to that of the wing, about the quarter chord. */
  incidenceDeg?: number;
  /** How a wing is fixed to the body. Left out without a body to fix it to. */
  hold?: {
    by: WingHold;
    /** How far out its spar begins, in metres. Zero on the centreline. */
    readonly sparFrom: number;
  };
}

/** The lifting surface ahead of the main wing, of a canard or a tandem. */
export const foreplaneOf = <Part extends { id: string }>(
  surfaces: Part[]
): Part | undefined =>
  surfaces.find(({ id }) => id === FOREPLANE.id || id === FRONT_WING.id);

/** The front one of the two wings of a tandem. */
export const frontWingOf = ({ surfaces }: Geometry): Surface | undefined =>
  surfaces.find(isWing);

/**
 * The geometry as seen from each wing, rear one first, so that what is built
 * into one wing can be built into both.
 */
export const eachWing = (geometry: Geometry): Geometry[] => [
  geometry,
  ...geometry.surfaces.filter(isWing).map((wing) => ({ ...geometry, wing })),
];

export type Body = BodyLine;

/** The two booms that carry a tail, one on each side at the same height. */
export interface TailBooms {
  /** Distance out of the middle of each, in metres. */
  y: number;
  z: number;
  /** Where each starts under or in the wing, and where it ends. */
  fromX: number;
  toX: number;
  outerMm?: number;
  material?: string;
  mount?: BoomMount;
  jointMm?: number;
}

export interface Geometry {
  features?: ReturnType<typeof featureAssembly>;
  /** Null until the outline of the wing is fully entered. */
  wing: Surface | null;
  /** Null when not entered yet, or when the layout has no separate body. */
  body: Body | null;
  surfaces: Surface[];
  /** Left out when the body carries the tail, or until they are entered. */
  booms?: TailBooms;
  spanM: number | null;
  /** The main wing alone. */
  areaM2: number | null;
  /** The main wing and any foreplane or front wing. Null until both are entered. */
  liftingM2: number | null;
  /** Span squared over the lifting area, Raymer section 4.3. */
  aspectRatio: number | null;
  /** The one that sets the drag from lift, which winglets raise. */
  effectiveAspect: number | null;
  mac: { chord: number; x: number } | null;
  /** Section thickness as a share of the chord. */
  thickness: number | null;
  /** Every part that touches the air. Null until all of them are entered. */
  wettedM2: number | null;
}

/** What a surface is called inside a sentence. */
export const surfaceName = ({ label }: Pick<Surface, "label">) =>
  label.startsWith("V-") ? label : label[0].toLowerCase() + label.slice(1);

/**
 * Area that works as a tailplane and as a fin. A V of total area S and slope Γ
 * gives S cos²Γ and S sin²Γ, from Raymer, 6th ed., page 160.
 */
export function workingAreas({ vertical, pairY, stations }: Surface) {
  const flat = sideArea(stations);
  if (vertical) return { level: 0, upright: (pairY ? 2 : 1) * flat };
  const [root, tip] = [stations[0], stations[stations.length - 1]];
  const slope = Math.atan2(Math.abs(tip.z - root.z), tip.y - root.y);
  return {
    level: 2 * flat * Math.cos(slope),
    upright: 2 * flat * Math.tan(slope) * Math.sin(slope),
  };
}

/** Area of both sides, leaving out the strip that the body covers. */
export function exposedArea(part: Surface, body: Body | null): number {
  if (part.vertical)
    return (part.pairY ? 2 : 1) * trueSideArea(part.stations);
  const [root] = part.stations;
  const clear = !body || part.seatZ !== undefined;
  const covered = clear
    ? 0
    : bodyWidthAt(body, root.x + root.chord / 2) / 2;
  return 2 * trueSideArea(part.stations, covered);
}

/** Outside of both tubes behind the start of each, in square metres. */
const boomsWettedArea = ({ outerMm = 0, fromX, toX }: TailBooms) =>
  2 * Math.PI * (outerMm / MM_PER_M) * (toX - fromX);

/** Worked out on first use, since a search builds many wings it never draws. */
function holdOf(
  by: WingHold,
  wing: Surface,
  body: Body,
  thickness: number
): NonNullable<Surface["hold"]> {
  let from: number | null = by === "frames" ? null : 0;
  return {
    by,
    get sparFrom() {
      from ??= sparStart(wing, body, thickness, sparAxis(wing));
      return from;
    },
  };
}

export const WINGLET_ID = "winglet";

/** The upright surface at each end of the wing, level with its trailing edge. */
function wingletOn(
  { stations }: Surface,
  [height, rootShare, tipShare, sweepDeg]: number[]
): Surface {
  const end = stations[stations.length - 1];
  const chord = (end.chord * rootShare) / 100;
  return {
    id: WINGLET_ID,
    label: "Winglet",
    vertical: true,
    airfoil: TAIL_AIRFOIL,
    stations: stationsOf({ x: end.x + end.chord - chord, chord }, [
      { y: height, chord: (chord * tipShare) / 100, sweepDeg },
    ]),
    seatZ: end.z,
    // Its outer side is level with the end of the span.
    pairY: end.y - (TAIL_THICKNESS * chord) / 2,
  };
}

/** Where a tail boom starts, over the wing chord there. */
const BOOM_START = 0.15;

/** The tail on two booms, from one distance between them. */
function boomedTail(
  draft: Draft,
  wing: Surface,
  thickness: number | null,
  all: (...fields: NumberField[]) => number[] | null
): Required<Pick<Geometry, "surfaces" | "booms">> | null {
  const vee = isVee(draft);
  const leaning = tailOf(draft) === "leaning";
  const part = vee ? VTAIL : BOOM_FIN;
  const share = readNumber(draft, FIN_BELOW);
  if (!vee && share.status !== "ok" && share.status !== "missing") return null;
  const values = all(
    BOOM_SPACING,
    part.root,
    part.tip,
    part.sweep,
    part.position,
    vee ? VTAIL_ANGLE : part.span,
    ...(leaning ? [VTAIL_GAP] : [])
  );
  if (!values) return null;
  const [spacing, root, tip, sweep, position, size, gapPct = 0] = values;
  const y = spacing / 2;
  const below = share.status === "ok" ? (size * share.value) / 100 : 0;
  const reading = readBoom(draft);
  const tube = reading.status === "ok" ? reading.tube : null;
  const spar = readSpar(draft);
  const mount = readChoice(draft, BOOM_MOUNT) as BoomMount | null;
  const at = stationAt(
    wing.stations,
    Math.min(y, wing.stations[wing.stations.length - 1].y)
  );
  // Between the two parts of a wing the boom is level with the spar.
  const boomZ =
    mount === "under" && thickness
      ? at.z - boomDrop(wing, thickness, at.y, tube?.outerMm ?? 0)
      : sparAt(wing, at.y)[2];
  const start = { x: position, chord: root };
  const surfaces: Surface[] = [];
  let end: Station;
  if (vee) {
    const stations = stationsOf({ ...start, y: (y * gapPct) / 100 }, [
      { y, chord: tip, sweepDeg: sweep, dihedralDeg: -size },
    ]);
    end = stations[1];
    surfaces.push({
      id: VTAIL.id,
      label: leaning ? "Leaning tail" : "Inverted V-tail",
      vertical: false,
      airfoil: TAIL_AIRFOIL,
      stations,
      seatZ: boomZ - end.z,
    });
  } else {
    const stations = stationsOf(start, [
      { y: size, chord: tip, sweepDeg: sweep },
    ]);
    end = stationAt(stations, below);
    const corner = tailOf(draft) === "inverted-u" ? stations[1] : end;
    surfaces.push(
      {
        id: TAILPLANE.id,
        label: TAILPLANE.label,
        vertical: false,
        airfoil: TAIL_AIRFOIL,
        stations: stationsOf({ x: corner.x, chord: corner.chord }, [
          { y, chord: corner.chord, sweepDeg: 0 },
        ]),
        seatZ: boomZ + corner.y - below,
      },
      {
        id: FIN.id,
        label: FIN.label,
        vertical: true,
        airfoil: TAIL_AIRFOIL,
        stations,
        seatZ: boomZ - below,
        pairY: y,
      }
    );
  }
  return {
    surfaces,
    booms: {
      y,
      z: boomZ,
      fromX: at.x + BOOM_START * at.chord,
      toX: end.x + end.chord,
      ...(tube && { outerMm: tube.outerMm, material: tube.material.id }),
      ...(mount && { mount }),
      ...(mount &&
        tube &&
        readChoice(draft, WING_PARTS) === "two" && {
          jointMm: jointWidthMm(
            mount,
            tube.outerMm,
            spar.status === "ok" ? spar.tube.outerMm : 0
          ),
        }),
    },
  };
}

/** Everything that follows from the dimensions entered so far. */
export function geometryOf(draft: Draft): Geometry {
  const read = (field: NumberField) => {
    const reading = readNumber(draft, field);
    return reading.status === "ok" ? reading.value : null;
  };
  /** The values in order, or null when any one cannot be used. */
  const all = (...fields: NumberField[]): number[] | null => {
    const values = fields.map(read);
    return values.every((value) => value !== null) ? values : null;
  };

  const dihedral = read(DIHEDRAL);
  const breaks = breaksOf(draft);
  /** One for each panel. A blank one keeps the angle of the panel inside it. */
  const dihedrals = [dihedral];
  for (const field of breaks.map((entry) => entry.dihedral))
    dihedrals.push(
      readNumber(draft, field).status === "missing"
        ? dihedrals[dihedrals.length - 1]
        : read(field)
    );
  const basic = all(SPAN, ROOT_CHORD, TIP_CHORD, SWEEP);
  const shares = all(...breaks.map(({ share }) => share));
  const chords = all(...breaks.map(({ chord }) => chord));
  const sweeps = all(...breaks.map(({ sweep }) => sweep));
  let wing: Surface | null = null;
  if (
    readChoice(draft, outlineField(draft)) &&
    basic &&
    shares &&
    chords &&
    sweeps &&
    !breakConflict(draft)
  ) {
    const [span, root, tip, sweep] = basic;
    wing = {
      id: "wing",
      label: wingLabel(draft),
      vertical: false,
      airfoil: wingAirfoil(draft),
      stations: stationsOf(
        { x: 0, chord: root },
        [...shares, 100].map((share, index) => ({
          y: ((span / 2) * share) / 100,
          chord: [...chords, tip][index],
          sweepDeg: [sweep, ...sweeps][index],
          dihedralDeg: dihedrals[index] ?? dihedral ?? 0,
        }))
      ),
    };
  }

  const sizes = hasBody(draft)
    ? all(BODY.length, BODY.width, BODY.height, BODY.nose)
    : null;
  const sections = hasSections(draft) ? readSections(draft) : undefined;
  const body: Body | null =
    sizes && sections !== null
      ? {
          length: sizes[0],
          width: sizes[1],
          height: sizes[2],
          noseX: -sizes[3],
          ...(sections && { sections }),
        }
      : null;

  if (body && pushes(draft) && selectedEngine(draft)) {
    // Keep a full pod behind the wing until the engine dimensions are confirmed.
    // The engine can project beyond the pod on either side.
    const size = equipmentSize(draft, "engine");
    body.firewall = {
      width: size ? Math.min(body.width, size[1] / MM_PER_M) : body.width,
      height: size ? Math.min(body.height, size[2] / MM_PER_M) : body.height,
    };
  }

  const percent = read(THICKNESS);
  const thickness = percent === null ? null : percent / 100;
  const wanted = extraSurfaces(draft);
  const boomed = onBooms(draft);
  const carried =
    boomed && wing ? boomedTail(draft, wing, thickness, all) : null;
  const ownSurfaces = (boomed ? [] : wanted).flatMap((part): Surface[] => {
    const values = all(
      part.span,
      part.root,
      part.tip,
      part.sweep,
      part.position,
      ...(part.drop ? [part.drop] : [])
    );
    const slope = part === VTAIL ? read(VTAIL_ANGLE) : 0;
    if (!values || slope === null) return [];
    const [span, root, tip, sweep, position, drop = 0] = values;
    const lifts = isWing(part);
    return [
      {
        id: part.id,
        label: part.label,
        vertical: part.vertical,
        airfoil: lifts ? wingAirfoil(draft) : TAIL_AIRFOIL,
        ...(part.incidence && { incidenceDeg: read(part.incidence) ?? 0 }),
        stations: stationsOf(
          { x: position * part.side, chord: root, z: -drop },
          [
            {
              y: part.vertical ? span : span / 2,
              chord: tip,
              sweepDeg: sweep,
              dihedralDeg: lifts ? (dihedral ?? 0) : slope,
            },
          ]
        ),
      },
    ];
  });
  const tailSurfaces = carried?.surfaces ?? ownSurfaces;
  const wingletSizes = hasWinglets(draft)
    ? all(WINGLET.height, WINGLET.root, WINGLET.tip, WINGLET.sweep)
    : [];
  const surfaces =
    wing && wingletSizes?.length
      ? [...tailSurfaces, wingletOn(wing, wingletSizes)]
      : tailSurfaces;
  const booms = carried?.booms;

  const areaM2 = wing && 2 * sideArea(wing.stations);
  const ahead = foreplaneOf(surfaces);
  let liftingM2 = areaM2;
  if (areaM2 && foreplaneOf(wanted))
    liftingM2 = ahead ? areaM2 + 2 * sideArea(ahead.stations) : null;
  const held = readChoice(draft, WING_HOLD) as WingHold | null;
  if (wing && body && thickness && held)
    for (const part of [wing, ...surfaces.filter(isWing)])
      part.hold = holdOf(held, part, body, thickness);
  let wettedM2: number | null = null;
  if (
    readChoice(draft, LAYOUT) &&
    wing &&
    dihedrals.every((angleDeg) => angleDeg !== null) &&
    thickness !== null &&
    wingletSizes &&
    (boomed ? booms?.outerMm : tailSurfaces.length === wanted.length) &&
    (body || !hasBody(draft))
  )
    wettedM2 =
      [wing, ...surfaces].reduce(
        (sum, part) =>
          sum +
          perimeterOf(part.airfoil, surfaceThickness(part, thickness)) *
            exposedArea(part, body),
        0
      ) +
      (body ? bodyWettedArea(body) : 0) +
      (booms ? boomsWettedArea(booms) : 0);

  const spanM = read(SPAN);
  const aspectRatio = liftingM2 && spanM ? spanM ** 2 / liftingM2 : null;
  return {
    ...(draft.choices[FEATURE_KEY] && { features: featureAssembly(draft) }),
    wing,
    body,
    surfaces,
    ...(booms && { booms }),
    spanM,
    areaM2,
    liftingM2,
    aspectRatio,
    effectiveAspect:
      aspectRatio && spanM && wingletSizes
        ? aspectRatio * (1 + (wingletSizes[0] ?? 0) / spanM) ** 2
        : null,
    mac: wing && meanChord(wing.stations),
    thickness,
    wettedM2,
  };
}
