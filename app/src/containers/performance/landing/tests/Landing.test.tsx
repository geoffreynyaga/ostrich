import { fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import {
  approachSpeedRatioAtom,
  committedStagesAtom,
  fuelFractionAtom,
  hubDiameterRatioAtom,
  mtowLbAtom,
  propellerDiameterFtAtom,
  selectedEngineAtom,
} from "../../../../domain/atoms";
import { numberIn, readingOf, visibleProvenance } from "../../../../testing/readings";
import Landing from "../Landing";
import { WORKBOOK_INPUTS } from "./fixture";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

beforeEach(() => window.localStorage.clear());

function renderLanding() {
  const store = createStore();
  store.set(mtowLbAtom, WORKBOOK_INPUTS.mtowLb);
  store.set(fuelFractionAtom, WORKBOOK_INPUTS.fuelFraction);
  store.set(approachSpeedRatioAtom, WORKBOOK_INPUTS.approachSpeedRatio);
  store.set(propellerDiameterFtAtom, WORKBOOK_INPUTS.propellerDiameterFt);
  store.set(hubDiameterRatioAtom, WORKBOOK_INPUTS.hubDiameterRatio);
  store.set(committedStagesAtom, (current) => ({
    ...current,
    mtow: true,
    sref: true,
  }));
  store.set(selectedEngineAtom, {
    number: 4,
    name: "IO-540-D",
    ratedHp: WORKBOOK_INPUTS.maxRatedPowerBhp,
    rpm: 2700,
  });
  return render(
    <Provider store={store}>
      <Landing />
    </Provider>
  );
}

function fillRequired(container: HTMLElement) {
  const values = {
    brakingFriction: WORKBOOK_INPUTS.brakingFriction,
    approachAngleDeg: WORKBOOK_INPUTS.approachAngleDeg,
    obstacleHeightFt: WORKBOOK_INPUTS.obstacleHeightFt,
    clMaxLanding: WORKBOOK_INPUTS.clMaxLanding,
    landingLiftCoefficient: WORKBOOK_INPUTS.landingLiftCoefficient,
    landingDragCoefficient: WORKBOOK_INPUTS.landingDragCoefficient,
  };
  Object.entries(values).forEach(([field, value]) => {
    const input = container.querySelector(`#ld-${field}`)!;
    fireEvent.change(input, {
      target: { value: String(value) },
    });
  });
  const estimates = screen.queryByRole("button", {
    name: /^Confirm (all|this estimate)/,
  });
  if (estimates) fireEvent.click(estimates);
}

test("the landing result follows the runway and is withdrawn when nothing stops it", () => {
  const { container } = renderLanding();
  const change = (field: string, value: string) =>
    fireEvent.change(container.querySelector(`#ld-${field}`)!, {
      target: { value },
    });
  const roll = () => numberIn(readingOf("Ground roll"));

  expect(readingOf("This sheet")).toMatch(/braking friction/i);
  expect(screen.queryByText("Distance by segment")).toBeNull();

  fillRequired(container);
  expect(screen.getByText("Distance by segment")).toBeVisible();
  // 1.3 × the stall speed after the mission fuel is burned.
  const landingWeightLb =
    WORKBOOK_INPUTS.mtowLb * (1 - WORKBOOK_INPUTS.fuelFraction);
  const stallKt =
    Math.sqrt(
      (2 * landingWeightLb) /
        (0.002378 * WORKBOOK_INPUTS.wingAreaFt2 * WORKBOOK_INPUTS.clMaxLanding)
    ) / 1.688;
  expect(numberIn(readingOf("Approach speed"))).toBeCloseTo(1.3 * stallKt, 1);

  expect(visibleProvenance(document.body)).toEqual([]);
  const dry = roll();
  change("brakingFriction", "0.15");
  expect(roll()).toBeGreaterThan(dry);
  const fromStaticThrust = roll();

  // Idle power alone cannot give a thrust, so it needs its efficiency too.
  change("idlePowerBhp", "100");
  expect(readingOf("This sheet")).toMatch(/idle/i);
  change("idlePropEfficiency", "0.4");
  expect(roll()).toBeGreaterThan(fromStaticThrust);
  change("idlePowerBhp", "");
  change("idlePropEfficiency", "");

  change("brakingFriction", "0.001");
  expect(screen.getByRole("alert")).toHaveTextContent(
    /do not produce a stopping solution/i
  );
  expect(screen.queryByText("Distance by segment")).toBeNull();

  change("brakingFriction", "");
  expect(readingOf("This sheet")).toMatch(/braking friction/i);
});
