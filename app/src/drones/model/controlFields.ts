import { z } from "zod";

import { readChoice, readNumber, type NumberField } from "./fields";
import { LAUNCH } from "./launchFields";
import { LAYOUT, LIFT } from "./layoutFields";
import type { Draft } from "./study";

const pct = z
  .number()
  .positive("Enter a value above zero.")
  .lt(100, "Must stay below 100%.");

export const AILERON_INNER_PCT: NumberField = {
  id: "ctrlAileronInnerPct",
  kind: "number",
  step: "controls",
  label: "Aileron inner span",
  unit: "%",
  optional: true,
  schema: pct,
  hint: "Inboard start of the aileron or elevon as a percentage of half-span. The estimate starts at 70% for conventional VTOL aircraft with lift booms to leave room for the joints, and 60% otherwise.",
  typical: "55 to 70% of half-span",
  cite: "Sadraey, Aircraft Design, §12.3",
};

export const AILERON_OUTER_PCT: NumberField = {
  id: "ctrlAileronOuterPct",
  kind: "number",
  step: "controls",
  label: "Aileron outer span",
  unit: "%",
  optional: true,
  schema: z.number().positive().max(100),
  hint: "Outboard end of the aileron or elevon as a percentage of half-span. Leave blank for 95%.",
  typical: "90 to 98% of half-span",
  cite: "Sadraey, Aircraft Design, §12.3",
};

export const AILERON_CHORD_PCT: NumberField = {
  id: "ctrlAileronChordPct",
  kind: "number",
  step: "controls",
  label: "Aileron chord ratio",
  unit: "%",
  optional: true,
  schema: z.number().min(5).max(50),
  hint: "Hinged surface chord over local wing chord. Leave blank for 25%.",
  typical: "20 to 30% of local chord",
  cite: "Sadraey, Aircraft Design, Table 12.1",
};

export const AILERON_MAX_DEFLECTION: NumberField = {
  id: "ctrlAileronMaxDeg",
  kind: "number",
  step: "controls",
  label: "Max aileron deflection",
  unit: "°",
  optional: true,
  schema: z.number().positive().max(45),
  hint: "Maximum upward/downward aileron deflection angle. Leave blank for 20°.",
  typical: "15 to 25°",
  cite: "Sadraey, Aircraft Design, §12.3",
};

export const ELEVATOR_CHORD_PCT: NumberField = {
  id: "ctrlElevatorChordPct",
  kind: "number",
  step: "controls",
  label: "Elevator chord ratio",
  unit: "%",
  optional: true,
  schema: z.number().min(10).max(100),
  hint: "Hinged elevator or foreplane chord over surface chord (100% for all-moving). Leave blank for 35%.",
  typical: "30 to 45% (or 100% all-moving)",
  cite: "Sadraey, Aircraft Design, §12.4",
};

const SADRAEY_TABLE =
  "Sadraey, Aircraft Design (Wiley, 2012), Table 12.3, p. 637";

export const RUDDER_LOWER_PCT: NumberField = {
  id: "ctrlRudderLowerPct",
  kind: "number",
  step: "controls",
  label: "Rudder lower end",
  unit: "%",
  optional: true,
  schema: z.number().min(0).max(95),
  hint: "Bottom of the rudder as a percentage of the fin height, from the body up. Leave blank for 0%.",
  typical: "The rudder covers 70 to 100% of the fin height",
  cite: SADRAEY_TABLE,
};

export const RUDDER_UPPER_PCT: NumberField = {
  id: "ctrlRudderUpperPct",
  kind: "number",
  step: "controls",
  label: "Rudder upper end",
  unit: "%",
  optional: true,
  schema: z.number().positive().max(100),
  hint: "Top of the rudder as a percentage of the fin height. Leave blank for 100%, a rudder as tall as the fin.",
  typical: "The rudder covers 70 to 100% of the fin height",
  cite: `${SADRAEY_TABLE}. Full height for small drones: Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 13.6.2`,
};

