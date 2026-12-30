import { AIRFOIL_KEY } from "../model/airfoil";
import survey from "../model/designs/vtol-survey.json";
import { setupId } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { compareHardware, hardwareFlights } from "../model/hardwareComparison";
import { heldFor } from "../model/hardwareTrial";
import { runSearch, type SearchState } from "../model/search";
import type { Draft } from "../model/study";
import { testStudy } from "./renderDrones";

const OTHER = "at5220-6s-380-18-30000-1s2p";

const confirmed = testStudy(survey).draft;
const STALE = setupId(writeChoices(confirmed, { hardwareId: OTHER }));
const stale = writeChoices(confirmed, { equipmentSetup: STALE });
const { equipmentSetup: _, ...unplaced } = confirmed.choices;
const absent: Draft = { ...confirmed, choices: unplaced };

const originals = structuredClone([confirmed, stale, absent]);
afterEach(() => expect([confirmed, stale, absent]).toEqual(originals));

const isConfirmed = (draft: Draft) =>
  draft.choices.equipmentSetup === setupId(draft);

const cgOf = (draft: Draft, flights: ReturnType<typeof hardwareFlights>) => {
  const { result } = compareHardware(draft, flights).options.find(
    ({ kit }) => kit.id === OTHER
  )!;
  if (result.status !== "ok") throw new Error(result.status);
  return result.evidence.find(({ id }) => id === "cg")!;
};

/** Why a search over the wing and the kit together refused designs. */
const refusalsOf = (draft: Draft): string => {
  let last: SearchState | null = null;
  for (const state of runSearch({
    draft: writeChoices(draft, {
      searchMethod: "random",
      searchGroupPropulsion: "on",
    }),
    budget: 20,
  }))
    last = state;
  expect(last?.tried).toBe(20);
  return Object.keys(last!.refused).join("; ");
};

test("a trial keeps confirmed positions and applies every entry", () => {
  const choices = {
    hardwareId: OTHER,
    span: "3.1",
    tailplaneSpan: "0.85",
    [AIRFOIL_KEY]: "4412",
  };
  const trial = heldFor(confirmed, choices);
  expect(isConfirmed(trial)).toBe(true);
  expect(trial.choices).toEqual({
    ...confirmed.choices,
    ...choices,
    equipmentSetup: setupId(trial),
  });
});

test("a trial does not confirm stale or absent positions", () => {
  const fromStale = heldFor(stale, { hardwareId: OTHER, span: "3.1" });
  expect(stale.choices.equipmentSetup).toBe(setupId(fromStale));
  expect(isConfirmed(fromStale)).toBe(false);

  const fromAbsent = heldFor(absent, { hardwareId: OTHER, span: "3.1" });
  expect(fromAbsent.choices).not.toHaveProperty("equipmentSetup");
  expect(isConfirmed(fromAbsent)).toBe(false);
});

test("only a kit trial carries the confirmation over", () => {
  expect(isConfirmed(heldFor(confirmed, { span: "3.1" }))).toBe(true);
  expect(isConfirmed(heldFor(confirmed, { motorCount: "2" }))).toBe(false);
});

test("the kit comparison checks balance only from current positions", () => {
  const flights = hardwareFlights(confirmed);
  expect(cgOf(confirmed, flights).finding).not.toBe("not-checked");
  expect(cgOf(stale, flights).detail).toBe("Confirm positions on Equipment.");
  expect(cgOf(absent, flights).detail).toBe("Confirm positions on Equipment.");
}, 30_000);

test("the search checks hover balance only from current positions", () => {
  expect(refusalsOf(confirmed)).toContain("hover balance");
  expect(refusalsOf(stale)).not.toContain("hover balance");
  expect(refusalsOf(absent)).not.toContain("hover balance");
}, 30_000);

test("installing another kit asks for its positions again", () => {
  const installed = writeChoices(confirmed, { hardwareId: OTHER, span: "3.1" });
  expect(installed.choices.equipmentSetup).toBe(
    confirmed.choices.equipmentSetup
  );
  expect(isConfirmed(installed)).toBe(false);
});
