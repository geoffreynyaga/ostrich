import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider, createStore } from "jotai";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import {
  aspectRatioAtom,
  clMaxAtom,
  committedStagesAtom,
  cruiseAltitudeFtAtom,
  cruiseSpeedKnotsAtom,
  horizontalTailAreaM2Atom,
  mtowLbAtom,
  quantityStatusesAtom,
  stallSpeedKcasAtom,
  sweepQuarterChordDegAtom,
  tailArmFtAtom,
  horizontalTailAspectRatioAtom,
  horizontalTailTaperAtom,
  taperRatioAtom,
  wingDihedralDegAtom,
  wingIncidenceDegAtom,
  wingTwistDegAtom,
  zeroLiftAlphaDegAtom,
} from "../../domain/atoms";
import ProjectDetail from "../projectDetail";

function renderAviationAero(store = createStore()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/projects/p1/aerodynamics"]}>
          <Routes>
            <Route path="/projects/:id/*" element={<ProjectDetail />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
}

describe("General Aviation AerodynamicsLab", () => {
  test("gates cleanly when required stages and quantities are unconfirmed", async () => {
    renderAviationAero();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Aerodynamics" })
    ).toBeInTheDocument();
    expect(screen.getByText("This result waits for:")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Takeoff weight" })
    ).toHaveAttribute("href", "/projects/p1/mtow");
    expect(screen.getByRole("link", { name: "Wing area" })).toHaveAttribute(
      "href",
      "/projects/p1/sref"
    );
    expect(
      screen.getByRole("link", { name: "Wing and airfoil" })
    ).toHaveAttribute("href", "/projects/p1/wing-and-airfoil");
  });

  test("runs VLM analysis and renders interactive chart and comparison table when confirmed", async () => {
    const user = userEvent.setup();
    const store = createStore();
    store.set(mtowLbAtom, 5850);
    store.set(aspectRatioAtom, 7.8);
    store.set(clMaxAtom, 1.8);
    store.set(stallSpeedKcasAtom, 61);
    store.set(cruiseSpeedKnotsAtom, 165);
    store.set(cruiseAltitudeFtAtom, 10000);
    store.set(taperRatioAtom, 0.45);
    store.set(sweepQuarterChordDegAtom, 4);
    store.set(wingDihedralDegAtom, 5);
    store.set(wingTwistDegAtom, -2);
    store.set(wingIncidenceDegAtom, 1);
    store.set(horizontalTailAspectRatioAtom, 4);
    store.set(horizontalTailTaperAtom, 0.7);
    store.set(zeroLiftAlphaDegAtom, -2.1);
    store.set(horizontalTailAreaM2Atom, 6.2);
    store.set(tailArmFtAtom, 16.5);
    store.set(committedStagesAtom, (prev) => ({
      ...prev,
      mtow: true,
      sref: true,
      wingAndAirfoil: true,
    }));
    store.set(quantityStatusesAtom, (prev) => ({
      ...prev,
      mtowLb: "confirmed",
      aspectRatio: "confirmed",
      clMax: "confirmed",
      stallSpeedKcas: "confirmed",
      cruiseSpeedKnots: "confirmed",
      cruiseAltitudeFt: "confirmed",
      taperRatio: "confirmed",
      sweepQuarterChordDeg: "confirmed",
      zeroLiftAlphaDeg: "confirmed",
      horizontalTailAreaM2: "confirmed",
      tailArmFt: "confirmed",
    }));

    renderAviationAero(store);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Span efficiency/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Lift across the span",
      })
    ).toBeInTheDocument();
    expect(screen.queryByText(/Tail left out/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "+15° sweep" }));
    expect(
      await screen.findByRole("columnheader", { name: "+15° sweep" })
    ).toBeInTheDocument();
    for (const cell of screen.getAllByRole("cell")) {
      expect(cell.textContent).not.toMatch(/^[-+−]0(\.0+)?( |$)/);
    }

    await user.click(screen.getByRole("button", { name: "Off" }));
    expect(
      screen.queryByRole("columnheader", { name: "+15° sweep" })
    ).not.toBeInTheDocument();
  });
});
