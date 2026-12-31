import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { dragBuildup } from "../model/dragBuildup";
import { evaluate } from "../model/evaluate";
import { payloadPlan } from "../model/payloadFields";
import { missionConflicts, openSteps } from "../model/requirements";
import type { Draft } from "../model/study";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

test("incomplete or impossible payload entries stay unknown and are reported", () => {
  const draftOf = (choices: Record<string, string>) =>
    testStudy({ profile: "station-return", payloadMass: "5", ...choices }).draft;
  const masses = (choices: Record<string, string>) =>
    payloadPlan(draftOf(choices)).phases.map(({ massKg }) => massKg);
  expect(masses({})).toEqual([5, null, null]);
  expect(masses({ payloadMass: "-5", payloadEvent: "retain" })).toEqual([
    null,
    null,
    null,
  ]);
  const over = { payloadEvent: "deliver", deliveredMass: "6" };
  expect(missionConflicts(draftOf(over)).map(({ step }) => step)).toEqual([
    "payload",
  ]);
  expect(missionConflicts(draftOf({ ...over, deliveredMass: "5" }))).toEqual(
    []
  );
});

test("switching to No payload clears payload drag, fit checks and inputs", async () => {
  const user = userEvent.setup();
  const study = testStudy({
    ...FLYING_WING,
    payloadMass: "2",
    payloadEvent: "deliver",
    deliveredMass: "2",
    mount: "belly",
  });
  const payloadDrag = (draft: Draft) => {
    const drag = dragBuildup(draft);
    if (drag.status !== "ok") throw new Error(drag.message);
    return drag.items.find(({ id }) => id === "external-payload")?.cd0;
  };
  // Half the 200 by 150 mm face over 2 m² of wing.
  expect(payloadDrag(study.draft)).toBeCloseTo((0.5 * 0.2 * 0.15) / 2, 9);
  const { payloadLength: _, ...unsized } = study.draft.choices;
  expect(openSteps(testStudy(unsized).draft).has("payload")).toBe(true);
  const { rows } = renderDrones("/payload", study);
  await user.click(await screen.findByRole("button", { name: "No payload" }));
  expect(
    await screen.findByText(/This aircraft carries no payload/)
  ).toBeVisible();
  expect(screen.queryByLabelText(/Payload at launch/)).toBeNull();

  await vi.waitFor(() => {
    const next = rows.get(study.id)!.draft;
    expect(next.choices.payloadMass).toBe("0");
    expect(next.choices.payloadEvent).toBe("retain");
    expect(next.choices.deliveredMass).toBeUndefined();
    expect(openSteps(next).has("payload")).toBe(false);
    expect(payloadDrag(next)).toBeUndefined();
    const result = evaluate(next);
    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.evidence.some(({ id }) => id === "payload-fit")).toBe(
        false
      );
    }
  });

  await user.click(screen.getByRole("button", { name: "Carries a payload" }));
  expect(
    await screen.findByRole("textbox", { name: /^Payload at launch/ })
  ).toBeVisible();
});

const COMPLETE = {
  launch: "catapult",
  landing: "net",
  layout: "flying-wing",
  role: "delivery",
  profile: "return",
  outboundKm: "60",
  returnKm: "60",
  pack: "same",
  launchElevation: "0",
  ceiling: "120",
  ceilingDatum: "launch",
  cruiseDatum: "launch",
  outboundAltitude: "100",
  returnAltitude: "100",
  requiredTime: "90",
  timeMeasure: "deadline",
  payloadMass: "5",
  payloadEvent: "deliver",
  deliveredMass: "5",
  payloadLength: "300",
  payloadWidth: "200",
  payloadHeight: "150",
};

test("the review names what is open and links to its step", async () => {
  const user = userEvent.setup();
  renderDrones("/review", testStudy(COMPLETE));
  expect(
    await screen.findByText("1 of 23 requirements still open")
  ).toBeVisible();
  await user.click(
    within(screen.getByRole("table")).getByRole("link", { name: "Payload →" })
  );
  await user.click(screen.getByRole("radio", { name: /Inside the airframe/ }));
  await user.click(screen.getByRole("link", { name: "Review" }));
  expect(screen.getByText("All requirements entered")).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Payload" })
  ).toBeVisible();
});
