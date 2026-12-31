import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { geometryOf } from "../model/designFields";
import { isShaped, sizeOf } from "../model/sectionEdits";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const SHAPED = {
  ...FLYING_WING,
  layout: "conventional",
  dihedral: "2",
  thickness: "12",
  bodyShape: "sections",
  bodyLength: "1.6",
  bodyWidth: "0.16",
  bodyHeight: "0.2",
  bodyNose: "0.5",
  bodySections:
    "0 30 30 100 0; 20 100 100 50 0; 60 100 100 50 0; 100 20 20 100 40",
};

/** Opens the step, and reads one section back from the saved study in mm. */
async function open(choices: Record<string, string> = SHAPED) {
  const { rows } = renderDrones("/fuselage", testStudy(choices));
  await screen.findByRole("group", { name: /from the side/ });
  const saved = (index: number) => {
    const { body } = geometryOf([...rows.values()][0].draft);
    if (!isShaped(body)) throw Error("No cross-sections.");
    const size = sizeOf(body, body.sections[index]);
    return Object.fromEntries(
      Object.entries(size).map(([key, metres]) => [
        key,
        Math.round(metres * 1000),
      ])
    );
  };
  return { saved, user: userEvent.setup() };
}
const handle = (name: string) => screen.getByRole("slider", { name });

test("each handle changes its own size and leaves the opposite edge", async () => {
  const { saved, user } = await open();
  handle("Width of the cross-section").focus();
  await user.keyboard("{PageUp}");
  await waitFor(() => expect(saved(1).width).toBe(170));
  expect(screen.getByLabelText("Body width m")).toHaveValue("0.17");
  expect(saved(2).width).toBe(160);

  handle("Top of the cross-section").focus();
  await user.keyboard("{PageUp}");
  await waitFor(() => expect(saved(1).height).toBe(210));
  expect(saved(1).centre).toBe(5);

  handle("Corner radius of the cross-section").focus();
  await user.keyboard("{PageDown}");
  await waitFor(() => expect(saved(1).radius).toBe(30));

  const before = saved(1).along;
  handle("Distance of the cross-section from the nose").focus();
  await user.keyboard("{ArrowRight}");
  await waitFor(() => expect(saved(1).along).toBeGreaterThan(before));
  expect(saved(2).along).toBe(960);
});
