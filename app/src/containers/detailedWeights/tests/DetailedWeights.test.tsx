import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import {
  emptyWeightFractionAtom,
  fuelFractionAtom,
  mtowLbAtom,
  passengerCountAtom,
  pilotCountAtom,
} from "../../../domain/atoms";
import { layoutInputsAtom } from "../../../domain/layoutInputs";
import { cellOf, numberIn, readingOf } from "../../../testing/readings";
import DetailedWeights from "../DetailedWeights";

test("weighs the current design and shares its geometry with the layout", () => {
  const store = createStore();
  store.set(mtowLbAtom, 4000);
  store.set(emptyWeightFractionAtom, 0.62);
  store.set(fuelFractionAtom, 0.15);
  store.set(passengerCountAtom, 6);
  store.set(pilotCountAtom, 1);
  store.set(layoutInputsAtom, { tyreWidthIn: 7 });
  render(
    <Provider store={store}>
      <DetailedWeights />
    </Provider>
  );
  const average = (component: string) =>
    numberIn(cellOf(component, "Average, lb"));

  expect(screen.getByText(/2,480 lb assumed/)).toBeVisible();
  expect(readingOf("Fuel")).toBe("600 lb");
  expect(readingOf("Passengers")).toBe("1,080 lb");
  expect(readingOf("Payload")).toBe("300 lb");
  expect(readingOf("Crew")).toBe("200 lb");
  // Raymer: a thousandth of the takeoff weight.
  expect(average("Hydraulic system")).toBe(4);
  act(() => store.set(mtowLbAtom, 3000));
  expect(average("Hydraulic system")).toBe(3);

  const enter = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label, { selector: "input" }), {
      target: { value },
    });
  enter(/^Fuselage width/, "4");
  enter(/^Fuel tanks/, "2");
  enter(/^Leading edge datum/, "2.6");
  const before = {
    fuselage: average("Fuselage"),
    fuel: average("Fuel system"),
    balance: numberIn(readingOf("MTOW")),
  };
  enter(/^Fuselage width/, "5.2");
  enter(/^Fuel tanks/, "4");
  enter(/^Leading edge datum/, "3.1");
  expect(average("Fuselage")).toBeGreaterThan(before.fuselage);
  expect(average("Fuel system")).toBeGreaterThan(before.fuel);
  expect(numberIn(readingOf("MTOW"))).toBeLessThan(before.balance);
  expect(store.get(layoutInputsAtom)).toEqual({
    tyreWidthIn: 7,
    wFuselageFt: 5.2,
    nTanks: 4,
    leDistanceM: 3.1,
  });

  enter(/^Fuselage width/, "");
  enter(/^Fuel tanks/, "2.5");
  expect(store.get(layoutInputsAtom)).toEqual({
    tyreWidthIn: 7,
    leDistanceM: 3.1,
  });
  fireEvent.click(screen.getByRole("button", { name: "Reset geometry" }));
  expect(store.get(layoutInputsAtom)).toEqual({ tyreWidthIn: 7 });
});