export const RUDDER_CHORD_PCT: NumberField = {
  id: "ctrlRudderChordPct",
  kind: "number",
  step: "controls",
  label: "Rudder chord ratio",
  unit: "%",
  optional: true,
  schema: z.number().min(5).max(65),
  hint: "Rudder chord over the fin chord at the same height. Leave blank for 30%.",
  typical: "15 to 40% of the fin chord",
  cite: `${SADRAEY_TABLE}. 30% for small drones: Keane et al., section 13.6.2`,
};

export const RUDDER_MAX_DEFLECTION: NumberField = {
  id: "ctrlRudderMaxDeg",
  kind: "number",
  step: "controls",
  label: "Max rudder deflection",
  unit: "°",
  optional: true,
  schema: z.number().positive().max(45),
  hint: "The furthest the rudder turns to either side. Leave blank for 30°.",
  typical: "Up to 30° each way",
  cite: SADRAEY_TABLE,
};

export const CROSSWIND: NumberField = {
  id: "ctrlCrosswindKmh",
  kind: "number",
  step: "controls",
  label: "Crosswind at landing",
  unit: "km/h",
  optional: true,
  schema: z.number().positive().max(200),
  hint: "The strongest wind from the side that the aircraft must land in. The rudder is checked against it. An aircraft that lands vertically needs this only for a landing on the wing. The approach is flown at 1.1 times the stall speed, and the rudder holds the body and fin against the whole sideslip, as in Sadraey Examples 12.2 and 12.6. The check takes K_f1 0.75, K_f2 1.35, side drag 0.6 and fin efficiency 0.96.",
  typical:
    "About 0.32 times the stall speed. EASA CS-VLA 233 asks for 10 knots, or 18.5 km/h",
  cite: "Gudmundsson, General Aviation Aircraft Design, Eq. 23-15, p. 965. Sadraey, section 12.6.2.3, p. 694",
};

export const RUDDER_FIELDS = [
  RUDDER_LOWER_PCT,
  RUDDER_UPPER_PCT,
  RUDDER_CHORD_PCT,
  RUDDER_MAX_DEFLECTION,
  CROSSWIND,
];

/** Why the aircraft has no rudder, or null when it has one. */
export function noRudder(draft: Draft): string | null {
  const layout = readChoice(draft, LAYOUT);
  if (layout !== "conventional" && layout !== "canard")
    return "This layout has no fin, so it has no rudder.";
  return readChoice(draft, LAUNCH) === "vtol" &&
    readChoice(draft, LIFT) === "tail-sitter"
    ? "A tail-sitter is sized without a rudder."
    : null;
}

export const CONTROLS_FIELDS = [
  AILERON_INNER_PCT,
  AILERON_OUTER_PCT,
  AILERON_CHORD_PCT,
  AILERON_MAX_DEFLECTION,
  ELEVATOR_CHORD_PCT,
  ...RUDDER_FIELDS,
];

/** The control surface entries that apply to the layout chosen. */
export const controlFields = (draft: Draft) =>
  noRudder(draft)
    ? CONTROLS_FIELDS.filter((field) => !RUDDER_FIELDS.includes(field))
    : CONTROLS_FIELDS;

/** The entry when it is settled, otherwise `fallback`. */
export const numOr = (draft: Draft, field: NumberField, fallback: number) => {
  const r = readNumber(draft, field);
  return r.status === "ok" ? r.value : fallback;
};

/** Shared by the drawing, roll analysis and lift boom attachments. */
export const LEAST_SPAN_PCT = 5;
export function aileronSpanPct(draft: Draft) {
  // Use the upper end of the published starting range on conventional
  // quadplanes, where the fixed wing panel also carries the boom sockets.
  const booms =
    readChoice(draft, LAYOUT) === "conventional" &&
    readChoice(draft, LAUNCH) === "vtol" &&
    ["separate", "tilt"].includes(readChoice(draft, LIFT) ?? "");
  const innerPct = numOr(draft, AILERON_INNER_PCT, booms ? 70 : 60);
  const outerPct = Math.min(
    100,
    Math.max(innerPct + LEAST_SPAN_PCT, numOr(draft, AILERON_OUTER_PCT, 95))
  );
  return { innerPct, outerPct };
}
