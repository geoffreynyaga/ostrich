import { screen, within } from "@testing-library/react";

import vtolSurvey from "../model/designs/vtol-survey.json";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

test("Stability assumes no balance, then lists every motion of a placed aircraft", async () => {
  const { equipmentSetup: _placed, ...unplaced } = vtolSurvey;
  const waiting = renderDrones("/stability", testStudy(unplaced));
  await screen.findByText("a position for every part");
  expect(screen.queryByRole("table")).toBeNull();
  waiting.unmount();

  renderDrones("/stability", testStudy(vtolSurvey));
  const table = within(
    await screen.findByRole("table", {}, { timeout: 10_000 })
  );
  for (const term of [
    "short period",
    "phugoid",
    "roll mode",
    "Dutch roll",
    "spiral",
  ])
    expect(table.getByText(`(${term})`)).toBeInTheDocument();
  // The elevator is not sized, so its angle is asked for and not drawn.
  expect(screen.getByText(/elevator chord ratio in/)).toBeInTheDocument();
  expect(screen.queryByRole("img", { name: /Elevator angle/ })).toBeNull();
});
