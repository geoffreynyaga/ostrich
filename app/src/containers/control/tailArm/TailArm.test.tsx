import { fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import {
  aspectRatioAtom,
  clMaxAtom,
  horizontalTailAreaM2Atom,
  mtowLbAtom,
  quantityStatusesAtom,
  stallSpeedKcasAtom,
  tailArmMAtom,
  verticalTailAreaM2Atom,
  wingLoadingOverrideAtom,
} from "../../../domain/atoms";
import { cellOf } from "../../../testing/readings";
import TailArm from "./TailArm";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

beforeEach(() => window.localStorage.clear());

function sizedStore() {
  const store = createStore();
  store.set(mtowLbAtom, 3859);
  store.set(clMaxAtom, 1.6);
  store.set(stallSpeedKcasAtom, 61);
  store.set(aspectRatioAtom, 7.8);
  store.set(wingLoadingOverrideAtom, 22.69);
  return store;
}

const METHODS = [
  /Share of the fuselage length/,
  /Least area, without the fin/,
  /Least area for the tailplane/,
  /Least area for the fin/,
  /Least area for both/,
];

const row = (method: RegExp) => {
  const read = (column: RegExp) => Number(cellOf(method, column));
  return {
    arm: read(/^Arm/),
    tailplane: read(/^Tailplane/),
    fin: read(/^Fin/),
    wetted: read(/^Wetted/),
  };
};

test("compares tail arms and hands on only the one that was chosen", () => {
  const store = sizedStore();
  render(
    <Provider store={store}>
      <TailArm />
    </Provider>
  );
  const status = () => store.get(quantityStatusesAtom);
  const best = row(/Least area for both/);
  for (const method of METHODS) {
    const { tailplane, fin, wetted } = row(method);
    expect(tailplane).toBeGreaterThan(0);
    expect(fin).toBeGreaterThan(0);
    // This method minimizes the area every row is costed on.
    expect(wetted).toBeGreaterThanOrEqual(best.wetted);
  }
  expect(status().tailArmFt).toBeUndefined();

  fireEvent.click(
    screen.getByRole("button", { name: "Use least area for both" })
  );
  expect(status()).toMatchObject({
    tailArmFt: "confirmed",
    horizontalTailAreaM2: "confirmed",
    verticalTailAreaM2: "confirmed",
  });
  expect(store.get(tailArmMAtom)).toBeCloseTo(best.arm, 2);
  expect(store.get(horizontalTailAreaM2Atom)).toBeCloseTo(best.tailplane, 2);
  expect(store.get(verticalTailAreaM2Atom)).toBeCloseTo(best.fin, 2);
  const wingArea = 3859 / 22.69 / 10.7639104;
  const meanChord = Math.sqrt(wingArea / 7.8);
  // Gudmundsson, Table 11-4: a tailplane volume of 0.8 for a light twin.
  expect((best.arm * best.tailplane) / (meanChord * wingArea)).toBeCloseTo(
    0.8,
    2
  );

  // A later edit leaves the arm in use alone until it is chosen again.
  const before = store.get(tailArmMAtom);
  fireEvent.change(screen.getByLabelText("Tailplane volume"), {
    target: { value: "1" },
  });
  expect(store.get(tailArmMAtom)).toBe(before);
  fireEvent.click(screen.getByRole("button", { name: /^Use \d/ }));
  expect(store.get(tailArmMAtom)).toBeGreaterThan(before);
});
