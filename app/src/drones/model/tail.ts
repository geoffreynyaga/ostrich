import { readChoice } from "./fields";
import { LAUNCH } from "./launchFields";
import { LAYOUT, LIFT, TAIL } from "./layoutFields";
import type { Draft } from "./study";

export type Tail =
  | "body" | "v" | "u" | "inverted-u" | "inverted-v"
  | "leaning";

/** Whether the layout has a tail to choose. A tail-sitter stands on its own. */
export const asksTail = (draft: Draft): boolean =>
  readChoice(draft, LAYOUT) === "conventional" &&
  !(
    readChoice(draft, LAUNCH) === "vtol" &&
    readChoice(draft, LIFT) === "tail-sitter"
  );

export const tailOf = (draft: Draft): Tail =>
  asksTail(draft)
    ? ((readChoice(draft, TAIL) as Tail | null) ?? "body")
    : "body";

/** Whether two booms from the wing carry the tail. */
export const onBooms = (draft: Draft): boolean =>
  ["u", "inverted-u", "inverted-v", "leaning"].includes(tailOf(draft));

/** Whether two sloping surfaces do the work of a tailplane and a fin. */
export const isVee = (draft: Draft): boolean =>
  ["v", "inverted-v", "leaning"].includes(tailOf(draft));
