import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider, createStore } from "jotai";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it } from "vitest";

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

it("shows only the sensitivities the confirmed sheets support", async () => {
  const store = createStore();
  renderSheet(store);
  const tornado = () => screen.queryByRole("img", { name: /Tornado chart/i });

  expect(await screen.findByText("This result waits for:")).toBeVisible();
  expect(screen.getByRole("link", { name: "Wing area" })).toBeVisible();
  expect(tornado()).toBeNull();

  // Drag is never assumed, even once the weight is confirmed.
  act(() => {
    seedConfirmedMtow(store);
    store.set(quantityStatusesAtom, (now) => ({ ...now, cd0: "provisional" }));
  });
  expect(await screen.findByText(/zero-lift drag/i)).toBeVisible();
  expect(tornado()).toBeNull();

  act(() => seedConfirmedMtow(store));
  expect(
    await screen.findByRole("img", {
      name: /Tornado chart of takeoff weight/i,
    })
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Required power" })).toBeNull();

  act(() => store.set(mtowLbAtom, 9000));
  expect(
    await screen.findByText(/Your inputs no longer give 9,000 lb/)
  ).toBeVisible();
});

it("compares weight and required power once both sheets are confirmed", async () => {
  const user = userEvent.setup();
  const store = createStore();
  seedConfirmedMtow(store);
  seedConfirmedSref(store);
  renderSheet(store);

  const summary = await screen.findByRole("region", {
    name: "Requirement cost summary",
  });
  // Wing weight is not modelled, so aspect ratio is never offered as free.
  expect(summary).not.toHaveTextContent(/aspect ratio/i);
  expect(
    within(screen.getByRole("table")).getByText("wing weight not counted")
  ).toBeVisible();
  expect(
    screen.getByRole("region", { name: "Binding limit diagnosis" })
  ).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Required power" }));
  expect(
    await screen.findByRole("img", { name: /Tornado chart of required power/i })
  ).toBeVisible();
});
