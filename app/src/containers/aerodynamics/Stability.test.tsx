import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider, createStore } from "jotai";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import {
  aircraftTypeAtom,
  aspectRatioAtom,
  cd0Atom,
  clMaxAtom,
  committedStagesAtom,
  cruiseAltitudeFtAtom,
  cruiseEntryAtom,
  cruiseSpeedKnotsAtom,
  elevatorChordFractionAtom,
  elevatorSpanFractionAtom,
  fuselageLengthOverrideMAtom,
  horizontalTailAreaM2Atom,
  horizontalTailAspectRatioAtom,
  horizontalTailTaperAtom,
  mtowLbAtom,
  sectionMomentCoefficientAtom,
  stallSpeedKcasAtom,
  sweepQuarterChordDegAtom,
  tailArmFtAtom,
  taperRatioAtom,
  verticalTailAreaM2Atom,
  verticalTailAspectRatioAtom,
  vmaxKnotsAtom,
  wingDihedralDegAtom,
  wingIncidenceDegAtom,
  wingTwistDegAtom,
  zeroLiftAlphaDegAtom,
} from "../../domain/atoms";
import { numberIn, readingOf } from "../../testing/readings";
import ProjectDetail from "../projectDetail";

/** Writing a shared value confirms it, as typing it on its sheet does. */
function twin() {
  const store = createStore();
  store.set(aircraftTypeAtom, "GA_Twin");
  store.set(mtowLbAtom, 5850);
  store.set(aspectRatioAtom, 7.8);
  store.set(clMaxAtom, 1.8);
  store.set(stallSpeedKcasAtom, 61);
  store.set(vmaxKnotsAtom, 190);
  store.set(cruiseSpeedKnotsAtom, 165);
  store.set(cruiseAltitudeFtAtom, 10000);
  store.set(taperRatioAtom, 0.45);
  store.set(sweepQuarterChordDegAtom, 4);
  store.set(wingDihedralDegAtom, 5);
  store.set(wingTwistDegAtom, -2);
  store.set(wingIncidenceDegAtom, 1);
  store.set(zeroLiftAlphaDegAtom, -2.1);
  store.set(sectionMomentCoefficientAtom, -0.05);
  store.set(cd0Atom, 0.026);
  store.set(horizontalTailAreaM2Atom, 6.2);
  store.set(horizontalTailAspectRatioAtom, 4);
  store.set(horizontalTailTaperAtom, 0.7);
  store.set(tailArmFtAtom, 16.5);
  store.set(verticalTailAreaM2Atom, 3.2);
  store.set(verticalTailAspectRatioAtom, 1.5);
  store.set(fuselageLengthOverrideMAtom, 9.6);
  store.set(cruiseEntryAtom, {
    bankAngleDeg: null,
    forwardCgMac: 0.15,
    aftCgMac: 0.3,
  });
  store.set(committedStagesAtom, (stages) => ({
    ...stages,
    mtow: true,
    sref: true,
    wingAndAirfoil: true,
    drag: true,
  }));
  return store;
}

/** The sheet is loaded and solved on demand, which is slow on a busy machine. */
const LOADING = { timeout: 10_000 };

function renderStability(store: ReturnType<typeof createStore>) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <Provider store={store}>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/projects/p1/stability"]}>
          <Routes>
            <Route path="/projects/:id/*" element={<ProjectDetail />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
}

test("withholds stability until the balance is known, then follows it", async () => {
  const user = userEvent.setup();
  const store = twin();
  const balance = store.get(cruiseEntryAtom);
  store.set(cruiseEntryAtom, {
    bankAngleDeg: null,
    forwardCgMac: null,
    aftCgMac: null,
  });
  renderStability(store);
  expect(
    await screen.findByText("Forward and aft center of gravity", undefined, LOADING)
  ).toBeInTheDocument();
  expect(screen.queryByRole("table")).toBeNull();

  act(() => store.set(cruiseEntryAtom, balance));
  expect(
    await screen.findByRole("columnheader", { name: "Handling limit" }, LOADING)
  ).toBeInTheDocument();
  expect(screen.queryByRole("img", { name: /Elevator angle/ })).toBeNull();
  const aft = numberIn(readingOf("Static margin"));
  await user.click(screen.getByRole("button", { name: "Forward" }));
  await screen.findByRole("table", undefined, LOADING);
  // The balance moves by 15% of the mean chord.
  expect(numberIn(readingOf("Static margin")) - aft).toBeCloseTo(15, 0);

  act(() => {
    store.set(elevatorChordFractionAtom, 0.35);
    store.set(elevatorSpanFractionAtom, 1);
  });
  expect(
    await screen.findByRole("img", { name: /Elevator angle/ }, LOADING)
  ).toBeInTheDocument();

  act(() => store.set(aircraftTypeAtom, "Jet_Transport"));
  expect(
    await screen.findByText(/class with published radii of gyration/)
  ).toBeInTheDocument();
  expect(screen.queryByRole("table")).toBeNull();
});
