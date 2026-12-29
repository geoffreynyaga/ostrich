import { z } from "zod";

import { airfoilSection } from "../../domain/airfoil";
import {
  AIRFOIL_KEY,
  selectedAirfoil,
  UAV_AIRFOIL_PRESETS,
  wingReynolds,
} from "./airfoil";
import {
  designFields,
  geometryOf,
  ROOT_CHORD,
  SPAN,
  TAILPLANE,
  THICKNESS,
  TIP_CHORD,
  WING_BREAKS,
} from "./designFields";
import { MAX_LIFT } from "./evidenceFields";
import {
  isLocked,
  readChoice,
  readNumber,
  type ChoiceField,
  type NumberField,
} from "./fields";
import { HARDWARE, selectedHardware } from "./hardware";
import { LAYOUT } from "./layoutFields";
import { SPAN_LIMIT } from "./limitFields";
import { FRICTION } from "./sizingFields";
import type { Draft } from "./study";
import { tailOf } from "./tail";

export const METHOD: ChoiceField = {
  id: "searchMethod",
  kind: "choice",
  label: "Method",
  step: "search",
  hint: "Both try the same number of designs between the same bounds. Neither can prove that nothing better exists.",
  options: [
    {
      value: "random",
      label: "Random",
      note: "Covers the whole range evenly.",
    },
    {
      value: "evolution",
      label: "Evolution",
      note: "Breeds new designs from the better ones found so far.",
    },
  ],
};
export const REACH: NumberField = {
  id: "searchReach",
  kind: "number",
  label: "How far to look",
  unit: "±%",
  step: "search",
  schema: z
    .number()
    .positive("Enter a share above zero.")
    .lt(100, "Keep the share under 100."),
  hint: "How far each dimension may move from the current design, either way.",
};
export const SEED: NumberField = {
  id: "searchSeed",
  kind: "number",
  label: "Repeat number",
  unit: "",
  step: "search",
  schema: z
    .number()
    .int("Enter a whole number.")
    .nonnegative("Enter 0 or more."),
  optional: true,
  hint: "The same number on the same design always gives the same search. Change it to try other shapes. Blank counts as 0.",
};

const group = (
  id: string,
  label: string,
  fallback: "on" | "off",
  hint: string
): ChoiceField => ({
  id,
  kind: "choice",
  label,
  step: "search",
  hint,
  fallback,
  options: [
    { value: "on", label: "On", note: "The search may change it" },
    { value: "off", label: "Off", note: "Kept as it is" },
  ],
});

export const WING_GROUP = group(
  "searchGroupWing",
  "Wing",
  "on",
  "Span and chords."
);
export const TAIL_GROUP = group(
  "searchGroupTail",
  "Tailplane",
  "off",
  "Position, span and chords, never with less tail volume than the current design."
);
export const POWER_GROUP = group(
  "searchGroupPropulsion",
  "Motor and battery",
  "off",
  "Every kit in the catalogue, with the mounting positions held."
);
export const AIRFOIL_GROUP = group(
  "searchGroupAirfoil",
  "Airfoil",
  "off",
  "The sections offered on the design step, with drag and lift from NeuralFoil."
);
export const SEARCH_GROUPS = [
  WING_GROUP,
  TAIL_GROUP,
  POWER_GROUP,
  AIRFOIL_GROUP,
];

export const HARDWARE_ID = "hardwareId";
/** What a change of section carries with it. */
export const SECTION_FIELDS = [THICKNESS.id, FRICTION.id, MAX_LIFT.id];

