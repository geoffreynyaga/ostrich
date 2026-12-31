import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import {
  aspectRatioAtom,
  committedStagesAtom,
  mtowLbAtom,
  quantityStatusesAtom,
  wingSectionNameAtom,
} from "../../domain/atoms";
import { cellOf } from "../../testing/readings";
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

function renderOptimizer(store: ReturnType<typeof createStore>) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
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
}

test("searches from a confirmed design and changes the aircraft only on Apply", async () => {
  const fresh = renderOptimizer(createStore());
  expect(
    within(screen.getByRole("status")).getByRole("link", { name: "Wing area" })
  ).toHaveAttribute("href", "/projects/p1/sref");
  fresh.unmount();

  const user = userEvent.setup();
  const store = confirmedStore();
  const before = {
    aspectRatio: store.get(aspectRatioAtom),
    weight: store.get(mtowLbAtom),
  };
  renderOptimizer(store);
  await user.click(screen.getByRole("button", { name: "Keep mine" }));

  const designs = await screen.findAllByRole(
    "button",
    { name: /^Design \d+$/ },
    { timeout: 10_000 }
  );
  const name = designs.at(-1)!.textContent!;
  await user.click(designs.at(-1)!);
  expect(cellOf(name, /^Airfoil/)).toBe("NACA 2412");
  const span = cellOf(name, /^Span/);
  const weight = Number(cellOf(name, /^Weight/).replace(",", ""));
  const aspectRatio = Number(cellOf(name, /^Aspect ratio/));

  await user.selectOptions(screen.getByLabelText("Across"), "Wingspan");
  expect(
    screen.getByRole("button", { name: new RegExp(`^${name}\\b.*:`) })
  ).toHaveAccessibleName(expect.stringContaining(`Wingspan ${span} ft`));
  expect(store.get(aspectRatioAtom)).toBe(before.aspectRatio);

  await user.click(
    screen.getByRole("button", { name: `Apply ${name.toLowerCase()}` })
  );
  expect(store.get(mtowLbAtom)).toBeCloseTo(weight, -0.3);
  expect(store.get(aspectRatioAtom)).toBeCloseTo(aspectRatio, 1);
  expect(cellOf(name, /^Weight/)).toBe(weight.toLocaleString("en-US"));

  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(store.get(mtowLbAtom)).toBe(before.weight);
  expect(store.get(aspectRatioAtom)).toBe(before.aspectRatio);
  expect(store.get(quantityStatusesAtom).aspectRatio).toBe("confirmed");
}, 30_000);
