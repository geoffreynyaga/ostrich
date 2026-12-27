import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider, createStore } from "jotai";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";

import { WORKBOOK_SREF_INPUTS } from "../../compute/tests/srefSizingFixture";
import {
  aircraftTypeAtom,
  aspectRatioAtom,
  cargoPayloadLbAtom,
  cd0Atom,
  climbFractionAtom,
  clMaxAtom,
  committedStagesAtom,
  cruiseAltitudeFtAtom,
  cruiseFractionAtom,
  cruiseSpeedKnotsAtom,
  designRangeKmAtom,
  engineCountAtom,
  mtowLbAtom,
  oswaldEfficiencyAtom,
  passengerCountAtom,
  pilotCountAtom,
  powerLoadingAtom,
  propEfficiencyClimbAtom,
  propEfficiencyCruiseAtom,
  propEfficiencyTakeoffAtom,
  quantityStatusesAtom,
  rollingFrictionAtom,
  stallSpeedKcasAtom,
  takeoffGearDragAtom,
  taxiFractionAtom,
  vmaxKnotsAtom,
  wingLoadingOverrideAtom,
} from "../../domain/atoms";
import AviationShell from "../../navigation/AviationShell";
import RequirementSensitivity from "./RequirementSensitivity";

function renderSheet(store: ReturnType<typeof createStore>) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/projects/p1/sensitivity"]}>
          <Routes>
            <Route
              path="/projects/:id/*"
              element={
                <AviationShell>
                  <RequirementSensitivity />
                </AviationShell>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
}

function seedConfirmedMtow(store: ReturnType<typeof createStore>) {
  store.set(aircraftTypeAtom, "GA_Twin");
  store.set(mtowLbAtom, 5543);
  store.set(designRangeKmAtom, 1200);
  store.set(passengerCountAtom, 4);
  store.set(pilotCountAtom, 2);
  store.set(cargoPayloadLbAtom, 0);
  store.set(propEfficiencyCruiseAtom, 0.8);
  store.set(cruiseAltitudeFtAtom, 10000);
  store.set(aspectRatioAtom, 7.8);
  store.set(cd0Atom, 0.02521994401080592);
  store.set(oswaldEfficiencyAtom, 0.7555260492234778);
  store.set(cruiseFractionAtom, 0.9247);
  store.set(committedStagesAtom, (prev) => ({ ...prev, mtow: true }));
}

function seedConfirmedSref(store: ReturnType<typeof createStore>) {
  store.set(clMaxAtom, 1.8);
  store.set(stallSpeedKcasAtom, 61);
  store.set(vmaxKnotsAtom, 170);
  store.set(propEfficiencyClimbAtom, 0.7);
  store.set(propEfficiencyTakeoffAtom, 0.583);
  store.set(takeoffGearDragAtom, 0.005);
  store.set(rollingFrictionAtom, 0.04);
  store.set(taxiFractionAtom, 0.98);
  store.set(climbFractionAtom, 0.97);
  store.set(cruiseSpeedKnotsAtom, 140);
  store.set(wingLoadingOverrideAtom, 22.69);
  store.set(powerLoadingAtom, 11.5);
  store.set(engineCountAtom, 2);
  store.set(committedStagesAtom, (prev) => ({ ...prev, sref: true }));
  window.localStorage.setItem(
    "kenya-one:sref:solved:v1",
    JSON.stringify(WORKBOOK_SREF_INPUTS)
  );
}

afterEach(() => {
  window.localStorage.clear();
});

describe("RequirementSensitivity (General Aviation)", () => {
  it("gates cleanly with links to Takeoff weight and Wing area when unresolved", async () => {
    const store = createStore();
    renderSheet(store);

    expect(await screen.findByText("This result waits for:")).toBeVisible();
    const mtowLinks = screen.getAllByRole("link", { name: "Takeoff weight" });
    expect(mtowLinks.length).toBeGreaterThan(0);
    expect(
      screen.getByRole("link", { name: "Wing area" })
    ).toBeVisible();
    expect(
      screen.queryByRole("img", { name: /Tornado chart/i })
    ).not.toBeInTheDocument();
  });

  it("waits for confirmed drag instead of assuming a lift-to-drag ratio", async () => {
    const store = createStore();
    seedConfirmedMtow(store);
    store.set(quantityStatusesAtom, (now) => ({ ...now, cd0: "provisional" }));
    renderSheet(store);

    expect(await screen.findByText("This result waits for:")).toBeVisible();
    expect(screen.getByText(/zero-lift drag/i)).toBeVisible();
    expect(
      screen.queryByRole("img", { name: /Tornado chart/i })
    ).not.toBeInTheDocument();
  });

  it("says when the confirmed weight no longer matches the inputs", async () => {
    const store = createStore();
    seedConfirmedMtow(store);
    store.set(mtowLbAtom, 9000);
    renderSheet(store);

    expect(await screen.findByText(/Your inputs no longer give 9,000 lb/)).toBeVisible();
  });

  it("runs weight and fuel sensitivity when MTOW is confirmed and links to Wing area for power", async () => {
    const store = createStore();
    seedConfirmedMtow(store);
    renderSheet(store);

    expect(
      await screen.findByRole("img", {
        name: /Tornado chart of takeoff weight/i,
      })
    ).toBeVisible();
    expect(
      screen.getByText(/to see required power and limits/)
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Required power" })
    ).not.toBeInTheDocument();
  });

  it("runs full weight, fuel, and required power sensitivity when MTOW and Sref are confirmed", async () => {
    const user = userEvent.setup();
    const store = createStore();
    seedConfirmedMtow(store);
    seedConfirmedSref(store);
    renderSheet(store);

    expect(
      await screen.findByRole("region", { name: "Requirement cost summary" })
    ).toBeVisible();
    expect(
      screen.getByRole("img", { name: /Tornado chart of takeoff weight/i })
    ).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Binding limit diagnosis" })
    ).toBeVisible();

    const table = within(screen.getByRole("table"));
    expect(table.getByText("wing weight not counted")).toBeVisible();
    await user.hover(
      table.getByRole("button", { name: "Help for Aspect ratio" })
    );
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      /heavier wing costs nothing here/
    );
    const chart = screen.getByRole("img", { name: /Tornado chart/ });
    expect(within(chart).getByText("wing weight not counted")).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Requirement cost summary" })
    ).not.toHaveTextContent(/aspect ratio/i);

    // Switch to Required power and ±20% step
    const powerBtn = screen.getByRole("button", { name: "Required power" });
    expect(powerBtn).toBeEnabled();
    await user.click(powerBtn);
    expect(
      await screen.findByRole("img", {
        name: /Tornado chart of required power/i,
      })
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "±20%" }));
    expect(
      await screen.findByRole("columnheader", { name: "At +20%" })
    ).toBeVisible();
  });
});
