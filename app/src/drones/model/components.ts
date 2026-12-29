import { ruledOut } from "./engine";
import { optionLabel, readChoice } from "./fields";
import { GEAR } from "./landingGear";
import { landingField, landingOf, LAUNCH } from "./launchFields";
import { LAYOUT, LIFT } from "./layoutFields";
import { hasLiftRotors } from "./liftSystem";
import { PROPULSION_TYPE } from "./sizingFields";
import type { Draft } from "./study";
import { onBooms, tailOf, type Tail } from "./tail";

export interface Component {
  /** Fixed by the component's role, so later choices can refer to it. */
  id: string;
  parent: string | null;
  label: string;
}

const LAYOUT_PARTS: Record<string, Component[]> = {
  "flying-wing": [
    { id: "wing", parent: null, label: "Wing" },
    { id: "elevons", parent: "wing", label: "Elevons" },
  ],
  bwb: [
    { id: "wing", parent: null, label: "Wing" },
    { id: "centre-body", parent: "wing", label: "Centre body" },
    { id: "elevons", parent: "wing", label: "Elevons" },
  ],
  canard: [
    { id: "body", parent: null, label: "Body" },
    { id: "wing", parent: "body", label: "Main wing" },
    { id: "foreplane", parent: "body", label: "Foreplane" },
    { id: "fin", parent: "body", label: "Fin" },
  ],
  tandem: [
    { id: "body", parent: null, label: "Body" },
    { id: "wing", parent: "body", label: "Rear wing" },
    { id: "frontWing", parent: "body", label: "Front wing" },
    { id: "fin", parent: "body", label: "Fin" },
  ],
  conventional: [
    { id: "body", parent: null, label: "Body" },
    { id: "wing", parent: "body", label: "Main wing" },
    { id: "tailplane", parent: "body", label: "Tailplane" },
    { id: "fin", parent: "body", label: "Fin" },
  ],
};

const BOOM_FINS: Component = { id: "fin", parent: "booms", label: "Fins" };
const V_TAIL: Component = { id: "tailplane", parent: "body", label: "V-tail" };

/** What replaces the tailplane and fin of a conventional layout. */
const TAIL_PARTS: Record<Tail, Component[] | null> = {
  body: null,
  v: [V_TAIL],
  u: [BOOM_FINS, { id: "tailplane", parent: "booms", label: "Tailplane" }],
  "inverted-u": [
    BOOM_FINS,
    { id: "tailplane", parent: "fin", label: "Tailplane" },
  ],
  "inverted-v": [{ ...V_TAIL, parent: "booms", label: "Inverted V-tail" }],
  leaning: [{ ...V_TAIL, parent: "booms", label: "Leaning tails" }],
};

/** The parts the chosen layout, launch and landing call for. */
export function componentsOf(draft: Draft): Component[] {
  const usual = LAYOUT_PARTS[readChoice(draft, LAYOUT) ?? ""];
  if (!usual) return [];
  const tail = TAIL_PARTS[tailOf(draft)];
  const parts = tail
    ? [
        ...usual.slice(0, 2),
        ...(onBooms(draft)
          ? [{ id: "booms", parent: "wing", label: "Tail booms" }]
          : []),
        ...tail,
      ]
    : usual;
  const root = parts[0].id;
  const extra: Component[] = [];
  if (readChoice(draft, LAUNCH) === "vtol") {
    const lift = readChoice(draft, LIFT);
    extra.push({
      id: "lift-system",
      parent: root,
      label: lift ? optionLabel(LIFT, lift) : "Vertical lift, not chosen",
    });
  }
  if (
    readChoice(draft, LAUNCH) === "wheels" ||
    landingOf(draft) === "wheels"
  )
    extra.push({ id: "landing-gear", parent: root, label: "Landing gear" });
  const gear = hasLiftRotors(draft) && readChoice(draft, GEAR);
  if (gear)
    extra.push({
      id: "landing-gear",
      parent: root,
      label: gear === "legs" ? "Landing legs" : "Landing studs",
    });
  if (landingOf(draft) === "parachute")
    extra.push({ id: "parachute", parent: root, label: "Parachute" });
  return [...parts, ...extra];
}

export interface Conflict {
  message: string;
  step: string;
}

/** Combinations whose parts contradict each other, whatever their size. */
export function configurationConflicts(draft: Draft): Conflict[] {
  const field = landingField(draft);
  const conflicts =
    field && draft.choices.landing && !landingOf(draft)
      ? [{ step: "launch", message: "Choose a net or parachute for catapult recovery." }]
      : [];
  const power = readChoice(draft, PROPULSION_TYPE);
  const refusal = power && ruledOut(draft, PROPULSION_TYPE.id, power);
  return refusal
    ? [...conflicts, { step: "equipment", message: refusal }]
    : conflicts;
}
