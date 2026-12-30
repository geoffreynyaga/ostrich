import { z } from "zod";

import {
  readChoice,
  readNumber,
  type ChoiceField,
  type NumberField,
} from "./fields";
import type { Draft } from "./study";
import { tubeOf, tubeOptions, type TubeReading } from "./tube";

const positive = z.number().positive("Enter a value above zero.");
const KEANE = "Keane et al., Small Unmanned Fixed-wing Aircraft Design";

export const BOOM_MATERIAL: ChoiceField = {
  id: "boomMaterial",
  kind: "choice",
  step: "equipment",
  label: "Boom material",
  hint: "What the two tubes that carry the lift motors or the tail are made of. It sets their stiffness, strength and mass.",
  options: tubeOptions,
};
export const BOOM_OUTER: NumberField = {
  id: "boomOuter",
  kind: "number",
  step: "equipment",
  label: "Boom outside diameter",
  unit: "mm",
  schema: positive,
  hint: "Each tube runs from the front lift motor to the rear one on its side, and on to a tail that stands on booms. Without lift motors it starts at the wing. A wider tube bends far less for the same mass.",
  cite: `${KEANE}, Table 15.1`,
};
export const BOOM_WALL: NumberField = {
  id: "boomWall",
  kind: "number",
  step: "equipment",
  label: "Boom wall thickness",
  unit: "mm",
  schema: positive,
  hint: "Thickness of the tube wall. Pick a size that is sold, since tubes are rarely made to order.",
  typical: "0.75 to 2 mm for carbon tubes on aircraft up to 30 kg",
  range: [0.75, 2],
  cite: `${KEANE}, section 14.1`,
};
export const BOOM_FIELDS = [BOOM_MATERIAL, BOOM_OUTER, BOOM_WALL];

/** The tube of each boom, once every entry is settled. */
export const readBoom = (draft: Draft): TubeReading =>
  tubeOf(
    readChoice(draft, BOOM_MATERIAL),
    readNumber(draft, BOOM_OUTER),
    readNumber(draft, BOOM_WALL)
  );
