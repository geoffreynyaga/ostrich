import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { landingOf } from "../model/launchFields";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

test("a launch sets its own landing and keeps the recovery chosen for a catapult", async () => {
  const user = userEvent.setup();
  const study = testStudy();
  const { rows } = renderDrones("/launch", study);
  await user.click(await screen.findByRole("radio", { name: /Catapult/ }));
  await user.click(screen.getByRole("radio", { name: /Net/ }));
  await user.click(screen.getByRole("radio", { name: /VTOL/ }));
  await waitFor(() =>
    expect(rows.get(study.id)?.draft.choices).toEqual({
      launch: "vtol",
      landing: "net",
    })
  );
  expect(landingOf(rows.get(study.id)!.draft)).toBe("vertical");

  await user.click(screen.getByRole("radio", { name: /Hand launch/ }));
  await waitFor(() =>
    expect(landingOf(rows.get(study.id)!.draft)).toBe("skid")
  );
  await user.click(screen.getByRole("radio", { name: /Catapult/ }));
  expect(screen.getByRole("radio", { name: /Net/ })).toBeChecked();
});
