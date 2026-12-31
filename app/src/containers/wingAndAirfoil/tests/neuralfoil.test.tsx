import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import { setCalculationClient } from "../../../api/client";
import { localCalculationClient } from "../../../api/localCalculationClient";
import { SheetShell } from "../../../components/sheet/SheetFrame";
import {
  aspectRatioAtom,
  cruiseAltitudeFtAtom,
  cruiseSpeedKnotsAtom,
  mtowLbAtom,
  taperRatioAtom,
  wingLoadingOverrideAtom,
  wingSectionNameAtom,
} from "../../../domain/atoms";
import WingAndAirfoil from "../WingAndAirfoil";

afterEach(() => setCalculationClient(null));

it("sends confirmed cruise flow to the section analysis and keeps its results off the wing", async () => {
  const store = createStore();
  const calculate = vi.fn(localCalculationClient.sectionAnalysis);
  setCalculationClient({
    ...localCalculationClient,
    sectionAnalysis: calculate,
  });
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <Provider store={store}>
          <SheetShell.Provider
            value={{ href: (path) => `/projects/kestrel/${path}` }}
          >
            <WingAndAirfoil />
          </SheetShell.Provider>
        </Provider>
      </QueryClientProvider>
    </MemoryRouter>
  );

  fireEvent.change(screen.getByLabelText("Search or type a designation"), {
    target: { value: "2412" },
  });
  fireEvent.click(screen.getByRole("button", { name: "NACA 2412" }));
  fireEvent.click(screen.getByText("NeuralFoil section analysis"));
  fireEvent.change(await screen.findByLabelText("Flow conditions"), {
    target: { value: "macRe" },
  });
  expect(screen.getByRole("link", { name: "Wing area" })).toHaveAttribute(
    "href",
    "/projects/kestrel/sref"
  );
  expect(screen.queryByText(/Re [\d.]+M/)).toBeNull();

  act(() => {
    store.set(mtowLbAtom, 5850);
    store.set(aspectRatioAtom, 7.8);
    store.set(wingLoadingOverrideAtom, 24);
    store.set(taperRatioAtom, 0.45);
    store.set(cruiseSpeedKnotsAtom, 140);
    store.set(cruiseAltitudeFtAtom, 70_000);
  });
  // Above the modelled atmosphere there is no density to use.
  expect(screen.queryByText(/Re [\d.]+M/)).toBeNull();

  act(() => store.set(cruiseAltitudeFtAtom, 10_000));
  expect(
    screen.getByText(/^140 kt at 10,000 ft, Re 6\.56M, Mach 0\.219$/)
  ).toBeVisible();

  fireEvent.change(screen.getByLabelText("Ncrit"), { target: { value: "9" } });
  fireEvent.click(screen.getByRole("button", { name: /Sweep −6° to 22°/ }));
  expect(await screen.findByRole("slider")).toBeVisible();
  const [sweep] = calculate.mock.calls
    .map(([request]) => request)
    .filter(({ alphaDeg, endDeg }) => alphaDeg === -6 && endDeg === 22);
  expect(sweep).toMatchObject({ designation: "2412", nCrit: 9 });
  expect(sweep.reynolds / 6.56e6).toBeCloseTo(1, 2);
  expect(sweep.mach).toBeCloseTo(0.219, 3);

  // A predicted CL max is never applied as if it had been measured.
  expect(store.get(wingSectionNameAtom)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Use this airfoil" }));
  expect(store.get(wingSectionNameAtom)).toBe("NACA 2412");
  expect(document.querySelector("#aero-clmaxAtRe3M")).toHaveValue("");
});
