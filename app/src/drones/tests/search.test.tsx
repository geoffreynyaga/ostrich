import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import handLaunched from "../model/designs/hand-launched-survey.json";
import { airfoilSection } from "../../domain/airfoil";
import { AIRFOIL_KEY } from "../model/airfoil";
import { geometryOf } from "../model/designFields";
import { toText, writeChoices } from "../model/fields";
import { meanChord } from "../model/geometry";
import { judge } from "../model/objectives";
import { runSearch, type SearchState } from "../model/search";
import { variablesOf } from "../model/searchFields";
import type { Draft } from "../model/study";
import { searchLoop, type SearchReport } from "../state/searchLoop";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => {
  setStudyStore(null);
  vi.unstubAllGlobals();
});

const CHOICES = {
  ...FLYING_WING,
  mount: "belly",
  rootChord: "0.6",
  tipChord: "0.4",
  searchMethod: "random",
  searchReach: "30",
  "weight.mass": "60",
  "weight.span": "30",
};
const draftWith = (changes: Record<string, string> = {}): Draft =>
  testStudy({ ...CHOICES, ...changes }).draft;

function finish(draft: Draft, budget = 120): SearchState {
  let last: SearchState | null = null;
  for (const state of runSearch({ draft, budget })) last = state;
  if (!last) throw new Error("The search gave nothing.");
  return last;
}

test("pausing holds the search and resuming gives the same end", async () => {
  const spec = { draft: draftWith(), budget: 120 };
  const reports: SearchReport[] = [];
  const handle = searchLoop((report) => reports.push(report));
  handle({ type: "start", spec });
  handle({ type: "pause" });
  const held = reports.length;
  await new Promise((resolve) => {
    setTimeout(resolve, 30);
  });
  expect(reports).toHaveLength(held);
  handle({ type: "resume" });
  await vi.waitFor(() => expect(reports.at(-1)?.done).toBe(true), 20_000);
  const last = reports.filter(({ state }) => state).at(-1)?.state;
  expect(last).toEqual(finish(spec.draft));
}, 30_000);

const SURVEY = {
  ...handLaunched,
  [AIRFOIL_KEY]: "4415",
};
const surveyWith = (changes: Record<string, string> = {}): Draft =>
  testStudy({ ...SURVEY, ...changes }).draft;
test("another airfoil carries its thickness, friction and lift", () => {
  const draft = surveyWith({
    searchGroupWing: "off",
    searchGroupAirfoil: "on",
    searchMethod: "random",
  });
  const { feasible } = finish(draft, 12);
  const same = feasible.find(({ choices }) => choices[AIRFOIL_KEY] === "4415");
  expect(same?.choices).toEqual({ [AIRFOIL_KEY]: "4415" });
  const other = feasible.find(({ choices }) => choices[AIRFOIL_KEY] !== "4415");
  expect(other?.choices.thickness).toBe(
    toText(
      airfoilSection(other!.choices[AIRFOIL_KEY]).thicknessToChord * 100,
      1
    )
  );
  expect(other?.choices.friction).not.toBe(draft.choices.friction);
  expect(other?.choices.maxLift).not.toBe(draft.choices.maxLift);
  feasible.forEach(({ choices, values }) => {
    expect(judge(writeChoices(draft, choices)).values).toEqual(values);
  });
}, 30_000);

/** Tail area times its arm, over wing area times mean chord. */
function tailVolume(draft: Draft): number {
  const { areaM2, mac, surfaces } = geometryOf(draft);
  const { stations } = surfaces.find(({ id }) => id === "tailplane")!;
  const own = meanChord(stations);
  const [root, tip] = stations;
  const tailM2 = (root.chord + tip.chord) * tip.y;
  const arm = own.x + own.chord / 4 - mac!.x - mac!.chord / 4;
  return (tailM2 * arm) / (areaM2! * mac!.chord);
}

test("every accepted tail keeps the tail volume of the current design", () => {
  const draft = surveyWith({ searchGroupWing: "off", searchGroupTail: "on" });
  const { refused, feasible } = finish(draft, 30);
  expect(refused["Tail volume below the current design"]).toBeGreaterThan(0);
  expect(feasible.length).toBeGreaterThan(0);
  const least = tailVolume(draft) - 1e-6;
  for (const { choices } of feasible)
    expect(tailVolume(writeChoices(draft, choices))).toBeGreaterThanOrEqual(
      least
    );
}, 30_000);

test("a tailless wing is not offered a section that pitches down more", () => {
  const sections = (draft: Draft) =>
    variablesOf(draft).find(({ id }) => id === AIRFOIL_KEY)?.options;
  const on = { [AIRFOIL_KEY]: "23112", searchGroupAirfoil: "on" };
  const tailless = sections(draftWith(on));
  expect(tailless).toEqual(expect.arrayContaining(["23112", "0012"]));
  expect(tailless).not.toContain("4412");
  expect(sections(surveyWith(on))).toContain("4412");
});

test("a find can be pinned without changing the design, then applied", async () => {
  class InlineWorker {
    onmessage: ((event: { data: SearchReport }) => void) | null = null;

    private handle = searchLoop((data) => this.onmessage?.({ data }));

    postMessage(request: Parameters<typeof this.handle>[0]) {
      this.handle(request);
    }

    terminate() {
      this.onmessage = null;
    }
  }
  vi.stubGlobal("Worker", InlineWorker);
  const user = userEvent.setup();
  const study = testStudy(CHOICES);
  const { rows } = renderDrones("/search", study);
  await user.click(await screen.findByRole("button", { name: "Start search" }));
  const [point] = await screen.findAllByRole("button", {
    name: /best design:/,
  });
  await user.click(point);
  const found = within(screen.getByRole("region", { name: /^Design \d+/ }));
  const shown = found
    .getAllByRole("row", { name: /^(Span|Root chord|Tip chord)/ })
    .map((row) => parseFloat(within(row).getAllByRole("cell")[2].textContent!));
  const dimensions = ({ choices }: Draft) =>
    [choices.span, choices.rootChord, choices.tipChord].map(Number);

  await user.click(found.getByRole("button", { name: "Keep and pin" }));
  await vi.waitFor(() => expect(rows.get(study.id)?.pins).toHaveLength(1));
  const { draft, pins, revisions } = rows.get(study.id)!;
  expect(dimensions(draft)).toEqual([4, 0.6, 0.4]);
  const pinned = revisions.find(({ id }) => id === pins[0])!;
  expect(dimensions(pinned.draft)).toEqual(
    shown.map((value) => expect.closeTo(value, 2))
  );

  await user.click(found.getByRole("button", { name: /^Apply design/ }));
  await vi.waitFor(() =>
    expect(dimensions(rows.get(study.id)!.draft)).toEqual(
      dimensions(pinned.draft)
    )
  );
  expect(dimensions(pinned.draft)).not.toEqual([4, 0.6, 0.4]);
}, 30_000);
