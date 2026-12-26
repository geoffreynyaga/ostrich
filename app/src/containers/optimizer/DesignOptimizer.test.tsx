import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { setCalculationClient } from "../../api/client";
import { localCalculationClient } from "../../api/localCalculationClient";
import type {
  AviationOptimizerRequest,
  AviationOptimizerResult,
} from "../../api/aviationOptimizer";
import {
  aspectRatioAtom,
  committedStagesAtom,
  mtowLbAtom,
  powerLoadingAtom,
  quantityStatusesAtom,
  taperRatioAtom,
  wingLoadingOverrideAtom,
  wingSectionNameAtom,
} from "../../domain/atoms";
import AviationShell from "../../navigation/AviationShell";
import DesignOptimizer from "./DesignOptimizer";

function confirmedStore() {
  const store = createStore();
  store.set(committedStagesAtom, (prev) => ({
    ...prev,
    mtow: true,
    sref: true,
  }));
  store.set(quantityStatusesAtom, {
    mtowLb: "confirmed",
    designRangeKm: "confirmed",
    stallSpeedKcas: "confirmed",
    vmaxKnots: "confirmed",
    aspectRatio: "confirmed",
    clMax: "confirmed",
    cd0: "confirmed",
    oswaldEfficiency: "confirmed",
    cruiseAltitudeFt: "confirmed",
    cruiseSpeedKnots: "confirmed",
    propEfficiencyCruise: "confirmed",
    propEfficiencyClimb: "confirmed",
    propEfficiencyTakeoff: "confirmed",
    engineCount: "confirmed",
    taperRatio: "confirmed",
    sweepQuarterChordDeg: "confirmed",
    emptyWeightFraction: "confirmed",
    fuelFraction: "confirmed",
    powerLoading: "confirmed",
    passengerCount: "confirmed",
    takeoffGearDrag: "confirmed",
    rollingFriction: "confirmed",
    taxiFraction: "confirmed",
    climbFraction: "confirmed",
  });
  store.set(wingSectionNameAtom, "NACA 2412");
  return store;
}

