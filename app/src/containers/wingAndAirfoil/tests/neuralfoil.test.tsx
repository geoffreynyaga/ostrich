import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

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
} from "../../../domain/atoms";
import { aviationCruiseConditions } from "../aerofoilCompute";
import AirfoilPicker from "../AirfoilPicker";
import WingAndAirfoil from "../WingAndAirfoil";

beforeEach(() => window.localStorage.clear());
afterEach(() => setCalculationClient(null));

it("requires a deliberate choice and keeps predictions separate from applied data", async () => {
  const onApply = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AirfoilPicker applied={null} onApply={onApply} />
    </QueryClientProvider>
  );
  expect(
    screen.getByRole("button", { name: /Clark Y Provisional/ })
  ).toBeVisible();
  expect(onApply).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Search or type a designation"), {
    target: { value: "0012" },
  });
  await userEvent.click(screen.getByRole("button", { name: "NACA 0012" }));
  await userEvent.click(screen.getByText("NeuralFoil section analysis"));
  await screen.findByLabelText("Ncrit");
  for (const [label, value] of [
    ["Ncrit", "9"],
    ["Reynolds number", "500000"],
    ["Mach number", "0.05"],
    ["Angle of attack [°]", "4"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  expect(await screen.findByText("Model confidence")).toBeVisible();
  expect(onApply).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole("button", { name: "Use this airfoil" })
  );
  expect(onApply).toHaveBeenCalledWith(
    expect.objectContaining({ clmaxAtRe3M: undefined, clmaxAtRe6M: undefined }),
    "NACA 0012"
  );
});

it("withholds Aviation cruise flow and links to owning sheets when dimensions or cruise are unconfirmed", async () => {
  const store = createStore();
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
  expect(screen.getByRole("link", { name: "Mission" })).toHaveAttribute(
    "href",
    "/projects/kestrel/performance-constraints"
  );
  expect(
    screen.getByRole("link", { name: "Wing and airfoil" })
  ).toHaveAttribute("href", "/projects/kestrel/wing-and-airfoil");
  expect(screen.queryByText("Model confidence")).toBeNull();
});

it("wires confirmed General Aviation cruise Reynolds and Mach into SectionAnalysis", async () => {
  const store = createStore();
  store.set(mtowLbAtom, 5850);
  store.set(aspectRatioAtom, 7.8);
  store.set(wingLoadingOverrideAtom, 24);
  store.set(taperRatioAtom, 0.45);
  store.set(cruiseSpeedKnotsAtom, 140);
  store.set(cruiseAltitudeFtAtom, 10_000);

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

  expect(screen.queryByLabelText("Mach number")).toBeNull();
  expect(
    screen.getByText(/^140 kt at 10,000 ft, Re 6\.56M, Mach 0\.219$/)
  ).toBeVisible();

  fireEvent.change(screen.getByLabelText("Ncrit"), { target: { value: "9" } });
  fireEvent.click(screen.getByRole("button", { name: /Sweep −6° to 22°/ }));
  expect(await screen.findByRole("slider")).toBeVisible();
  expect(calculate).toHaveBeenCalledWith(
    expect.objectContaining({
      designation: "2412",
      nCrit: 9,
      alphaDeg: -6,
      endDeg: 22,
    })
  );
  const call = calculate.mock.calls[0][0];
  expect(call.reynolds).toBeGreaterThan(4e6);
  expect(call.mach).toBeCloseTo(0.219, 2);
});

it("rejects out-of-atmosphere cruise altitudes without clamping", () => {
  const result = aviationCruiseConditions({
    statuses: {
      mtowLb: "confirmed",
      aspectRatio: "confirmed",
      taperRatio: "confirmed",
      cruiseSpeedKnots: "confirmed",
      cruiseAltitudeFt: "confirmed",
    },
    planform: { area: 20, aspect: 8, root: 2, mean: 1.5, span: 12.6 },
    taperRatio: 0.45,
    cruiseSpeedKt: 250,
    cruiseAltitudeFt: 70_000,
  });
  expect(result.cruise).toBeNull();
  expect(result.missing?.outOfAtmosphereRange).toBe(true);
});
