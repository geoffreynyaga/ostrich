import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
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

function renderStability(store = createStore()) {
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

describe("General aviation Stability", () => {
  test("names what is missing on a new project", async () => {
    renderStability();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Stability" })
    ).toBeInTheDocument();
    for (const [name, path] of [
      ["Drag", "drag-analysis"],
      ["3D layout", "aircraft-layout"],
      ["Tail arm", "control/tail-arm"],
    ])
      expect(
        screen.getAllByRole("link", { name }).map((a) => a.getAttribute("href"))
      ).toContain(`/projects/p1/${path}`);
  });

  test("does not assume a balance point", async () => {
    const store = twin();
    store.set(cruiseEntryAtom, {
      bankAngleDeg: null,
      forwardCgMac: null,
      aftCgMac: null,
    });
    renderStability(store);
    expect(
      await screen.findByText("Forward and aft center of gravity")
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  test("says when the class has no published radii of gyration", async () => {
    const store = twin();
    store.set(aircraftTypeAtom, "Jet_Transport");
    renderStability(store);
    expect(
      await screen.findByText(/class with published radii of gyration/)
    ).toBeInTheDocument();
  });

  test("shows the motions with limits, and waits for a confirmed elevator", async () => {
    const user = userEvent.setup();
    const store = twin();
    renderStability(store);

    expect(
      await screen.findByRole("columnheader", { name: "Handling limit" })
    ).toBeInTheDocument();
    expect(screen.getByText("(Dutch roll)")).toBeInTheDocument();
    expect(screen.getByText(/elevator chord in/)).toBeInTheDocument();

    const margin = () =>
      screen.getByText("Static margin").nextElementSibling?.textContent;
    const aft = parseFloat(margin()!);
    await user.click(screen.getByRole("button", { name: "Forward" }));
    await screen.findByRole("table");
    // The balance moves by 15% of the mean chord.
    expect(parseFloat(margin()!) - aft).toBeCloseTo(15, 0);
  });

  test("draws the elevator angle once the elevator is confirmed", async () => {
    const store = twin();
    store.set(elevatorChordFractionAtom, 0.35);
    store.set(elevatorSpanFractionAtom, 1);
    renderStability(store);
    expect(
      await screen.findByRole("img", { name: /Elevator angle/ })
    ).toBeInTheDocument();
  });
});