function renderOptimizer(store = createStore()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/projects/p1/optimizer"]}>
          <Routes>
            <Route
              path="/projects/:id/optimizer"
              element={
                <AviationShell>
                  <DesignOptimizer />
                </AviationShell>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
  return { store };
}

const STUB_RESULT: AviationOptimizerResult = {
  bounds: {
    wingLoading: [13.2, 22.7],
    aspectRatio: [6.7, 9.5],
    taperRatio: [0.27, 0.63],
    powerToWeight: [0.06, 0.14],
  },
  baseline: {
    design: {
      wingLoadingLbPerFt2: 22.0,
      aspectRatio: 7.8,
      taperRatio: 0.45,
      powerToWeightHpPerLb: 0.1,
      powerLoadingLbPerHp: 10.0,
      airfoil: "2412",
    },
    metrics: {
      mtowLb: 5850,
      emptyWeightFraction: 0.61,
      fuelFraction: 0.14,
      cruiseFraction: 0.9,
      requiredPowerHp: 585,
      fuelWeightLb: 842,
      wingWeightLb: 600,
      ldMax: 13.5,
      wingspanFt: 45.5,
      wingAreaFt2: 265.9,
      cruiseCl: 0.42,
      stallSpeedKcas: 60.1,
      oswaldEfficiency: 0.76,
      cd0: 0.0252,
      clMax: 1.8,
    },
    margins: {
      stallMarginLbPerFt2: 0.7,
      takeoffMarginWp: 0.5,
      climbMarginWp: 0.4,
      ceilingMarginWp: 2.1,
      vmaxMarginWp: 1.2,
    },
    feasible: true,
    violations: [],
  },
  candidates: [
    {
      id: "opt-12",
      index: 12,
      design: {
        wingLoadingLbPerFt2: 21.2,
        aspectRatio: 9.4,
        taperRatio: 0.42,
        powerToWeightHpPerLb: 0.095,
        powerLoadingLbPerHp: 10.526,
        airfoil: "4412",
      },
      metrics: {
        mtowLb: 5540,
        emptyWeightFraction: 0.61,
        fuelFraction: 0.14,
        cruiseFraction: 0.9,
        requiredPowerHp: 526,
        fuelWeightLb: 735,
        wingWeightLb: 640,
        ldMax: 15.2,
        wingspanFt: 49.6,
        wingAreaFt2: 261.3,
        cruiseCl: 0.39,
        stallSpeedKcas: 57.8,
        oswaldEfficiency: 0.74,
        cd0: 0.0246,
        clMax: 1.89,
      },
      margins: {
        stallMarginLbPerFt2: 2.1,
        takeoffMarginWp: 0.6,
        climbMarginWp: 0.5,
        ceilingMarginWp: 2.8,
        vmaxMarginWp: 1.4,
      },
      isPareto: true,
    },
    {
      id: "opt-29",
      index: 29,
      design: {
        wingLoadingLbPerFt2: 22.1,
        aspectRatio: 8.1,
        taperRatio: 0.5,
        powerToWeightHpPerLb: 0.098,
        powerLoadingLbPerHp: 10.204,
        airfoil: "23012",
      },
      metrics: {
        mtowLb: 5690,
        emptyWeightFraction: 0.61,
        fuelFraction: 0.14,
        cruiseFraction: 0.9,
        requiredPowerHp: 558,
        fuelWeightLb: 790,
        wingWeightLb: 610,
        ldMax: 14.1,
        wingspanFt: 45.7,
        wingAreaFt2: 257.5,
        cruiseCl: 0.41,
        stallSpeedKcas: 59.9,
        oswaldEfficiency: 0.75,
        cd0: 0.0249,
        clMax: 1.81,
      },
      margins: {
        stallMarginLbPerFt2: 0.8,
        takeoffMarginWp: 0.4,
        climbMarginWp: 0.3,
        ceilingMarginWp: 2.2,
        vmaxMarginWp: 1.1,
      },
      isPareto: true,
    },
  ],
  pareto: [],
  refused: {
    "Stall speed too high": 24,
    "Takeoff run too long": 14,
  },
  tried: 40,
  feasibleCount: 2,
  airfoilEvaluations: [
    {
      designation: "2412",
      cdCruise: 0.0052,
      clMax: 1.62,
      thicknessToChord: 0.12,
    },
    {
      designation: "4412",
      cdCruise: 0.0054,
      clMax: 1.72,
      thicknessToChord: 0.12,
    },
  ],
};
STUB_RESULT.pareto = [...STUB_RESULT.candidates];

afterEach(() => {
  setCalculationClient(null);
  vi.restoreAllMocks();
});

describe("General Aviation DesignOptimizer sheet", () => {
  it("gates cleanly when required mission and sizing stages are unresolved and links to Takeoff weight and Wing area", () => {
    renderOptimizer(createStore());

    const blocked = screen.getByRole("status");
    expect(within(blocked).getByText("This result waits for:")).toBeVisible();
    expect(
      within(blocked).getByRole("link", { name: "Takeoff weight" })
    ).toHaveAttribute("href", "/projects/p1/mtow");
    expect(
      within(blocked).getByRole("link", { name: "Wing area" })
    ).toHaveAttribute("href", "/projects/p1/sref");
    expect(
      within(blocked).getByText(/Takeoff weight, design range/i)
    ).toBeVisible();
    expect(within(blocked).getByText(/stall speed/i)).toBeVisible();
  });

  it("asks for a wing section before it searches", () => {
    const store = confirmedStore();
    store.set(wingSectionNameAtom, null);
    renderOptimizer(store);
    expect(
      within(screen.getByRole("status")).getByText(/NACA 4- or 5-digit airfoil/)
    ).toBeVisible();
  });

  it("compares found designs and changes the aircraft only on Apply", async () => {
    const spy = vi
      .fn<(req: AviationOptimizerRequest) => Promise<AviationOptimizerResult>>()
      .mockResolvedValue(STUB_RESULT);
    setCalculationClient({
      ...localCalculationClient,
      optimizeAviationDesign: spy,
    });
    const user = userEvent.setup();
    const store = confirmedStore();
    renderOptimizer(store);

    expect(
      await screen.findByRole("heading", {
        name: "Takeoff weight can fall by 310 lb",
      })
    ).toBeVisible();
    expect(spy.mock.calls[0][0].baseline.airfoil).toBe("2412");
    expect(screen.getByRole("heading", { name: "Design 12" })).toBeVisible();
    const before = store.get(aspectRatioAtom);
    expect(
      screen.getByText("At the edge of the search: aspect ratio.")
    ).toBeVisible();

    // A click in the table and a key on the chart choose the same design.
    await user.click(screen.getByRole("button", { name: "Design 29" }));
    expect(screen.getByRole("heading", { name: "Design 29" })).toBeVisible();
    expect(screen.queryByText(/At the edge of the search/)).toBeNull();
    const point = screen.getByRole("button", { name: /^Design 29:/ });
    expect(point).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(point, { key: "ArrowLeft" });
    const left = screen.getByRole("button", { name: /^Design 12, best design/ });
    expect(left).toHaveAttribute("aria-pressed", "true");
    expect(left).toHaveFocus();
    fireEvent.keyDown(left, { key: "ArrowUp" });

    await user.selectOptions(screen.getByLabelText("Across"), "wingspanFt");
    expect(screen.getByLabelText("Across")).toHaveValue("wingspanFt");
    expect(screen.getByText("Stall speed too high")).toBeVisible();
    expect(store.get(aspectRatioAtom)).toBe(before);

    await user.click(screen.getByRole("button", { name: "Apply design 29" }));
    expect(store.get(aspectRatioAtom)).toBe(8.1);
    expect(store.get(taperRatioAtom)).toBe(0.5);
    expect(store.get(wingLoadingOverrideAtom)).toBe(22.1);
    expect(store.get(powerLoadingAtom)).toBe(10.204);
    expect(store.get(mtowLbAtom)).toBe(5690);
    expect(store.get(wingSectionNameAtom)).toBe("NACA 23012");
    expect(screen.getByText(/Design 29 is now in use/)).toBeVisible();
    expect(spy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(store.get(aspectRatioAtom)).toBe(before);
    expect(store.get(wingSectionNameAtom)).toBe("NACA 2412");
    expect(store.get(quantityStatusesAtom).aspectRatio).toBe("confirmed");
  });
});
