import { cruiseSection, type CruiseSection } from "../../compute/cruiseSection";
import { airfoilSection } from "../../domain/airfoil";
import { AIRFOIL_KEY, selectedAirfoil, wingReynolds } from "./airfoil";
import {
  breakConflict,
  breaksOf,
  geometryOf,
  ROOT_CHORD,
  TAILPLANE,
  THICKNESS,
  TIP_CHORD,
  workingAreas,
  type Geometry,
} from "./designFields";
import type { Evaluation } from "./evaluate";
import { MAX_LIFT } from "./evidenceFields";
import { readChoice, readNumber, toText, writeChoices } from "./fields";
import { meanChord, type Station } from "./geometry";
import { judge, score, usedObjectives, OBJECTIVES } from "./objectives";
import {
  HARDWARE_ID,
  METHOD,
  SEED,
  TAIL_GROUP,
  variablesOf,
  varies,
  type Variable,
} from "./searchFields";
import { heldFor } from "./hardwareTrial";
import type { SearchSpec } from "./searchSpec";
import { FRICTION } from "./sizingFields";
import type { Draft } from "./study";

export * from "./searchSpec";

export const SHOWN = 12;
/** Shapes closer than this share of every range count as the same find. */
const ALIKE = 0.08;

export interface Candidate {
  /** Place in the order tried. The current design is 0. */
  index: number;
  /** Entries as typed text, so a candidate can be entered exactly. */
  choices: Record<string, string>;
  /** Position in each range, from 0 to 1. */
  point: number[];
  values: number[];
  score: number;
}

export interface SearchState {
  tried: number;
  /** Reason to count, for designs that could not be ranked. */
  refused: Record<string, number>;
  ranked: number;
  baseline: { values: number[]; refusal: string | null };
  /** Best first, each a clearly different shape. */
  best: Candidate[];
  /** Indexes no ranked design beats on every objective in use. */
  unbeaten: { index: number; values: number[] }[];
  /** Every ranked design, in the order tried. */
  feasible: Candidate[];
}

/** A repeatable stream of numbers from 0 up to 1 (mulberry32). */
export function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) % 2 ** 32;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

export interface Trial {
  choices: Record<string, string>;
  point: number[];
  values: number[] | null;
  refusal: string | null;
  score: number | null;
}

/** What the airfoils and the tail are measured against. */
interface Reference {
  /** Null for a section that cannot hold the cruise lift. */
  sections: Map<string, CruiseSection | null>;
  section: string;
  friction: number;
  maxLift: number;
  tail: {
    volume: number;
    /** Furthest aft its trailing edge may reach at the root, m. */
    end: number;
  } | null;
}

/** Tail area times its arm, over wing area times mean chord. */
function tailVolume({ areaM2, mac, surfaces }: Geometry): number | null {
  const tail = surfaces.find(({ id }) => id === TAILPLANE.id);
  if (!tail || !areaM2 || !mac) return null;
  const own = meanChord(tail.stations);
  const arm = own.x + own.chord / 4 - (mac.x + mac.chord / 4);
  return (workingAreas(tail).level * arm) / (areaM2 * mac.chord);
}

function tailReference(geometry: Geometry): Reference["tail"] {
  const volume = tailVolume(geometry);
  const root = geometry.surfaces.find(({ id }) => id === TAILPLANE.id)
    ?.stations[0];
  const { body } = geometry;
  return volume === null || !root || !body
    ? null
    : {
        volume,
        end: Math.max(body.noseX + body.length, root.x + root.chord),
      };
}

/**
 * Cuts a sampled tail back to its root chord and to the end of the body, then
 * widens it towards the volume to keep. Raymer, 6th ed., Eq. 6.29: at a fixed
 * arm the volume follows the tail area, and so the span.
 */
function fitTail(
  draft: Draft,
  variables: Variable[],
  choices: Record<string, string>,
  { volume, end }: NonNullable<Reference["tail"]>
): void {
  const { root, tip, position, span } = TAILPLANE;
  const read = (id: string) => Number(choices[id] ?? draft.choices[id]);
  const chord = read(root.id);
  if (tip.id in choices)
    choices[tip.id] = toText(Math.min(read(tip.id), chord));
  if (position.id in choices)
    choices[position.id] = toText(Math.min(read(position.id), end - chord));
  const widest = variables.find(({ id }) => id === span.id)?.high;
  const now = tailVolume(geometryOf(writeChoices(draft, choices)));
  if (widest === undefined || now === null || now <= 0 || now >= volume) return;
  // Rounded up, so that the typed entry still holds the volume.
  const needed = Math.ceil(((read(span.id) * volume) / now) * 1e4) / 1e4;
  choices[span.id] = toText(Math.min(needed, widest));
}

