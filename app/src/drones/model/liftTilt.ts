import { z } from "zod";

import {
  readChoice,
  readNumber,
  type ChoiceField,
  type NumberField,
} from "./fields";
import type { Draft } from "./study";

const CITE = "ArduPilot Plane documentation, QuadPlane yaw authority";

export const LIFT_TILT: ChoiceField = {
  id: "equipment.liftTilt.direction",
  kind: "choice",
  step: "equipment",
  label: "Lift motor lean",
  hint: "Which way the tops of the lift motors lean, seen from the front. A small lean adds thrust in the turning direction, so the aircraft holds its heading better in a hover.",
  options: [
    { value: "inward", label: "Inward", note: "Towards the fuselage" },
    { value: "outward", label: "Outward", note: "Away from the fuselage" },
  ],
};

export const LIFT_TILT_ANGLE: NumberField = {
  id: "equipment.liftTilt.angle",
  kind: "number",
  step: "equipment",
  label: "Lean angle",
  unit: "°",
  schema: z
    .number()
    .nonnegative("Enter zero or more.")
    .max(45, "Enter 45 degrees or less."),
  hint: "Angle of each lift motor shaft from upright, built into the mount or set with shims.",
  typical: "2 to 3 degrees",
  range: [2, 3],
  cite: CITE,
};

/** Degrees the lift motors lean, positive towards the fuselage. Null until set. */
export function liftCantDeg(draft: Draft): number | null {
  const direction = readChoice(draft, LIFT_TILT);
  const angle = readNumber(draft, LIFT_TILT_ANGLE);
  // A starting value reads as provisional in the preview, which is only drawn.
  const text = Number(draft.choices[LIFT_TILT_ANGLE.id]);
  if (!direction || (angle.status !== "ok" && !(text >= 0))) return null;
  return (direction === "outward" ? -1 : 1) * text;
}
