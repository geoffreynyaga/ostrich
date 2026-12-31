import { fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import {
  aspectRatioAtom,
  cd0Atom,
  committedStagesAtom,
  cruiseSpeedKnotsAtom,
  mtowLbAtom,
  oswaldEfficiencyAtom,
  propellerDiameterFtAtom,
  propEfficiencyClimbAtom,
  selectedEngineAtom,
  stallSpeedKcasAtom,
} from "../../../../domain/atoms";
import { carriedNumber, visibleProvenance } from "../../../../testing/readings";
import Climb from "../Climb";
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
  store.set(cruiseSpeedKnotsAtom, WORKBOOK_INPUTS.cruiseSpeedKtas);
  store.set(stallSpeedKcasAtom, WORKBOOK_INPUTS.stallSpeedKcas);
  store.set(aspectRatioAtom, WORKBOOK_INPUTS.aspectRatio);
  store.set(propEfficiencyClimbAtom, WORKBOOK_INPUTS.propEfficiencyClimb);
  store.set(oswaldEfficiencyAtom, WORKBOOK_INPUTS.oswaldEfficiency);
  store.set(cd0Atom, WORKBOOK_INPUTS.cdMin);
  store.set(propellerDiameterFtAtom, WORKBOOK_INPUTS.propellerDiameterFt);
  store.set(selectedEngineAtom, {
    number: 4,
    name: "IO-540-D",
    ratedHp: WORKBOOK_INPUTS.maxRatedPowerBhp,
    rpm: WORKBOOK_INPUTS.propellerRpm,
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
  return store;
}

test("waits for its inputs, then draws the climb with the efficiency Wing area owns", () => {
  const fresh = render(
    <Provider store={createStore()}>
      <Climb />
    </Provider>
  );
  const waiting = () =>
    screen.queryByRole("heading", { name: "This result waits for:" });
  expect(waiting()).toBeVisible();
  expect(screen.queryByRole("figure")).toBeNull();
  fresh.unmount();

  const { container } = render(
    <Provider store={confirmedStore()}>
      <Climb />
    </Provider>
  );
  expect(waiting()).toBeVisible();
  fireEvent.change(screen.getByRole("textbox", { name: /Study altitude/ }), {
    target: { value: "5000" },
  });
  expect(waiting()).toBeNull();
  expect(
    screen.getByRole("heading", { name: "Rate of climb against speed" })
  ).toBeVisible();
  expect(carriedNumber("Climb propeller efficiency")).toBe(0.7);
  expect(
    screen.queryByRole("textbox", {
      name: /Climb propeller efficiency/,
      hidden: true,
    })
  ).toBeNull();
  expect(visibleProvenance(container)).toEqual([]);
});