function referenceFor(
  draft: Draft,
  variables: Variable[],
  { energy }: Evaluation
): Reference {
  const geometry = geometryOf(draft);
  const options = variables.find(({ id }) => id === AIRFOIL_KEY)?.options ?? [];
  const flow = wingReynolds(draft, geometry);
  const phases = energy.packs.flatMap((pack) => pack.phases);
  const minutes = phases.reduce((sum, phase) => sum + phase.minutes, 0);
  const cruiseCl =
    phases.reduce(
      (sum, phase) => sum + phase.liftCoefficient * phase.minutes,
      0
    ) / minutes;
  const read = (field: typeof FRICTION) => {
    const reading = readNumber(draft, field);
    return reading.status === "ok" ? reading.value : NaN;
  };
  return {
    sections: new Map(
      flow
        ? options.map((name) => [
            name,
            cruiseSection(name, {
              reynolds: flow.macRe,
              mach: flow.mach,
              cruiseCl,
            }),
          ])
        : []
    ),
    section: selectedAirfoil(draft).designation,
    friction: read(FRICTION),
    maxLift: read(MAX_LIFT),
    tail: varies(draft, TAIL_GROUP) ? tailReference(geometry) : null,
  };
}

/** Sweep of the quarter-chord line from root to tip, as a cosine. */
function cosSweep(stations: Station[]): number {
  const root = stations[0];
  const tip = stations[stations.length - 1];
  const back = tip.x + tip.chord / 4 - root.x - root.chord / 4;
  return Math.cos(Math.atan2(back, tip.y));
}

/**
 * The entries that follow from another section: its thickness, the drag it
 * adds over the wing and the lift it adds before the stall. Null when either
 * section cannot hold the cruise lift.
 */
function sectionChoices(
  draft: Draft,
  name: string,
  { sections, section, friction, maxLift }: Reference
): Record<string, string> | null {
  const from = sections.get(section);
  const to = sections.get(name);
  if (!from || !to) return null;
  if (name === section) return {};
  const thickness = {
    [THICKNESS.id]: toText(airfoilSection(name).thicknessToChord * 100, 1),
  };
  const geometry = geometryOf(writeChoices(draft, thickness));
  if (!geometry.wing || !geometry.areaM2 || !geometry.wettedM2) return null;
  const drag =
    ((to.cdCruise - from.cdCruise) * geometry.areaM2) / geometry.wettedM2;
  // Raymer, 6th ed., Eq. 12.15.
  const lift = 0.9 * (to.clMax - from.clMax) * cosSweep(geometry.wing.stations);
  return {
    ...thickness,
    [FRICTION.id]: toText(friction + drag, 6),
    [MAX_LIFT.id]: toText(maxLift + lift),
  };
}

/** Turns a point between the bounds into entries and judges them. */
export function tryPoint(
  draft: Draft,
  variables: Variable[],
  baseline: number[],
  sampled: number[],
  reference: Reference
): Trial {
  const choices: Record<string, string> = {};
  const point = variables.map(({ id, low, high, options }, axis) => {
    if (!options) {
      choices[id] = toText(low + sampled[axis] * (high - low));
      return sampled[axis];
    }
    const at = Math.min(
      options.length - 1,
      Math.floor(sampled[axis] * options.length)
    );
    choices[id] = options[at];
    return (at + 0.5) / options.length;
  });
  const refuse = (refusal: string): Trial => ({
    choices,
    point,
    values: null,
    refusal,
    score: null,
  });

  if (reference.tail) fitTail(draft, variables, choices, reference.tail);
  const name = choices[AIRFOIL_KEY];
  if (name) {
    const follow = sectionChoices(
      writeChoices(draft, choices),
      name,
      reference
    );
    if (!follow) return refuse("Airfoil cannot hold the cruise lift");
    Object.assign(choices, follow);
  }
  const next = heldFor(draft, choices);
  const chords = [
    ROOT_CHORD,
    ...breaksOf(draft).map(({ chord }) => chord),
    TIP_CHORD,
  ].map(({ id }) => Number(next.choices[id]));
  if (chords.some((chord, at) => at > 0 && chord > chords[at - 1]))
    return refuse("Wing widens towards the tip");
  if (breakConflict(next)) return refuse("Wing breaks out of order");
  if (reference.tail) {
    const volume = tailVolume(geometryOf(next));
    // Compared to the precision of the typed entries.
    if (volume === null || volume < reference.tail.volume - 1e-6)
      return refuse("Tail volume below the current design");
  }
  const { values, refusal } = judge(next);
  return {
    choices,
    point,
    values,
    refusal,
    score: values && !refusal ? score(draft, baseline, values) : null,
  };
}

const alike = (a: Trial | Candidate, b: Trial | Candidate) =>
  a.point.every((value, axis) => Math.abs(value - b.point[axis]) < ALIKE) &&
  [HARDWARE_ID, AIRFOIL_KEY].every((id) => a.choices[id] === b.choices[id]);

