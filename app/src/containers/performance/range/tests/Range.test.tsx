import { fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import {
  aspectRatioAtom,
  cd0Atom,
  climbFractionAtom,
  clMaxAtom,
  committedStagesAtom,
  cruiseAltitudeFtAtom,
  cruiseFractionAtom,
  cruisePowerFractionAtom,
  cruiseSfcAtom,
  cruiseSpeedKnotsAtom,
  designRangeKmAtom,
  mtowLbAtom,
  oswaldEfficiencyAtom,
  passengerCountAtom,
  propEfficiencyCruiseAtom,
  selectedEngineAtom,
  taxiFractionAtom,
} from "../../../../domain/atoms";
import { cellOf, numberIn, readingOf, visibleProvenance } from "../../../../testing/readings";
import Range from "../Range";
import { ENGINEERING_INPUTS } from "./fixture";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

beforeEach(() => window.localStorage.clear());

function confirmedStore() {
  const store = createStore();
  const inputs = ENGINEERING_INPUTS;
  store.set(mtowLbAtom, inputs.mtowLb);
  store.set(designRangeKmAtom, inputs.designRangeKm);
  store.set(cruiseFractionAtom, inputs.cruiseFraction);
  store.set(cruiseSpeedKnotsAtom, inputs.cruiseSpeedKtas);
  store.set(cruiseAltitudeFtAtom, inputs.cruiseAltitudeFt);
  store.set(propEfficiencyCruiseAtom, inputs.propEfficiencyCruise);
  store.set(cruisePowerFractionAtom, inputs.cruisePowerFraction);
  store.set(cruiseSfcAtom, inputs.cruiseSfc);
  store.set(clMaxAtom, inputs.clMax);
  store.set(aspectRatioAtom, 7.8);
  store.set(oswaldEfficiencyAtom, 0.7555260492234778);
  store.set(cd0Atom, inputs.cdMin);
  store.set(taxiFractionAtom, inputs.taxiFraction);
  store.set(climbFractionAtom, inputs.climbFraction);
  store.set(passengerCountAtom, inputs.passengerCount);
  store.set(selectedEngineAtom, {
    number: 1,
    name: "Test engine",
    ratedHp: inputs.maxRatedPowerBhp,
    rpm: 2700,
  });
  store.set(committedStagesAtom, {
    mtow: true,
    sref: true,
    performance: false,
    wingAndAirfoil: true,
    drag: true,
    vn: false,
    detailedWeights: false,
    wingStructural: false,
    costs: false,
  });
  return store;
}

test("range waits for confirmed inputs and is withdrawn when fuel use is reset", () => {
  const { unmount } = render(
    <Provider store={createStore()}>
      <Range />
    </Provider>
  );
  expect(readingOf("Takeoff weight")).toBeTruthy();
  expect(screen.queryByText("Range against cruise speed")).toBeNull();
  unmount();

  render(
    <Provider store={confirmedStore()}>
      <Range />
    </Provider>
  );
  expect(screen.getByText("Range against cruise speed")).toBeVisible();
  const flown = (method: string) => numberIn(cellOf(method, "Range, nm"));
  expect(flown("Constant speed, constant altitude")).toBeCloseTo(
    numberIn(readingOf("At cruise speed")),
    -1
  );
  for (const method of [
    "Constant speed, constant altitude",
    "Constant altitude, constant attitude",
    "Constant speed, constant attitude",
  ])
    expect(flown("Cruise climb at best lift-to-drag")).toBeGreaterThan(
      flown(method)
    );

  expect(visibleProvenance(document.body)).toEqual([]);
  fireEvent.click(screen.getByText("Reset range entries"));
  expect(readingOf("This sheet")).toMatch(/specific fuel consumption/i);
  expect(screen.queryByText("Range against cruise speed")).toBeNull();
});
