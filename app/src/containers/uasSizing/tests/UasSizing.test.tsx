import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import {
  aircraftTypeAtom,
  committedStagesAtom,
  fuelFractionAtom,
  mtowLbAtom,
  pilotCountAtom,
} from "../../../domain/atoms";
import { readingOf } from "../../../testing/readings";
import UasSizing from "../UasSizing";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

/** Gundlach Example 3.1, two-stroke. */
const EXAMPLE_3_1 = {
  payloadLb: "100",
  avionicsLb: "0",
  structureFraction: "0.25",
  subsystemsFraction: "0.05",
  aircraftPowerToWeight: "0.05",
  powerplantPowerToWeight: "1",
  enduranceH: "24",
  airspeedKt: "90",
  liftToDrag: "15",
  bsfc: "1",
  propellerEfficiency: "0.6",
};

const input = (field: string) =>
  document.getElementById(`uas-${field}`) as HTMLInputElement;
const type = (field: string, value: string) =>
  fireEvent.change(input(field), { target: { value } });
const weighs = (text: string) =>
  screen.findByRole("heading", {
    level: 1,
    name: `Takeoff weight comes to ${text}`,
  });

test("sizes Gundlach Example 3.1 from the entries and carries it forward", async () => {
  const store = createStore();
  store.set(aircraftTypeAtom, "UAV_Tac_Recce_or_UCAV");
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <UasSizing />
      </QueryClientProvider>
    </Provider>
  );

  // Design choices start blank; technology starts from estimates.
  for (const field of ["payloadLb", "avionicsLb", "enduranceH", "airspeedKt"])
    expect(input(field)).toHaveValue("");
  const waiting = () => readingOf("This sheet");
  expect(waiting()).toMatch(/Payload/);
  expect(waiting()).toMatch(/structure fraction/i);

  for (const [field, value] of Object.entries(EXAMPLE_3_1))
    if (input(field).value !== value) type(field, value);
  expect(waiting()).toMatch(/structure fraction/i);
  fireEvent.click(screen.getByRole("button", { name: /^Confirm all/ }));

  expect(await weighs("776 lb")).toBeVisible();

  // Takeoff weight is proportional to the fixed weight: 776.4 × 1.2.
  type("payloadLb", "120");
  expect(await weighs("932 lb")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Use 932 lb" }));
  expect(store.get(mtowLbAtom)).toBeCloseTo(931.7, 0);
  expect(store.get(fuelFractionAtom)).toBeCloseTo(0.521, 3);
  expect(store.get(pilotCountAtom)).toBe(0);
  expect(store.get(committedStagesAtom).mtow).toBe(true);

  type("structureFraction", "0.6");
  type("subsystemsFraction", "0.4");
  expect(screen.getByRole("alert")).toHaveTextContent(/must sum below one/);
  expect(screen.queryByRole("heading", { name: /comes to/ })).toBeNull();
});
