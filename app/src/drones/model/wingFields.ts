import type { ChoiceField } from "./fields";

/** How the bending of the wing gets across the body. */
export type WingHold = "frames" | "tube" | "tubes";

export const WING_HOLD: ChoiceField = {
  id: "wingHold",
  kind: "choice",
  step: "equipment",
  label: "Wings held by",
  hint: "How each wing is fixed to the body, and so what carries its bending across. The wing itself always stops at the skin of the body. Frames leave the body clear for equipment but have to carry all of the bending, so they are usually heavier than a tube straight through. Lift area, span and mean chord still count the wing to the centreline, which is the usual convention.",
  options: [
    {
      value: "frames",
      label: "Fittings on body frames",
      note: "Nothing passes through the body. Heavier",
    },
    {
      value: "tube",
      label: "One tube through the body",
      note: "The spar runs through, with a peg behind it",
    },
    {
      value: "tubes",
      label: "Two tubes through the body",
      note: "Common on small foam aircraft",
    },
  ],
};
export const WING_PARTS: ChoiceField = {
  id: "wingParts",
  kind: "choice",
  step: "equipment",
  label: "Parts in each wing",
  hint: "Two parts are shorter to carry, and to mould or print, and they meet at the lift boom. The joint adds mass and has to pass the bending on. No span is known above which a wing has to be split, so go by your transport case and the size of your mould or printer.",
  options: [
    { value: "one", label: "One part", note: "Body to tip" },
    {
      value: "two",
      label: "An inner and an outer part",
      note: "They join at the lift boom",
    },
  ],
};

export type BoomMount = "between" | "under";

export const BOOM_MOUNT: ChoiceField = {
  id: "boomMount",
  kind: "choice",
  step: "equipment",
  label: "Boom meets the wing",
  hint: "A boom inside the wing takes the place of the spar there, so the spar stops on each side of it and a joint piece carries the load around. A boom under the wing leaves the spar whole, and the lift motors sit lower.",
  options: [
    {
      value: "between",
      label: "Between the two parts",
      note: "Inside a wing-shaped joint piece",
    },
    {
      value: "under",
      label: "Under the wing",
      note: "Clamped in a saddle",
    },
  ],
};