/** Why the search cannot vary a group, and the step that settles it. */
export function groupProblem(
  draft: Draft,
  { id }: ChoiceField
): { reason: string; step: string } | null {
  if (id === TAIL_GROUP.id && readChoice(draft, LAYOUT) !== "conventional")
    return { reason: "This layout has no tailplane", step: "layout" };
  if (id === TAIL_GROUP.id && tailOf(draft) !== "body")
    return {
      reason: "The search varies only a tailplane on the body",
      step: "layout",
    };
  if (id === POWER_GROUP.id) {
    if (!selectedHardware(draft))
      return { reason: "Choose a power system first", step: "equipment" };
    if (isLocked(draft, HARDWARE_ID))
      return { reason: "The power system is locked", step: "equipment" };
  }
  if (id === AIRFOIL_GROUP.id) {
    if (!selectedAirfoil(draft).isConfirmed)
      return { reason: "Choose an airfoil first", step: "airfoil" };
    if ([AIRFOIL_KEY, ...SECTION_FIELDS].some((item) => isLocked(draft, item)))
      return { reason: "The section thickness is locked", step: "design" };
    if (!wingReynolds(draft, geometryOf(draft)))
      return {
        reason: "Enter the cruise speed and height first",
        step: "sizing",
      };
  }
  return null;
}

export const varies = (draft: Draft, field: ChoiceField): boolean =>
  readChoice(draft, field) === "on" && !groupProblem(draft, field);

/**
 * The dimensions a search may move. Sweep, dihedral and thickness are left
 * out because no check here would show what changing them costs, and so is the
 * body, which would only shrink.
 */
const WING_FIELDS = [
  SPAN,
  ROOT_CHORD,
  ...WING_BREAKS.flatMap(({ share, chord }) => [share, chord]),
  TIP_CHORD,
];
const TAIL_FIELDS = [
  TAILPLANE.position,
  TAILPLANE.span,
  TAILPLANE.root,
  TAILPLANE.tip,
];

export interface Variable {
  id: string;
  label: string;
  unit: string;
  low: number;
  high: number;
  /** Things to pick from. The bounds are then not used. */
  options?: string[];
}

/** A tailless wing trims itself, so its section may pitch down no further. */
function airfoilOptions(draft: Draft): string[] {
  const { designation } = selectedAirfoil(draft);
  const moment = (name: string) =>
    airfoilSection(name).theory.momentCoefficientQuarterChord;
  const tailless = !geometryOf(draft).surfaces.some(
    ({ vertical }) => !vertical
  );
  const floor = Math.min(0, moment(designation));
  return [
    designation,
    ...UAV_AIRFOIL_PRESETS.map((preset) => preset.designation).filter(
      (name) => name !== designation && (!tailless || moment(name) >= floor)
    ),
  ];
}

/** Everything the search may change, with bounds taken from the design. */
export function variablesOf(draft: Draft): Variable[] {
  const reach = readNumber(draft, REACH);
  if (reach.status !== "ok") return [];
  const used = designFields(draft).map(({ id }) => id);
  const dimensions = [
    ...(varies(draft, WING_GROUP) ? WING_FIELDS : []),
    ...(varies(draft, TAIL_GROUP) ? TAIL_FIELDS : []),
  ]
    .filter(({ id }) => used.includes(id) && !isLocked(draft, id))
    .flatMap((field): Variable[] => {
      const now = readNumber(draft, field);
      if (now.status !== "ok") return [];
      const limit = readNumber(draft, SPAN_LIMIT);
      let high = now.value * (1 + reach.value / 100);
      if (field.id === SPAN.id && limit.status === "ok")
        high = Math.min(high, limit.value);
      if (WING_BREAKS.some(({ share }) => share === field))
        high = Math.min(high, 99);
      const low = Math.min(now.value * (1 - reach.value / 100), high);
      return [
        { id: field.id, label: field.label, unit: field.unit, low, high },
      ];
    });
  const choice = (id: string, label: string, options: string[]): Variable => ({
    id,
    label,
    unit: "",
    low: 0,
    high: 1,
    options,
  });
  return [
    ...dimensions,
    ...(varies(draft, POWER_GROUP)
      ? [
          choice(
            HARDWARE_ID,
            "Power system",
            // In order of energy, so that near neighbours are alike.
            [...HARDWARE]
              .sort((a, b) => a.battery.wh - b.battery.wh)
              .map(({ id }) => id)
          ),
        ]
      : []),
    ...(varies(draft, AIRFOIL_GROUP)
      ? [choice(AIRFOIL_KEY, "Airfoil", airfoilOptions(draft))]
      : []),
  ];
}
