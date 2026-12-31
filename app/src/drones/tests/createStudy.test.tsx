import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { DESIGNS } from "../model/designs";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones } from "./renderDrones";

afterEach(() => setStudyStore(null));

test("a study begins from an existing design and opens on the drawing", async () => {
  const user = userEvent.setup();
  const { rows } = renderDrones("/create");
  await user.type(screen.getByLabelText("Name this drone study"), "Mapper");
  expect(screen.queryByRole("group", { name: "Design" })).toBeNull();

  await user.click(screen.getByRole("button", { name: "An existing design" }));
  await user.click(screen.getByRole("button", { name: "Hand launch" }));
  const list = within(screen.getByRole("group", { name: "Design" }));
  expect(list.queryByRole("radio", { name: /Mugin EV350/ })).toBeNull();
  await user.click(list.getByRole("radio", { name: /Raven/ }));
  await user.click(screen.getByRole("button", { name: /Create study/ }));

  await waitFor(() => expect(rows.size).toBe(1));
  const [study] = rows.values();
  expect(study.name).toBe("Mapper");
  expect(study.draft.choices).toEqual(
    DESIGNS.find(({ name }) => name.includes("Raven"))?.choices
  );
  expect(await screen.findByRole("link", { name: /^Design/ })).toHaveAttribute(
    "aria-current",
    "page"
  );
});
