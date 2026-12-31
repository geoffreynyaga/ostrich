import { fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import {
  aspectRatioAtom,
  cd0Atom,
  clMaxAtom,
  committedStagesAtom,
  mtowLbAtom,
  quantityStatusesAtom,
  resetQuantitiesAtom,
  stallSpeedKcasAtom,
  wingLoadingOverrideAtom,
} from "../../domain/atoms";
import { layoutInputsAtom } from "../../domain/layoutInputs";
import { carriedNumber, numberIn, readingOf } from "../../testing/readings";
import DragAnalysis from "./DragAnalysis";

function sizedStore() {
  const store = createStore();
  store.set(mtowLbAtom, 3859);
  store.set(clMaxAtom, 1.6);
  store.set(stallSpeedKcasAtom, 61);
  store.set(aspectRatioAtom, 7.8);
  store.set(wingLoadingOverrideAtom, 22.69);
  return store;
}

test("works out drag for the current wing, then sends it back to wing sizing", () => {
  const store = sizedStore();
  store.set(cd0Atom, 0.02522);
  store.set(resetQuantitiesAtom, ["cd0"]);
  store.set(committedStagesAtom, (now) => ({ ...now, sref: true }));
  store.set(layoutInputsAtom, { wFuselageFt: 4.2 });
  render(
    <Provider store={store}>
      <DragAnalysis />
    </Provider>
  );
  expect(carriedNumber("Wing area")).toBeCloseTo(3859 / 22.69 / 10.7639, 2);
  // Raymer, Table 6.3, for a light twin of this weight.
  expect(carriedNumber("Fuselage length")).toBeCloseTo(8.411, 2);

  const gearDrag = () => numberIn(readingOf("Landing gear"));
  const enter = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label, { selector: "input" }), {
      target: { value },
    });
  enter(/^Tyre width/, "12");
  enter(/^Tyre diameter/, "24");
  const narrow = gearDrag();
  enter(/^Tyre width/, "14");
  expect(gearDrag()).toBeGreaterThan(narrow);
  expect(store.get(layoutInputsAtom)).toEqual({
    wFuselageFt: 4.2,
    tyreWidthIn: 14,
    tyreDiameterIn: 24,
  });
  enter(/^Tyre width/, "-4");
  expect(store.get(layoutInputsAtom)).not.toHaveProperty("tyreWidthIn");
  fireEvent.click(screen.getByRole("button", { name: "Reset drag entries" }));
  expect(store.get(layoutInputsAtom)).toEqual({ wFuselageFt: 4.2 });

  fireEvent.click(screen.getByRole("button", { name: "Confirm drag" }));
  expect(store.get(cd0Atom)).not.toBeCloseTo(0.02522, 5);
  expect(store.get(quantityStatusesAtom).cd0).toBe("confirmed");
  expect(store.get(committedStagesAtom)).toMatchObject({
    sref: false,
    drag: true,
  });
});
