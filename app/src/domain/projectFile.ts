import type { Getter } from "jotai";

import {
  activeProjectIdAtom,
  aircraftTypeAtom,
  projectNameAtom,
  projectsAtom,
} from "./atoms";
import {
  assemble,
  layoutDesignAtom,
  storedLayoutChoices,
  type LayoutChoices,
} from "./layout/assemble";
import type { SceneData } from "./layout/model";
import type { Section, StandIn } from "./layout/types";
import { readDesignState } from "./projectState";

const PROPULSION_KEY = "design:crewed-propulsion";

const nothing = () => {};

/** The estimates a part is drawn with, from this sheet and from others. */
const estimatesOf = ({ fields, standIns = [] }: Section): StandIn[] => [
  ...standIns,
  ...fields.flatMap(({ estimate, label, value, unit, basis, hint, cite }) =>
    estimate
      ? [{ label, value: Number(value), unit, basis: basis ?? hint, cite }]
      : []
  ),
];

/** What a part that is not drawn still needs. */
const waitsFor = ({ missing, fields }: Section) => [
  ...missing.filter(({ estimated }) => !estimated).map(({ label }) => label),
  ...fields
    .filter(
      ({ error, value, hint }) =>
        error || (!value.trim() && !hint.startsWith("Optional."))
    )
    .map(({ label }) => label),
];

/** The parts of the 3D layout, resolved to the sizes it draws. */
function drawnLayout(get: Getter, choices: LayoutChoices) {
  const { scene, sections, warnings } = assemble(
    get(layoutDesignAtom),
    choices,
    nothing,
    { drafts: {}, set: nothing, confirm: nothing }
  );
  return {
    note: "Output only. Worked out from `design` and `layout` when this file was made. Each part lists the estimates it is drawn with.",
    units:
      "Geometry is in metres and degrees. Each estimate names its own unit.",
    axes: "The origin is the nose, on the fuselage centreline. X points aft, Y up and Z left.",
    terms: {
      surfaces:
        "x and y place the root leading edge. reach is the length from root to tip, root the root chord, ratio the thickness over the chord, and sweep the angle of the quarter chord line. ribs counts one side. A surface with no section uses a symmetric NACA shape.",
      engines:
        "at is on the shaft, at the propeller or inlet plane. size is length, height and width.",
      prop: "diameter and hub are both diameters.",
      gear: "main and nose are how far aft the wheel centres are, and axle is their height. track is the distance between the main wheels.",
      cabin: "floor is the height of the floor.",
      people:
        "at is the seat reference point. height is from the seat to the crown.",
      tanks: "at is the centre. size is length, height and width.",
    },
    parts: sections.map((section) => {
      const geometry = scene[section.id as keyof SceneData] ?? null;
      return {
        id: section.id,
        label: section.label,
        geometry,
        estimates: estimatesOf(section),
        waitingFor: section.ready ? [] : waitsFor(section),
      };
    }),
    problems: warnings,
  };
}

/** The open project: what this browser has stored for it, and what it draws. */
export function projectFile(get: Getter, id: string) {
  const design: Record<string, unknown> = Object.fromEntries(
    Object.entries(readDesignState()).map(([key, value]) => [
      key,
      JSON.parse(value),
    ])
  );
  // This one entry holds the propulsion of every project.
  const propulsion = design[PROPULSION_KEY] as
    Record<string, unknown> | undefined;
  if (propulsion)
    design[PROPULSION_KEY] = propulsion[get(activeProjectIdAtom) ?? ""] ?? null;

  const layout = storedLayoutChoices(id);
  return {
    format: "ostrich-aircraft-project",
    schema: 1,
    project: get(projectsAtom).find((entry) => entry.id === id) ?? {
      id,
      name: get(projectNameAtom),
      aircraftType: get(aircraftTypeAtom),
    },
    design,
    layout,
    derived: drawnLayout(get, layout),
  };
}
