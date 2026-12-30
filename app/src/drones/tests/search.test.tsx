import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import handLaunched from "../model/designs/hand-launched-survey.json";
import { airfoilSection } from "../../domain/airfoil";
import { AIRFOIL_KEY } from "../model/airfoil";
import { toText, toggleLock, writeChoices } from "../model/fields";
import { judge, score as scoreOf } from "../model/objectives";
import {
  runSearch,
  sameStart,
  searchKey,
  type SearchState,
} from "../model/search";
import {
  AIRFOIL_GROUP,
  groupProblem,
  HARDWARE_ID,
  POWER_GROUP,
  TAIL_GROUP,
  variablesOf,
} from "../model/searchFields";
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

test("a replay is identical and another seed is not", () => {
  expect(finish(draftWith())).toEqual(finish(draftWith()));
  expect(finish(draftWith({ searchSeed: "7" })).best).not.toEqual(
    finish(draftWith()).best
  );
});

test("bounds come from the design and the span limit", () => {
  const [span, root] = variablesOf(draftWith());
  expect(span.low).toBeCloseTo(2.8, 12);
  expect(span.high).toBe(5);
  expect([root.low, root.high]).toEqual([
    expect.closeTo(0.42, 12),
    expect.closeTo(0.78, 12),
  ]);
});

test("a locked dimension never moves", () => {
  const draft = toggleLock(draftWith(), "span");
  expect(variablesOf(draft).map(({ id }) => id)).not.toContain("span");
  const { best } = finish(draft);
  expect(best.length).toBeGreaterThan(0);
  best.forEach(({ choices }) =>
    expect(choices).not.toHaveProperty("span")
  );
});

test("every shown design passes when judged again from its text", () => {
  const draft = draftWith();
  const { best, ranked, refused, tried } = finish(draft);
  expect(best.length).toBeGreaterThan(1);
  expect(best.length).toBeLessThanOrEqual(12);
  best.forEach(({ choices, values }) => {
    const again = judge(writeChoices(draft, choices));
    expect(again.refusal).toBeNull();
    expect(again.values).toEqual(values);
  });
  const left = Object.values(refused).reduce((sum, count) => sum + count, 0);
  expect(ranked + left).toBe(tried);
  const scores = best.map(({ score }) => score);
  expect([...scores].sort((a, b) => b - a)).toEqual(scores);
});

test("the unbeaten list contains exactly the feasible designs no other design beats", () => {
  const { unbeaten, feasible } = finish(draftWith());
  expect(feasible.length).toBeGreaterThan(0);
  const worse = ([mass, , , , span]: number[], other: number[]) =>
    other[0] <= mass &&
    other[4] <= span &&
    (other[0] < mass || other[4] < span);
  const expected = feasible.filter(
    ({ values }) => !feasible.some((item) => worse(values, item.values))
  );
  const indices = (items: { index: number }[]) =>
    items.map(({ index }) => index).sort((a, b) => a - b);
  expect(indices(unbeaten)).toEqual(indices(expected));
});

test("there is no winner when nothing qualifies", () => {
  const { best, ranked } = finish(draftWith({ launchSpeed: "5" }), 40);
  expect(best).toEqual([]);
  expect(ranked).toBe(0);
});

test("using a find keeps its results, changing the mission does not", () => {
  const draft = draftWith();
  const [{ choices }] = finish(draft, 60).best;
  expect(searchKey(writeChoices(draft, choices))).toBe(searchKey(draft));
  expect(searchKey(draftWith({ payloadMass: "6" }))).not.toBe(searchKey(draft));
  expect(searchKey(draftWith({ "weight.mass": "10" }))).not.toBe(
    searchKey(draft)
  );
});

test("evolution replays, keeps locks and starts from the random designs", () => {
  const draft = toggleLock(
    draftWith({ searchMethod: "evolution" }),
    "tipChord"
  );
  const first = finish(draft, 150);
  expect(first).toEqual(finish(draft, 150));
  first.best.forEach(({ choices }) =>
    expect(choices).not.toHaveProperty("tipChord")
  );
  const random = toggleLock(draftWith(), "tipChord");
  expect(finish(draft, 10)).toEqual(finish(random, 10));
  expect(first.best).not.toEqual(finish(random, 150).best);
});

