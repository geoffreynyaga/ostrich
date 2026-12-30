import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { geometryOf } from "../model/designFields";
import survey from "../model/designs/vtol-survey.json";
import { equipment, setupId } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { compareHardware } from "../model/hardwareComparison";
import { bodyRails, bodyToFit, clashes } from "../model/packaging";
import type { Draft } from "../model/study";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const TALL_PACK = "at5220-6s-380-18-30000-1s2p";
const HEAVY_12S = "at8025-12s-160-24-22000";

const surveyWith = (hardwareId: string) =>
  writeChoices(testStudy(survey).draft, { hardwareId });

const fit = (draft: Draft) => {
  const geometry = geometryOf(draft);
  const parts = equipment(draft, geometry, null);
  return {
    geometry,
    parts,
    size: bodyToFit(draft, geometry.body!, parts),
    outside: clashes(draft, geometry, parts).filter(({ message }) =>
      message.includes("extends outside the body")
    ),
  };
};

test("the suggested body takes a battery wider and taller than it was", () => {
  const draft = surveyWith(HEAVY_12S);
  const before = fit(draft);
  expect(before.outside.map(({ ids }) => ids)).toEqual([["battery"]]);
  const { width, height } = before.size!;
  const after = fit(
    writeChoices(draft, {
      bodyWidth: String(width),
      bodyHeight: String(height),
    })
  );
  expect(after.outside).toEqual([]);
  expect(after.size).toBeNull();
  const battery = after.parts.find(({ id }) => id === "battery")!;
  const x = battery.point[0] * 1000;
  expect(
    bodyRails(after.geometry.body!, battery).some(
      ([low, high]) => low <= x && x <= high
    )
  ).toBe(true);
});

test("a locked width is kept, and unplaced equipment does not size the body", () => {
  const draft = surveyWith(TALL_PACK);
  const { width } = geometryOf(draft).body!;
  expect(fit({ ...draft, locked: ["bodyWidth"] }).size?.width).toBe(width);
  expect(
    fit({ ...draft, locked: ["bodyWidth", "bodyHeight"] }).size
  ).toBeNull();
  expect(
    fit({ ...draft, provisional: ["equipment.battery.x"] }).size
  ).toBeNull();
});

test("clearance and balance failures do not exclude a power system", () => {
  const { options, fitting } = compareHardware(testStudy(survey).draft);
  const optionFor = (id: string) => options.find(({ kit }) => kit.id === id)!;
  expect(optionFor(TALL_PACK).toFix).toContain("Equipment clearance");
  expect(fitting).toContain(optionFor(TALL_PACK));

  const heavy = optionFor(HEAVY_12S);
  expect(heavy.toFix).toContain("Longitudinal centre of gravity");
  expect(heavy.failed).toEqual(["Battery suits the lift motors"]);
});

test("confirming the layout of a newly selected system shows its CG alert", async () => {
  const user = userEvent.setup();
  // Choosing a system writes only its ID, so the layout is unconfirmed here.
  renderDrones("/equipment", testStudy(surveyWith(HEAVY_12S).choices));
  expect(await screen.findByText("Expand to fit all equipment")).toBeVisible();
  expect(screen.queryByText(/^CG \d+% too far/)).toBeNull();
  await user.click(screen.getByText(/^Confirm layout/));
  expect(screen.getByText(/^CG \d+% too far forward$/)).toBeVisible();
});

test("Fuselage enlarges the body, which lets the battery move clear the CG alert", async () => {
  const user = userEvent.setup();
  const heavy = surveyWith(HEAVY_12S);
  const study = testStudy({
    ...heavy.choices,
    equipmentSetup: setupId(heavy),
  });
  const { rows } = renderDrones("/fuselage", study);
  const choices = () => rows.get(study.id)!.draft.choices;

  expect(
    await screen.findByText(/^No battery position fixes this/)
  ).toBeVisible();
  await user.click(screen.getByText("Expand to fit all equipment"));
  expect(Number(choices().bodyWidth)).toBeGreaterThan(0.172);
  expect(screen.queryByText("Expand to fit all equipment")).toBeNull();

  await user.click(screen.getByText("Move the battery"));
  expect(screen.queryByText(/^CG \d+% too far/)).toBeNull();
  expect(Number(choices()["equipment.battery.x"])).toBeGreaterThan(60);
});
