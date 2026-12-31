import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import {
  aspectRatioAtom,
  cd0Atom,
  clMaxAtom,
  committedStagesAtom,
  cruiseSpeedKnotsAtom,
  engineCountAtom,
  hubDiameterRatioAtom,
  mtowLbAtom,
  oswaldEfficiencyAtom,
  propellerDiameterFtAtom,
  propEfficiencyCruiseAtom,
  propEfficiencyTakeoffAtom,
  rollingFrictionAtom,
  selectedEngineAtom,
  stallSpeedKcasAtom,
  takeoffGearDragAtom,
  vmaxKnotsAtom,
  wingLoadingOverrideAtom,
} from "../../../../domain/atoms";
import { numberIn, readingOf, visibleProvenance } from "../../../../testing/readings";
import TakeOff from "../TakeOff";
import { WORKBOOK_INPUTS } from "./fixture";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

beforeEach(() => window.localStorage.clear());

const ENTRY_KEY = "kenya-one:takeoff:entry:v2";

function renderValidTakeoff() {
  window.localStorage.setItem(
    ENTRY_KEY,
    JSON.stringify({
      propEfficiencyMax: WORKBOOK_INPUTS.propEfficiencyMax,
      rollingCl: WORKBOOK_INPUTS.rollingCl,
      propEfficiencyRapid: WORKBOOK_INPUTS.propEfficiencyRapid,
      obstacleHeightFt: WORKBOOK_INPUTS.obstacleHeightFt,
    })
  );
  const store = createStore();
  store.set(mtowLbAtom, WORKBOOK_INPUTS.mtowLb);
  store.set(clMaxAtom, WORKBOOK_INPUTS.clMax);
  store.set(stallSpeedKcasAtom, WORKBOOK_INPUTS.stallSpeedKcas);
  store.set(aspectRatioAtom, WORKBOOK_INPUTS.aspectRatio);
  store.set(vmaxKnotsAtom, WORKBOOK_INPUTS.maxSpeedKcas);
  store.set(cruiseSpeedKnotsAtom, WORKBOOK_INPUTS.cruiseSpeedKcas);
  store.set(propEfficiencyCruiseAtom, WORKBOOK_INPUTS.propEfficiencyCruise);
  store.set(propEfficiencyTakeoffAtom, WORKBOOK_INPUTS.propEfficiencyTakeoff);
  store.set(engineCountAtom, WORKBOOK_INPUTS.engineCount);
  store.set(oswaldEfficiencyAtom, WORKBOOK_INPUTS.oswaldEfficiency);
  store.set(cd0Atom, WORKBOOK_INPUTS.cdMin);
  store.set(propellerDiameterFtAtom, WORKBOOK_INPUTS.propellerDiameterFt);
  store.set(hubDiameterRatioAtom, WORKBOOK_INPUTS.hubDiameterRatio);
  store.set(
    wingLoadingOverrideAtom,
    WORKBOOK_INPUTS.mtowLb / (WORKBOOK_INPUTS.wingAreaM2 * 10.7639)
  );
  store.set(rollingFrictionAtom, WORKBOOK_INPUTS.groundFrictionCoefficient);
  store.set(
    takeoffGearDragAtom,
    WORKBOOK_INPUTS.cdTakeoff - WORKBOOK_INPUTS.cdMin
  );
  store.set(selectedEngineAtom, {
    number: 4,
    name: "IO-540-D",
    ratedHp: WORKBOOK_INPUTS.maxRatedPowerBhp / WORKBOOK_INPUTS.engineCount,
    rpm: 2700,
  });
  store.set(committedStagesAtom, {
    mtow: true,
    sref: true,
    performance: false,
    wingAndAirfoil: false,
    drag: false,
    vn: false,
    detailedWeights: false,
    wingStructural: false,
    costs: false,
  });
  render(
    <Provider store={store}>
      <TakeOff />
    </Provider>
  );
  return store;
}

const shown = (label: string) => numberIn(readingOf(label));

/** A column of the integration table, found by its header. */
function stepColumn(name: string) {
  const header = screen.getByRole<HTMLTableCellElement>("columnheader", {
    name,
    hidden: true,
  });
  return [...header.closest("table")!.tBodies[0].rows].map((row) =>
    numberIn(row.cells[header.cellIndex].textContent!)
  );
}

test("a fresh takeoff waits for its owners and marks the propeller size as an estimate", () => {
  const store = createStore();
  store.set(selectedEngineAtom, {
    number: 1,
    name: "Example 180",
    ratedHp: 180,
    rpm: 2700,
  });
  render(
    <Provider store={store}>
      <TakeOff />
    </Provider>
  );

  expect(readingOf("Wing area")).toMatch(/efficiency on the run/i);
  expect(readingOf("Takeoff weight")).toMatch(/takeoff weight/i);
  expect(screen.queryByText("Ground run by three methods")).toBeNull();

  // D = Kp·P^¼ for three blades at 180 hp, Raymer table 10.4.
  const diameter = screen.getByLabelText(/^Propeller diameter/, {
    selector: "input",
  });
  expect(Number((diameter as HTMLInputElement).value)).toBeCloseTo(5.86, 2);
  expect(diameter).toHaveAccessibleDescription("Estimate.");
  fireEvent.click(
    screen.getByRole("button", { name: "Confirm Propeller diameter" })
  );
  expect(diameter).not.toHaveAccessibleDescription("Estimate.");
});

test("the takeoff result follows the propeller and is withdrawn when it is invalid", () => {
  const store = renderValidTakeoff();

  // The summary's run is the integration's distance at the liftoff speed.
  const run = shown("Ground run");
  const distances = stepColumn("S, ft");
  const liftoff = distances.findIndex((at) => Math.abs(at - run) <= 0.5);
  expect(stepColumn("V, kt")[liftoff]).toBeCloseTo(shown("Liftoff speed"), 0);

  const distance = shown("Takeoff distance");
  expect(visibleProvenance(document.body)).toEqual([]);
  expect(distance).toBeGreaterThan(run);
  const cruiseAt = (speed: number) =>
    act(() => { store.set(cruiseSpeedKnotsAtom, speed); });
  for (const limit of [WORKBOOK_INPUTS.stallSpeedKcas, WORKBOOK_INPUTS.maxSpeedKcas]) {
    cruiseAt(limit);
    expect(screen.queryByText("Ground run by three methods")).toBeNull();
    cruiseAt(WORKBOOK_INPUTS.cruiseSpeedKcas);
    expect(shown("Takeoff distance")).toBe(distance);
  }
  const diameter = screen.getByLabelText(/^Propeller diameter/, {
    selector: "input",
  });
  fireEvent.change(diameter, { target: { value: "8" } });
  expect(shown("Takeoff distance")).toBeLessThan(distance);
  expect(shown("Takeoff distance")).toBeGreaterThan(0);

  fireEvent.change(diameter, { target: { value: "0" } });
  expect(readingOf("This sheet")).toMatch(/propeller diameter/i);
  expect(screen.queryByText("Ground run by three methods")).toBeNull();
});
