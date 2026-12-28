import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import survey from "../model/designs/vtol-survey.json";
import { renderDrones, testStudy } from "./renderDrones";

const openBooms = async (choices: Record<string, string>) => {
  const user = userEvent.setup();
  const study = testStudy(choices);
  const { rows } = renderDrones("/equipment", study);
  await user.click(await screen.findByRole("button", { name: "Booms" }));
  return { user, saved: () => rows.get(study.id)?.draft.choices };
};

test("a suggested boom fills the entries only once it is chosen", async () => {
  const { user, saved } = await openBooms(survey);
  const outer = screen.getByRole("textbox", { name: /^Boom outside diameter/ });
  expect(outer).toHaveValue("25");
  expect(screen.getByRole("link", { name: "Easy Composites" })).toBeVisible();
  expect(screen.getByRole("link", { name: "3DXR" })).toBeVisible();
  await user.click(
    screen.getByRole("button", { name: /^Use the 20\.6 × 0\.76 mm/ })
  );
  expect(outer).toHaveValue("20.574");
  expect(screen.getByText("In use")).toBeVisible();
  await vi.waitFor(() =>
    expect(saved()).toMatchObject({
      boomOuter: "20.574",
      boomWall: "0.762",
      boomMaterial: "carbon",
    })
  );
});

test("a boom without settled motors names them and suggests no size", async () => {
  await openBooms({ ...survey, liftSystemId: "" });
  const panel = screen.getByRole("complementary", {
    name: "Results and entries",
  });
  expect(within(panel).getByText(/^Needs the motors that lift/)).toBeVisible();
  expect(within(panel).queryByText("Suggested boom")).toBeNull();
});

test("a boom thicker than the wing is pointed out", async () => {
  await openBooms({ ...survey, boomOuter: "60" });
  expect(
    screen.getByText(/thicker than the wing it passes through/)
  ).toBeVisible();
});
