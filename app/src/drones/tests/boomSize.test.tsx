import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import survey from "../model/designs/vtol-survey.json";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

test("a suggested boom is saved only once it is chosen", async () => {
  const user = userEvent.setup();
  const study = testStudy(survey);
  const { rows } = renderDrones("/equipment", study);
  const saved = () => rows.get(study.id)!.draft.choices;
  await user.click(await screen.findByRole("button", { name: "Booms" }));
  expect(saved()).toMatchObject({ boomOuter: "25", boomWall: "1.4" });
  await user.click(
    screen.getByRole("button", { name: /^Use the 20\.6 × 0\.76 mm/ })
  );
  await vi.waitFor(() =>
    expect(saved()).toMatchObject({
      boomOuter: "20.574",
      boomWall: "0.762",
      boomMaterial: "carbon",
    })
  );
});
