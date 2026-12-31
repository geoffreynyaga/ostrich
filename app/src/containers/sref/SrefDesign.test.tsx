import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import {
  committedStagesAtom,
  cruiseFractionAtom,
  engineCountAtom,
  propEfficiencyTakeoffAtom,
  quantityStatusesAtom,
  selectedEngineAtom,
} from "../../domain/atoms";
import { carriedNumber, numberIn, readingOf } from "../../testing/readings";
import SrefDesign from "./SrefDesign";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) =>
  fireEvent.change(field(id), { target: { value } });
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

function renderPage(store = createStore()) {
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <SrefDesign />
      </QueryClientProvider>
    </Provider>
  );
  return store;
}

test("a fresh sheet names what it waits for and settles only what is typed", () => {
  const store = renderPage();
  const status = (key: string) => store.get(quantityStatusesAtom)[key];

  // No entry here can settle the cruise fraction, so its owner is named.
  expect(readingOf("Takeoff weight")).toBe("Cruise fraction");
  expect(screen.queryByRole("button", { name: "Confirm wing area" })).toBeNull();

  type("aspectRatio", "0");
  expect(readingOf("This sheet")).toContain("Aspect ratio");

  type("clMax", "1.6");
  expect(status("clMax")).toBe("confirmed");
  expect(status("stallSpeedKcas")).not.toBe("confirmed");
});

test("confirming sizes the wing and engine, and an edit withdraws the sheet", async () => {
  const store = createStore();
  store.set(cruiseFractionAtom, 0.9247094817834837);
  store.set(engineCountAtom, 2);
  renderPage(store);
  type("propEfficiencyTakeoff", "0.61");
  press("Confirm wing area");

  // 5,850 lb at 22.691 lb/ft² and 11.5 lb/hp.
  await screen.findByText("All engines");
  expect(numberIn(readingOf("Wing area"))).toBeCloseTo(23.95, 2);
  expect(numberIn(readingOf("Power needed"))).toBeCloseTo(508.7, 1);
  expect(numberIn(readingOf("Each engine"))).toBeCloseTo(254.3, 1);
  const engine = store.get(selectedEngineAtom)!;
  expect(engine.ratedHp).toBe(260);
  expect(readingOf("Engine")).toContain(engine.name);

  expect(store.get(committedStagesAtom).sref).toBe(true);
  expect(store.get(propEfficiencyTakeoffAtom)).toBe(0.61);
  expect(store.get(quantityStatusesAtom)).toMatchObject({
    propEfficiencyTakeoff: "confirmed",
    taxiFraction: "confirmed",
    climbFraction: "confirmed",
  });
  expect(store.get(quantityStatusesAtom).mtowLb).not.toBe("confirmed");

  // k = 1/(π·AR·e), and W/S = ½·ρ₀·CL max·(1.688·Vs)².
  type("aspectRatio", "10");
  expect(carriedNumber("Induced drag factor")).toBeCloseTo(0.04213, 5);
  type("clMax", "2.0");
  expect(carriedNumber("Wing loading")).toBeCloseTo(25.2125, 4);
  expect(store.get(committedStagesAtom).sref).toBe(false);

  press("Confirm wing area");
  expect(await screen.findByText("21.56 m²")).toBeVisible();
  expect(store.get(committedStagesAtom).sref).toBe(true);

  type("clMax", "");
  expect(readingOf("This sheet")).toContain("CL max");
  expect(screen.queryByText("21.56 m²")).toBeNull();
});

test("a design point outside the requirements can move to the allowed corner", async () => {
  const store = createStore();
  store.set(cruiseFractionAtom, 0.9247094817834837);
  renderPage(store);
  press("Confirm wing area");

  expect(await screen.findByText("The design point is not allowed")).toBeVisible();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    /misses the takeoff/
  );

  // The corner is where the stall limit meets the takeoff curve.
  press("Use this point");
  expect(
    await screen.findByRole("heading", { name: /^The wing needs 23.95 m²/ })
  ).toBeVisible();
  expect(screen.queryByText("The design point is not allowed")).toBeNull();
  const powerLoading = Number(field("powerLoading").value);
  expect(powerLoading).toBeLessThan(11.5);
  expect(numberIn(readingOf("Power needed"))).toBeCloseTo(
    5850 / powerLoading,
    1
  );

  const ceiling = within(screen.getByRole("group", { name: "Ceiling" }));
  fireEvent.click(ceiling.getByRole("button", { name: "At most" }));
  expect(
    screen.getByText(/No wing loading meets every requirement at once/)
  ).toBeVisible();
});
