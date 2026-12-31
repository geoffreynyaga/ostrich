import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { geometryOf } from "../model/designFields";
import survey from "../model/designs/vtol-survey.json";
import { equipment, setupId } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { bodyToFit } from "../model/packaging";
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
  return bodyToFit(draft, geometry.body!, equipment(draft, geometry, null));
};

test("a locked width is kept, and unplaced equipment does not size the body", () => {
  const draft = writeChoices(surveyWith(TALL_PACK), { bodyHeight: "0.12" });
  const { width } = geometryOf(draft).body!;
  expect(fit({ ...draft, locked: ["bodyWidth"] })?.width).toBe(width);
  expect(
    fit({ ...draft, locked: ["bodyWidth", "bodyHeight"] })
  ).toBeNull();
  expect(
    fit({ ...draft, provisional: ["equipment.battery.x"] })
  ).toBeNull();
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
