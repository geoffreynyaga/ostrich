import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { briefSuggestions } from "../model/onboarding";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

test("a brief stays a note until the proposed choices are confirmed", async () => {
  const user = userEvent.setup();
  const study = testStudy({ cruiseSpeed: "72" });
  const { rows } = renderDrones("/mission", study);
  const note =
    "Carry 5 kg, fly 20 km each way on the same battery. Hand launch.";
  await user.type(await screen.findByLabelText("Brief"), note);
  await user.click(screen.getByRole("button", { name: "Apply brief" }));
  expect(screen.getByText("Suggested from your brief")).toBeVisible();
  await waitFor(() =>
    expect(rows.get(study.id)?.draft.choices).toEqual({
      cruiseSpeed: "72",
      brief: note,
    })
  );
  await user.click(
    screen.getByRole("button", { name: "Confirm suggested entries" })
  );
  expect(screen.getByRole("radio", { name: /Out and back/ })).toBeChecked();
  await waitFor(() =>
    expect(rows.get(study.id)?.draft.choices).toEqual({
      cruiseSpeed: "72",
      brief: note,
      payloadMass: "5",
      outboundKm: "20",
      returnKm: "20",
      pack: "same",
      launch: "hand",
      profile: "return",
    })
  );
});

test("suggestions leave entered and locked fields alone and never guess a distance", () => {
  const suggested = (choices: Record<string, string>, locked: string[] = []) =>
    Object.fromEntries(
      briefSuggestions({ ...testStudy(choices).draft, locked }).map(
        ({ id, value }) => [id, value]
      )
    );
  expect(
    suggested(
      {
        brief:
          "Carry 4 kg or carry 8 kg. Survey 12 km each way. Fly for 2 hours.",
        role: "custom",
        outboundKm: "30",
      },
      ["returnKm"]
    )
  ).toEqual({
    profile: "return",
    requiredTime: "120",
    timeMeasure: "endurance",
  });
  expect(
    suggested({ brief: "Fly 200 km away and come back with the same battery." })
  ).toEqual({ profile: "return", outboundKm: "200", pack: "same" });
});
