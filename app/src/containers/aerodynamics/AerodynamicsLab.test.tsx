import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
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

/** The sheet is loaded and solved on demand, which is slow on a busy machine. */
const LOADING = { timeout: 10_000 };

function renderAviationAero(store: ReturnType<typeof createStore>) {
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

test("waits for its inputs, then analyses the wing and compares a swept one", async () => {
  const user = userEvent.setup();
  const store = createStore();
  renderAviationAero(store);
  expect(
    await screen.findByRole("link", { name: "Wing area" }, LOADING)
  ).toHaveAttribute("href", "/projects/p1/sref");
  expect(screen.queryByRole("table")).toBeNull();

  act(() => {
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
  });
  expect(
    await screen.findByRole(
      "heading",
      { level: 1, name: /Span efficiency/i },
      LOADING
    )
  ).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "+15° sweep" }));
  expect(
    await screen.findByRole("columnheader", { name: "+15° sweep" }, LOADING)
  ).toBeInTheDocument();
  for (const cell of screen.getAllByRole("cell"))
    expect(cell.textContent).not.toMatch(/^[-+−]0(\.0+)?( |$)/);
});
