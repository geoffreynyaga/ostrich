import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { configurationConflicts } from "../model/components";
import { startsOf } from "../model/starts";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

test("contradictory landings are reported", () => {
  const conflicts = (choices: Record<string, string>) =>
    configurationConflicts(testStudy(choices).draft).length;
  expect(conflicts({ launch: "catapult", landing: "vertical" })).toBe(1);
  expect(conflicts({ launch: "vtol", landing: "vertical" })).toBe(0);
  expect(
    conflicts({ launch: "vtol", lift: "tail-sitter", landing: "wheels" })
  ).toBe(0);
});

test("going back to change the launch keeps the layout", async () => {
  const user = userEvent.setup();
  const study = testStudy({ launch: "vtol" });
  const { rows } = renderDrones("/layout", study);
  await user.click(await screen.findByRole("radio", { name: /Canard/ }));
  expect(screen.getByText("Vertical lift, not chosen")).toBeVisible();

  await user.click(screen.getByRole("link", { name: "← Launch" }));
  await user.click(screen.getByRole("radio", { name: /Hand launch/ }));
  await user.click(screen.getByRole("link", { name: "Layout →" }));
  expect(screen.getByRole("radio", { name: /Canard/ })).toBeChecked();
  expect(screen.queryByText("Vertical lift arrangement")).toBeNull();
  await waitFor(() =>
    expect(rows.get(study.id)?.draft.choices).toEqual({
      launch: "hand",
      layout: "canard",
    })
  );
});

test("a study can let go of the aircraft it started from", async () => {
  const user = userEvent.setup();
  const copied = testStudy({
    layout: "conventional",
    referenceAirframe: "decode2",
  });
  const { span, rootChord } = startsOf(copied.draft).preview.choices;
  const study = testStudy({
    ...copied.draft.choices,
    span,
    rootChord: "0.5",
    "equipment.battery.x": "100",
  });
  expect(rootChord).not.toBe("0.5");
  const { rows } = renderDrones("/design", study);
  await screen.findByText("Dimensions of Decode-2");
  await user.click(
    screen.getByRole("button", { name: "Calculate from the mission" })
  );
  await waitFor(() =>
    expect(rows.get(study.id)?.draft.choices).toEqual({
      layout: "conventional",
      referenceAirframe: "mission",
      rootChord: "0.5",
    })
  );

  const spanFor = (from: Record<string, string>, payloadMass: string) => {
    const { choices } = startsOf(testStudy({ ...from, payloadMass }).draft)
      .preview;
    return Number(choices.span);
  };
  const { choices } = rows.get(study.id)!.draft;
  expect(spanFor(choices, "5")).toBeGreaterThan(spanFor(choices, "1"));
  const kept = copied.draft.choices;
  expect(spanFor(kept, "5")).toBe(spanFor(kept, "1"));
});
