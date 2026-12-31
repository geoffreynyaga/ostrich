import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { geometryOf } from "../model/designFields";
import { firstEstimate } from "../model/sizing";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const size = (changes: Record<string, string> = {}) =>
  firstEstimate(testStudy({ ...FLYING_WING, ...changes }).draft);
const solved = (changes: Record<string, string> = {}) => {
  const result = size(changes);
  if (result.status !== "ok")
    throw new Error(
      result.status === "failed" ? result.message : result.status
    );
  return result;
};

/** The drag of the same aircraft worked by hand: Raymer Eq. 12.23 and 12.47. */
function handLiftToDrag() {
  const { wettedM2 } = geometryOf(testStudy(FLYING_WING).draft);
  return 0.5 * Math.sqrt((Math.PI * 8 * 0.8) / ((0.005 * wettedM2!) / 2));
}

test("the estimate matches the electric sizing equation worked by hand", () => {
  // Raymer Eqs. 20.8 and 20.11 for the same aircraft, in metric units.
  const liftToDrag = handLiftToDrag();
  const battery = (120 * 9.80665) / (3.6 * 200 * 0.8 * 0.8 * liftToDrag);
  const takeoff = (5 + 1) / (1 - battery - 0.4);
  const result = solved();
  expect(result.liftToDrag).toBeCloseTo(liftToDrag, 10);
  expect(result.loadedKg).toBeCloseTo(takeoff, 8);
  expect(result.batteryKg).toBeCloseTo(battery * takeoff, 8);
  expect(result.items.reduce((sum, { kg }) => sum + kg, 0)).toBeCloseTo(
    takeoff,
    8
  );
});

test("piston and jet fuel follow the Breguet equations worked by hand", () => {
  const piston = solved({
    propulsionType: "reciprocating",
    bsfcGKwh: "304.14",
    propulsionSizing: "ratio",
    aircraftPowerToWeight: "100",
    powerplantSpecificPower: "1500",
  });
  const kgPerJoule = 0.30414 / 3.6e6;
  expect(piston.batteryKg / piston.loadedKg).toBeCloseTo(
    1 - Math.exp((-120e3 * 9.80665 * kgPerJoule) / (0.8 * handLiftToDrag())),
    6
  );
  expect(piston.requiredPowerW).toBeCloseTo(piston.loadedKg * 100, 3);

  const jet = solved({
    propulsionType: "jet",
    tsfcPerH: "1.2",
    propulsionSizing: "ratio",
    aircraftThrustToWeight: "0.35",
    powerplantThrustToWeight: "5",
  });
  expect(jet.batteryKg / jet.loadedKg).toBeCloseTo(
    1 - Math.exp(((-120 / 72) * 1.2) / handLiftToDrag()),
    6
  );
  expect(jet.requiredThrustN).toBeCloseTo(0.35 * jet.loadedKg * 9.80665, 3);
});

test("an open efficiency or an impossible mission gives a reason and no mass", () => {
  expect(size({ motorEfficiency: "" })).toMatchObject({
    status: "blocked",
    missing: [{ id: "motorEfficiency" }],
  });
  expect(size({ outboundKm: "900", returnKm: "900" })).toEqual({
    status: "failed",
    message: expect.stringContaining("No takeoff mass closes"),
  });
});

test("an estimate stays provisional until it is confirmed", async () => {
  const user = userEvent.setup();
  const { friction: _, ...rest } = FLYING_WING;
  renderDrones("/sizing", testStudy(rest));
  expect(await screen.findByText("This result waits for:")).toBeVisible();
  expect(screen.getByLabelText(/^Friction coefficient \[?/)).toHaveValue(
    "0.0055"
  );
  expect(screen.getByText("Estimate")).toBeVisible();
  expect(screen.queryByText(/Raymer/)).toBeNull();
  await user.hover(
    screen.getByRole("button", { name: "Help for Friction coefficient" })
  );
  expect(screen.getByRole("tooltip")).toHaveTextContent(/Raymer/);
  expect(
    screen.getByRole("heading", { name: "1 estimate to confirm" })
  ).toBeVisible();
  await user.click(
    screen.getByRole("button", { name: "Confirm friction coefficient" })
  );
  expect(screen.queryByText("Estimate")).toBeNull();
  expect(screen.getByText("Where the mass goes")).toBeVisible();
});
