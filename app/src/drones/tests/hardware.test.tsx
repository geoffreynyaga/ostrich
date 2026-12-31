import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import survey from "../model/designs/vtol-survey.json";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { hardwareChecks, selectedHardware } from "../model/hardware";
import { compareHardware } from "../model/hardwareComparison";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const shortMission = {
  ...FLYING_WING,
  outboundKm: "1",
  returnKm: "1",
  payloadHeight: "30",
  launchSpeed: "80",
  motorCount: "2",
  // These estimates are unnecessary when actual hardware is fitted.
  specificEnergy: "",
  propulsionShare: "",
  packPower: "",
};

test("a power system replaces estimated masses and screens each drive at the shared load", () => {
  const { draft } = testStudy({
    ...shortMission,
    hardwareId: "x2820-920-11-3700",
  });
  const kit = selectedHardware(draft)!;
  const result = evaluate(draft);
  if (result.status !== "ok") throw Error(result.status);
  expect(result.batteryKg).toBe(0.361);
  expect(result.energy.usableWh).toBeCloseTo(14.8 * 3.7 * 0.8);
  expect(
    result.items.find((item) => item.label === "Propulsion")?.kg
  ).toBeCloseTo(2 * (0.138 + 0.81 * 0.028349523125 + 0.068), 7);
  const third = evaluate(writeChoices(draft, { motorCount: "3" }));
  if (third.status !== "ok") throw Error(third.status);
  expect(third.takeoffKg).toBeGreaterThan(result.takeoffKg);
  // 552 W per drive after the electronics draw is removed, just inside
  // SunnySky's 552.04 W static test. At one drive it exceeds both limits.
  expect(hardwareChecks(kit, 2, 1124, 20).every((c) => c.passed)).toBe(true);
  expect(hardwareChecks(kit, 1, 1124, 20).some((c) => c.passed)).toBe(false);
  expect(evaluate({ ...draft, provisional: ["hardwareId"] }).status).toBe(
    "blocked"
  );
  expect(evaluate(writeChoices(draft, { hardwareId: "retired" })).status).toBe(
    "blocked"
  );
});

test("the suggested system is installed without touching other choices, and only when it fits", async () => {
  const user = userEvent.setup();
  const study = testStudy(shortMission);
  const { rows } = renderDrones("/equipment", study);
  await user.click(
    await screen.findByRole("button", { name: "Use suggested system" })
  );
  await waitFor(() =>
    expect(rows.get(study.id)!.draft.choices).toEqual({
      ...study.draft.choices,
      hardwareId: "x2820-920-11-3700",
    })
  );

  const { draft } = study;
  const best = (changes: Record<string, string>) =>
    compareHardware(writeChoices(draft, changes)).best;
  expect(best({ massLimit: "1" })).toBeNull();
  expect(best({ outboundKm: "1000" })).toBeNull();
  expect(
    compareHardware({ ...draft, provisional: ["reserveShare"] }).best
  ).toBeNull();

  // Transition is not checked, so a VTOL option can fit but is never the best.
  const vtol = compareHardware(
    testStudy({ ...survey, bodyHeight: "0.12" }).draft
  );
  expect(vtol.best).toBeNull();
  const tall = vtol.fitting.find(
    ({ kit }) => kit.id === "at5220-6s-380-18-30000-1s2p"
  );
  expect(tall?.toFix).toContain("Equipment clearance");
  const heavy = vtol.excluded.find(
    ({ kit }) => kit.id === "at8025-12s-160-24-22000"
  );
  expect(heavy?.failed).toEqual(["Battery suits the lift motors"]);
});