/** True when `a` is at least as good as `b` throughout and better once. */
function beats(draft: Draft, a: number[], b: number[]): boolean {
  const gains = usedObjectives(draft).map((objective) => {
    const at = OBJECTIVES.indexOf(objective);
    return objective.better * (a[at] - b[at]);
  });
  return gains.every((gain) => gain >= 0) && gains.some((gain) => gain > 0);
}

/** Adds one trial to the running result. */
export function record(
  draft: Draft,
  state: SearchState,
  trial: Trial
): SearchState {
  const index = state.tried + 1;
  const { choices, point, values, refusal, score: total } = trial;
  if (refusal || !values || total === null) {
    const reason = refusal ?? "Not ranked";
    return {
      ...state,
      tried: index,
      refused: {
        ...state.refused,
        [reason]: (state.refused[reason] ?? 0) + 1,
      },
    };
  }
  const found: Candidate = { index, choices, point, values, score: total };
  const rival = state.best.some(
    (item) => item.score >= total && alike(item, trial)
  );
  const best = rival
    ? state.best
    : [...state.best.filter((item) => !alike(item, trial)), found]
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, SHOWN);
  const beaten = state.unbeaten.some((item) =>
    beats(draft, item.values, values)
  );
  const unbeaten = beaten
    ? state.unbeaten
    : [
        ...state.unbeaten.filter((item) => !beats(draft, values, item.values)),
        { index, values },
      ];
  return {
    ...state,
    tried: index,
    ranked: state.ranked + 1,
    best,
    unbeaten,
    feasible: [...state.feasible, found],
  };
}

export const seedOf = (draft: Draft): number => {
  const seed = readNumber(draft, SEED);
  return seed.status === "ok" ? seed.value : 0;
};

/** Evenly spread random points between the bounds. */
function* sweep(
  draft: Draft,
  variables: Variable[],
  baseline: number[],
  reference: Reference
): Generator<Trial, void> {
  const random = randomFrom(seedOf(draft));
  for (;;)
    yield tryPoint(
      draft,
      variables,
      baseline,
      variables.map(() => random()),
      reference
    );
}

/** Step length, crossover share and members per variable, as in Storn and Price. */
const STEP = 0.5;
const CROSSOVER = 0.9;
const MEMBERS_PER_VARIABLE = 5;

/** Folds a coordinate that stepped past a bound back inside. */
const reflect = (value: number): number => {
  if (value < 0) return -value;
  return value > 1 ? 2 - value : value;
};

/** A design that passes every check always replaces one that does not. */
const replaces = (next: Trial, current: Trial): boolean =>
  current.score === null ||
  (next.score !== null && next.score >= current.score);

/**
 * Differential evolution (Storn and Price 1997, DE/rand/1/bin). Each new design
 * is one member moved along the difference between two others, then mixed with
 * the member it may replace. It begins with the same designs as the sweep.
 */
function* evolve(
  draft: Draft,
  variables: Variable[],
  baseline: number[],
  reference: Reference
): Generator<Trial, void> {
  const random = randomFrom(seedOf(draft));
  const members: Trial[] = [];
  const size = MEMBERS_PER_VARIABLE * variables.length;
  while (members.length < size) {
    const trial = tryPoint(
      draft,
      variables,
      baseline,
      variables.map(() => random()),
      reference
    );
    members.push(trial);
    yield trial;
  }
  const pick = (except: number[]): number => {
    let at = Math.floor(random() * size);
    while (except.includes(at)) at = (at + 1) % size;
    return at;
  };
  for (let target = 0; ; target = (target + 1) % size) {
    const a = pick([target]);
    const b = pick([target, a]);
    const c = pick([target, a, b]);
    const forced = Math.floor(random() * variables.length);
    const point = members[target].point.map((own, axis) => {
      const crossed = random() < CROSSOVER || axis === forced;
      return crossed
        ? reflect(
            members[a].point[axis] +
              STEP * (members[b].point[axis] - members[c].point[axis])
          )
        : own;
    });
    const trial = tryPoint(draft, variables, baseline, point, reference);
    if (replaces(trial, members[target])) members[target] = trial;
    yield trial;
  }
}

/**
 * Judges the current design and then one new design at a time until the budget
 * is spent, giving the running result after each. It depends on the spec alone,
 * so a replay repeats it exactly.
 */
export function* runSearch({
  draft,
  budget,
}: SearchSpec): Generator<SearchState, void> {
  const current = judge(draft);
  if (!current.values || current.result.status !== "ok") return;
  let state: SearchState = {
    tried: 0,
    refused: {},
    ranked: 0,
    baseline: { values: current.values, refusal: current.refusal },
    best: [],
    unbeaten: [],
    feasible: [],
  };
  yield state;
  const variables = variablesOf(draft);
  const method = readChoice(draft, METHOD) === "evolution" ? evolve : sweep;
  const trials = method(
    draft,
    variables,
    current.values,
    referenceFor(draft, variables, current.result)
  );
  while (state.tried < budget) {
    const { value } = trials.next();
    if (!value) return;
    state = record(draft, state, value);
    yield state;
  }
}
