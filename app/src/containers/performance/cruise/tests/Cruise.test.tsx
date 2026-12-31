import { fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import {
  aerodynamicCentreMacAtom,
  aspectRatioAtom,
  cd0Atom,
  clAtMinimumDragAtom,
  clMaxAtom,
  committedStagesAtom,
  cruiseAltitudeFtAtom,
  cruisePowerFractionAtom,
  cruiseSpeedKnotsAtom,
  mainGearMacAtom,
  mtowLbAtom,
  oswaldEfficiencyAtom,
  propEfficiencyCruiseAtom,
  sectionMomentCoefficientAtom,
  selectedEngineAtom,
  stallAngleDegAtom,
  tailArmFtAtom,
  taperRatioAtom,
  thrustArmFtAtom,
  thrustLineOffsetFtAtom,
} from "../../../../domain/atoms";
import { visibleProvenance } from "../../../../testing/readings";
import Cruise from "../Cruise";
import { WORKBOOK_INPUTS } from "./fixture";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

beforeEach(() => window.localStorage.clear());

function confirmedStore() {
  const store = createStore();
  store.set(mtowLbAtom, WORKBOOK_INPUTS.mtowLb);
  store.set(cruiseAltitudeFtAtom, WORKBOOK_INPUTS.cruiseAltitudeFt);
  store.set(cruiseSpeedKnotsAtom, WORKBOOK_INPUTS.cruiseSpeedKtas);
  store.set(propEfficiencyCruiseAtom, WORKBOOK_INPUTS.propEfficiencyCruise);
  store.set(cruisePowerFractionAtom, WORKBOOK_INPUTS.cruisePowerFraction);
  store.set(clMaxAtom, WORKBOOK_INPUTS.clMax);
  store.set(aspectRatioAtom, 7.8);
  store.set(oswaldEfficiencyAtom, 0.7555260492234778);
  store.set(taperRatioAtom, 0.45);
  store.set(cd0Atom, WORKBOOK_INPUTS.cdMin);
  store.set(clAtMinimumDragAtom, WORKBOOK_INPUTS.clAtMinimumDrag);
  store.set(sectionMomentCoefficientAtom, WORKBOOK_INPUTS.wingMomentCoefficient);
  store.set(stallAngleDegAtom, WORKBOOK_INPUTS.stallAngleDeg);
  store.set(tailArmFtAtom, WORKBOOK_INPUTS.tailArmFt);
  store.set(thrustArmFtAtom, WORKBOOK_INPUTS.thrustArmFt);
  store.set(thrustLineOffsetFtAtom, WORKBOOK_INPUTS.thrustLineOffsetFt);
  store.set(aerodynamicCentreMacAtom, WORKBOOK_INPUTS.aerodynamicCentreMac);
  store.set(mainGearMacAtom, WORKBOOK_INPUTS.mainGearMac);
  store.set(selectedEngineAtom, {
    number: 4,
    name: "IO-540-D",
    ratedHp: WORKBOOK_INPUTS.maxRatedPowerBhp,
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

function fillEntries() {
  const values = {
    "cr-cruisePowerFraction": "0.73",
    "cr-bankAngleDeg": "40",
    "cr-forwardCgMac": "0.15",
    "cr-aftCgMac": "0.4",
  };
  Object.entries(values).forEach(([id, value]) =>
    fireEvent.change(document.querySelector(`#${id}`)!, { target: { value } })
  );
}

test("waits for its inputs, draws the cruise, and withholds it again after a reset", () => {
  const fresh = render(
    <Provider store={createStore()}>
      <Cruise />
    </Provider>
  );
  const waiting = () =>
    screen.queryByRole("heading", { name: "This result waits for:" });
  const figure = () =>
    screen.queryByRole("heading", { name: "Drag and thrust against airspeed" });
  expect(waiting()).toBeVisible();
  expect(figure()).toBeNull();
  fresh.unmount();

  const { container } = render(
    <Provider store={confirmedStore()}>
      <Cruise />
    </Provider>
  );
  fillEntries();
  expect(waiting()).toBeNull();
  expect(figure()).toBeVisible();
  expect(visibleProvenance(container)).toEqual([]);

  const forward = container.querySelector("#cr-forwardCgMac")!;
  fireEvent.change(forward, { target: { value: "0.41" } });
  expect(figure()).toBeNull();
  fireEvent.change(forward, { target: { value: "0.15" } });
  expect(figure()).toBeVisible();

  fireEvent.click(screen.getByText("Reset cruise entries"));
  expect(waiting()).toBeVisible();
  expect(figure()).toBeNull();
});
