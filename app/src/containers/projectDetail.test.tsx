import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { aircraftTypeAtom } from "../domain/atoms";
import ProjectDetail from "./projectDetail";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));
vi.mock("react-plotly.js", () => function MockPlot() {
  return null;
});

/** Sheets load on demand, which is slow on a busy machine. */
const LAZY_SHEET = { timeout: 5000 };

function renderMtow(aircraftType: string) {
  const store = createStore();
  store.set(aircraftTypeAtom, aircraftType);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, enabled: false } },
  });
  return render(
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/projects/p1/mtow"]}>
          <Routes>
            <Route path="/projects/:id/*" element={<ProjectDetail />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
}

test("each aircraft type opens its own weight sizing sheet", async () => {
  const unmanned = renderMtow("UAV_Small");
  expect(
    await screen.findByRole(
      "button",
      { name: "Confirm Structure fraction" },
      LAZY_SHEET
    )
  ).toBeVisible();
  unmanned.unmount();

  renderMtow("GA_Twin");
  expect(await screen.findByLabelText(/^Passengers/, {}, LAZY_SHEET)).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Confirm Structure fraction" })
  ).toBeNull();
});
