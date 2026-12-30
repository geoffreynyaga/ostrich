import type { ChoiceField } from "./fields";

export const LAYOUT: ChoiceField = {
  id: "layout",
  kind: "choice",
  label: "Aircraft layout",
  step: "layout",
  hint: "Which lifting surfaces the aircraft has and how they are arranged. Dimensions come later.",
  options: [
    {
      value: "flying-wing",
      label: "Flying wing",
      note: "One wing, no separate tail",
    },
    {
      value: "canard",
      label: "Canard",
      note: "Small wing ahead of the main wing",
    },
    {
      value: "tandem",
      label: "Tandem wing",
      note: "Two wings of similar size, front and rear",
    },
    {
      value: "bwb",
      label: "Blended wing body",
      note: "Wide centre section that also lifts",
    },
    {
      value: "conventional",
      label: "Conventional",
      note: "Main wing, body and aft tail",
    },
  ],
};

/** Asked of a conventional layout only. */
export const TAIL: ChoiceField = {
  id: "tail",
  kind: "choice",
  label: "Tail",
  step: "layout",
  fallback: "body",
  hint: "What the tail looks like and what carries it. Tail booms leave the end of the body free for a pusher propeller, and are usually heavier than a body that reaches the tail. An inverted U holds the tailplane above the air from the propeller. A V does the work of a tailplane and a fin with two surfaces, but needs their controls mixed. Raymer, Aircraft Design, 6th ed., pages 99 to 101. Gudmundsson, General Aviation Aircraft Design, section 11.3.",
  options: [
    { value: "body", label: "Tailplane and fin", note: "On the body" },
    { value: "v", label: "V-tail", note: "On the body" },
    { value: "u", label: "U-tail", note: "On two booms, tailplane low" },
    {
      value: "inverted-u",
      label: "Inverted U-tail",
      note: "On two booms, tailplane on top",
    },
    {
      value: "inverted-v",
      label: "Inverted V-tail",
      note: "On two booms, joined at the top",
    },
    {
      value: "leaning",
      label: "Leaning tails",
      note: "On two booms, not joined",
    },
  ],
};

/** What the airframe is made of, as plain words. No result depends on it. */
export const MATERIAL_ID = "material";

/** Needed only when the aircraft launches vertically. */
export const LIFT: ChoiceField = {
  id: "lift",
  kind: "choice",
  label: "Vertical lift arrangement",
  step: "layout",
  hint: "What holds the aircraft up before the wing does. VTOL alone does not say this, and each arrangement passes through a different transition to cruise.",
  options: [
    {
      value: "separate",
      label: "Separate lift rotors",
      note: "Lift rotors stop in cruise",
    },
    {
      value: "tilt",
      label: "Tilting front rotors",
      note: "The front pair lifts, then tilts to push. The rear pair only lifts",
    },
    {
      value: "tail-sitter",
      label: "Tail-sitter",
      note: "The whole aircraft pitches over",
    },
  ],
};

/** Needed only when motors that do not tilt lift the aircraft. */
export const LIFT_SIDE: ChoiceField = {
  id: "liftSide",
  kind: "choice",
  label: "Lift motor side",
  step: "layout",
  fallback: "above",
  hint: "Which side of the booms the lift motors sit on. Under the boom the propeller faces down, so its wash leaves without meeting the boom, but the landing gear has to be taller to keep the blades off the ground. Each motor still pushes the aircraft up. Front motors that tilt sit on the end of the boom either way.",
  options: [
    { value: "above", label: "On top", note: "Propellers face up" },
    { value: "below", label: "Underneath", note: "Propellers face down" },
  ],
};

export const LIFT_BOOMS: ChoiceField = {
  id: "liftBooms",
  kind: "choice",
  label: "Lift booms per side",
  step: "layout",
  fallback: "one",
  hint: "Each boom carries a front and a rear rotor. The outer booms mount under the wing. Only the inner pair continues to a boom-mounted tail.",
  options: [
    { value: "one", label: "One per side", note: "Four lift rotors" },
    { value: "two", label: "Two per side", note: "Eight lift rotors" },
  ],
};

/** Needed only when four motors lift the aircraft. */
export const LIFT_LAYOUT: ChoiceField = {
  id: "liftLayout",
  kind: "choice",
  label: "Lift motor layout",
  step: "layout",
  fallback: "h",
  hint: "How the four lift motors are spaced, seen from above. X puts them at the corners of a square, so they are as far apart side to side as front to rear. H lets the two distances differ to shorten the booms while keeping the rotors clear. The booms run straight front to rear in both. This sets the spacing only, not which way each propeller turns.",
  options: [
    {
      value: "x",
      label: "X layout",
      note: "Motors at the corners of a square",
    },
    {
      value: "h",
      label: "H layout",
      note: "Independent spacing along and across the wing",
    },
  ],
};