test("evolution stays between the bounds and finds what passes", () => {
  const draft = draftWith({ searchMethod: "evolution" });
  const baseline = judge(draft).values ?? [];
  const bounds = variablesOf(draft);
  const { best, tried } = finish(draft, 200);
  expect(tried).toBe(200);
  expect(best.length).toBeGreaterThan(0);
  best.forEach(({ choices, point, values, score }) => {
    point.forEach((value) => {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    });
    bounds.forEach(({ id, low, high }) => {
      expect(Number(choices[id])).toBeGreaterThanOrEqual(low - 1e-4);
      expect(Number(choices[id])).toBeLessThanOrEqual(high + 1e-4);
    });
    const again = judge(writeChoices(draft, choices));
    expect(again.refusal).toBeNull();
    expect(scoreOf(draft, baseline, values)).toBe(score);
  });
});

test("methods are compared only from the same start", () => {
  const random = draftWith();
  const evolution = draftWith({ searchMethod: "evolution" });
  expect(sameStart(random, evolution)).toBe(true);
  expect(sameStart(random, draftWith({ span: "4.2" }))).toBe(false);
  expect(sameStart(random, draftWith({ searchSeed: "3" }))).toBe(false);
});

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
  await vi.waitFor(() => expect(reports.at(-1)?.done).toBe(true));
  const last = reports.filter(({ state }) => state).at(-1)?.state;
  expect(last).toEqual(finish(spec.draft));
});

test("a find can be pinned without changing the current design", async () => {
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
  const [first] = await screen.findAllByRole("button", {
    name: /from above/,
  });
  await user.click(first);
  expect(screen.getByRole("button", { name: "Resume" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Keep and pin" }));
  await vi.waitFor(() => expect(rows.get(study.id)?.pins).toHaveLength(1));
  expect(rows.get(study.id)?.draft.choices.span).toBe("4");
});

const SURVEY = {
  ...handLaunched,
  [AIRFOIL_KEY]: "4415",
};
const surveyWith = (changes: Record<string, string> = {}): Draft =>
  testStudy({ ...SURVEY, ...changes }).draft;
const ids = (draft: Draft) => variablesOf(draft).map(({ id }) => id);

test("only the wing moves until another group is turned on", () => {
  expect(ids(surveyWith())).toEqual(["span", "rootChord", "tipChord"]);
  expect(
    ids(surveyWith({ searchGroupWing: "off", searchGroupTail: "on" }))
  ).toEqual([
    "tailplanePosition",
    "tailplaneSpan",
    "tailplaneRoot",
    "tailplaneTip",
  ]);
  expect(
    ids(
      surveyWith({
        searchGroupPropulsion: "on",
        searchGroupAirfoil: "on",
      })
    )
  ).toEqual(["span", "rootChord", "tipChord", HARDWARE_ID, AIRFOIL_KEY]);
});

test("a group that cannot vary says what it needs", () => {
  const wingOnly = draftWith({ searchGroupTail: "on" });
  expect(groupProblem(wingOnly, TAIL_GROUP)?.reason).toBe(
    "This layout has no tailplane"
  );
  expect(ids(wingOnly)).not.toContain("tailplaneSpan");
  expect(
    groupProblem(surveyWith({ [AIRFOIL_KEY]: "" }), AIRFOIL_GROUP)
  ).toEqual({ reason: "Choose an airfoil first", step: "airfoil" });
  expect(groupProblem(surveyWith({ hardwareId: "" }), POWER_GROUP)?.step).toBe(
    "equipment"
  );
});

test("a tailless wing is not offered a section that pitches down more", () => {
  const options = variablesOf(
    draftWith({ [AIRFOIL_KEY]: "23112", searchGroupAirfoil: "on" })
  ).find(({ id }) => id === AIRFOIL_KEY)?.options;
  expect(options).toEqual(["23112", "0012"]);
});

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
    expect(searchKey(writeChoices(draft, choices))).toBe(searchKey(draft));
  });
}, 30_000);

test("the tail keeps the tail volume of the current design", () => {
  const { refused, feasible } = finish(
    surveyWith({ searchGroupWing: "off", searchGroupTail: "on" }),
    30
  );
  expect(refused["Tail volume below the current design"]).toBeGreaterThan(0);
  expect(feasible.length).toBeGreaterThan(0);
}, 30_000);

test("a point on the chart selects a design and only Apply changes the study", async () => {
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

  expect(
    await screen.findByRole("checkbox", { name: "Tailplane" })
  ).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Start search" }));
  const [point] = await screen.findAllByRole("button", {
    name: /best design:/,
  });
  await user.click(point);
  expect(screen.getByRole("columnheader", { name: "Change" })).toBeVisible();
  expect(rows.get(study.id)?.draft.choices.span).toBe("4");

  await user.click(screen.getByRole("button", { name: /^Apply design/ }));
  await vi.waitFor(() =>
    expect(rows.get(study.id)?.draft.choices.span).not.toBe("4")
  );
}, 30_000);
