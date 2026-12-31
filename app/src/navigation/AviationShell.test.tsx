import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";

import LandingPage from "../screens/landingPage";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

/** Each sheet, and the words its heading has whether or not it has a result. */
const SHEETS: [group: string, sheets: [label: string, heading: RegExp][]][] = [
  [
    "Sizing",
    [
      ["Takeoff weight", /takeoff weight|methods land within/i],
      ["Wing area", /wing area/i],
      ["Mission", /sets the power/i],
      ["Stall limits", /stall/i],
      ["Component weights", /empty weight/i],
      ["Flight envelope", /structure must carry/i],
      ["Wing and airfoil", /wing and airfoil|the wing stalls/i],
      ["Drag", /CD0/],
      ["Structure", /wing structure/i],
      ["Cost", /cost/i],
      ["Design optimizer", /optimizer/i],
    ],
  ],
  [
    "Performance",
    [
      ["Aerodynamics", /aerodynamics/i],
      ["Stability", /stability/i],
      ["Takeoff", /takeoff/i],
      ["Climb", /climb/i],
      ["Cruise", /cruise/i],
      ["Range and endurance", /range and endurance/i],
      ["Landing", /landing/i],
      ["Requirement costs", /requirement costs/i],
    ],
  ],
  [
    "Control",
    [
      ["Tail arm", /tail arm/i],
      ["Aileron", /banks/i],
      ["Elevator", /elevator/i],
      ["Rudder", /rudder/i],
    ],
  ],
];

test("every sheet of a project opens from the list", async () => {
  const user = userEvent.setup();
  render(
    <Provider store={createStore()}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/projects/kestrel/mtow"]}>
          <LandingPage />
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
  const nav = within(await screen.findByRole("navigation", { name: "Sheets" }));

  for (const [group, sheets] of SHEETS) {
    const button = nav.getByRole("button", { name: new RegExp(`^${group}`) });
    if (button.getAttribute("aria-expanded") === "false") await user.click(button);
    for (const [label, heading] of sheets) {
      await user.click(
        nav.getByRole("link", { name: new RegExp(`^${label}(,|$)`) })
      );
      expect(
        // The first visit to a sheet loads its code.
        await screen.findByRole(
          "heading",
          { level: 1, name: heading },
          { timeout: 10_000 }
        )
      ).toBeVisible();
    }
  }
  await user.click(nav.getByRole("link", { name: "3D layout" }));
  expect(
    await screen.findByRole(
      "heading",
      { level: 1, name: /parts/i },
      { timeout: 10_000 }
    )
  ).toBeVisible();
}, 60_000);
