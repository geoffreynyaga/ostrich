import { z } from "zod";

import type { Part } from "./equipment";
import {
  readChoice,
  readNumber,
  type ChoiceField,
  type FieldSpec,
  type NumberField,
} from "./fields";
import type { Draft } from "./study";

const length = z.number().positive("Enter a length above zero.");
const angle = z
  .number()
  .gt(0, "Enter an angle above zero.")
  .lt(180, "Enter an angle below 180°.");

const entry = (
  id: string,
  label: string,
  unit: string,
  schema: NumberField["schema"],
  hint: string
): NumberField => ({
  id,
  kind: "number",
  step: "equipment",
  label,
  unit,
  schema,
  hint,
  optional: true,
});

// Every ID begins with `equipment.`, which keeps it out of the flight model.

export const LEAST_GAP = entry(
  "equipment.gap",
  "Gap around parts",
  "mm",
  z.number().nonnegative("A gap cannot be negative."),
  "The least space to keep between parts inside the aircraft, and between them and the outer surface. It has to cover the skin, padding, wiring and how far a part can shift. Leave it out to check only that parts do not touch."
);

export const SIDE_LIMIT = entry(
  "equipment.cgSide",
  "Sideways CG limit",
  "mm",
  z.number().nonnegative("A limit cannot be negative."),
  "How far the balance point may be from the centreline. The ailerons hold that offset for the whole flight, and the motors on the heavy side carry more in hover. Take it from a roll trim or hover check. Without one, any offset of 1 mm or more is shown for review."
);

export const CAMERA_LOOK: ChoiceField = {
  id: "equipment.camera.look",
  kind: "choice",
  step: "equipment",
  label: "Camera looks",
  hint: "The lens is taken at the middle of the face that looks out.",
  options: [
    { value: "down", label: "Down", note: "For mapping in level flight" },
    { value: "forward", label: "Forward", note: "Along the flight direction" },
  ],
};
export const CAMERA_ALONG = entry(
  "equipment.camera.along",
  "View along the image height",
  "°",
  angle,
  "Full angle of view, from the camera data sheet. It is measured fore and aft for a camera that looks down, and up and down for one that looks forward."
);
export const CAMERA_ACROSS = entry(
  "equipment.camera.across",
  "View across the image width",
  "°",
  angle,
  "Full angle of view from left to right, from the camera data sheet."
);
export const CAMERA_FIELDS: FieldSpec[] = [
  CAMERA_LOOK,
  CAMERA_ACROSS,
  CAMERA_ALONG,
];

export const isCamera = ({ kind }: Pick<Part, "kind">) => kind === "camera";

export interface CameraView {
  look: "down" | "forward";
  acrossDeg: number;
  alongDeg: number;
}

/** The view to check, or null until all three entries are made. */
export function readCamera(draft: Draft): CameraView | null {
  const look = readChoice(draft, CAMERA_LOOK) as CameraView["look"] | null;
  const across = readNumber(draft, CAMERA_ACROSS);
  const along = readNumber(draft, CAMERA_ALONG);
  return look && across.status === "ok" && along.status === "ok"
    ? { look, acrossDeg: across.value, alongDeg: along.value }
    : null;
}

export const REMOVAL_WAYS = ["up", "down", "front", "rear"] as const;
export type RemovalWay = (typeof REMOVAL_WAYS)[number];

/** What has to come out between flights. */
export const isRemovable = (part: Pick<Part, "kind" | "group">) =>
  part.kind === "battery" || part.group === "Payload";

/** The sides of a part that pass through its opening, as length, width, height. */
export const openingSides = (way: RemovalWay): [0 | 1, 1 | 2] =>
  way === "up" || way === "down" ? [0, 1] : [1, 2];

const SIDE_KEYS = ["openingLength", "openingWidth", "openingHeight"] as const;
const SIDE_LABELS = ["Opening length", "Opening width", "Opening height"];

/** The entries for how one part comes out. */
export function removalFields(id: string) {
  const way: ChoiceField = {
    id: `equipment.${id}.removal`,
    kind: "choice",
    step: "equipment",
    label: "Comes out",
    hint: "The part moves straight out this way. Everything in its path is checked separately from whether it fits in place.",
    options: [
      { value: "up", label: "Up", note: "Through the top" },
      { value: "down", label: "Down", note: "Through the bottom" },
      { value: "front", label: "Front", note: "Through the nose" },
      { value: "rear", label: "Rear", note: "Through the tail" },
    ],
  };
  const sides = SIDE_KEYS.map((key, i) =>
    entry(
      `equipment.${id}.${key}`,
      SIDE_LABELS[i],
      "mm",
      length,
      "Clear size of the hatch or opening. It is centred on the part."
    )
  );
  return { way, sides };
}

export interface Removal {
  way: RemovalWay;
  /** The two sizes of the opening in mm, null where not entered. */
  openingMm: [number | null, number | null];
}

export function readRemoval(draft: Draft, id: string): Removal | null {
  const { way: field, sides } = removalFields(id);
  const way = readChoice(draft, field) as RemovalWay | null;
  if (!way) return null;
  const openingMm = openingSides(way).map((side) => {
    const reading = readNumber(draft, sides[side]);
    return reading.status === "ok" ? reading.value : null;
  }) as Removal["openingMm"];
  return { way, openingMm };
}
