import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";

import {
  committedStagesAtom,
  thicknessToChordAtom,
  wingSectionNameAtom,
} from "../../../domain/atoms";
import WingAndAirfoil from "../WingAndAirfoil";

function renderSheet(store = createStore()) {
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <WingAndAirfoil />
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
  return store;
}

const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const confirmButton = () =>
  screen.queryByRole("button", { name: "Confirm wing and airfoil" });
const entry = (field: string) =>
  document.querySelector<HTMLInputElement>(`#aero-${field}`)!;
const type = (field: string, value: string) =>
  fireEvent.change(entry(field), { target: { value } });

async function preview(designation: string) {
  fireEvent.change(screen.getByLabelText("Search or type a designation"), {
    target: { value: designation },
  });
  fireEvent.click(
    await screen.findByRole("button", {
      name: new RegExp(`^NACA ${designation}(?!\\d)`),
    })
  );
}
const use = () =>
  fireEvent.click(screen.getByRole("button", { name: "Use this airfoil" }));

it("shows no stall speed or stage confirmation until a tested airfoil is on the wing", async () => {
  const store = renderSheet();
  const suggestions = screen.getAllByRole("button", {
    name: /^(Clark Y|NACA )/,
  });
  expect(suggestions[0]).toHaveTextContent(/Clark Y.*Provisional/);
  expect(suggestions[1]).toHaveTextContent(/NACA 4412/);

  await preview("4412");
  expect(screen.getByText("The wing has no airfoil yet.")).toBeVisible();
  expect(title()).toBe("Wing and airfoil");
  expect(screen.queryByText("Clean stall speed")).toBeNull();
  expect(confirmButton()).toBeNull();
  expect(store.get(wingSectionNameAtom)).toBeNull();

  await screen.findByText("Tested");
  use();
  expect(title()).toMatch(/^The wing stalls at/);
  fireEvent.click(confirmButton()!);
  expect(store.get(committedStagesAtom).wingAndAirfoil).toBe(true);
  expect(store.get(wingSectionNameAtom)).toBe("NACA 4412");

  fireEvent.click(screen.getByRole("button", { name: "Reset wing entries" }));
  expect(screen.getByText("The wing has no airfoil yet.")).toBeVisible();
  expect(confirmButton()).toBeNull();
});

it("needs a CL max by hand for an untested airfoil that another sheet chose", async () => {
  const store = createStore();
  store.set(wingSectionNameAtom, "NACA 23012");
  renderSheet(store);

  expect(await screen.findByText("The wing uses NACA 23012")).toBeVisible();
  expect(title()).toBe("Wing and airfoil");
  expect(entry("clmaxAtRe3M")).toHaveValue("");
  expect(screen.queryByText("Clean stall speed")).toBeNull();

  type("clmaxAtRe3M", "1.5");
  type("clmaxAtRe6M", "1.6");
  expect(title()).toMatch(/^The wing stalls at/);

  type("thicknessToChord", "0.15");
  fireEvent.click(confirmButton()!);
  expect(store.get(thicknessToChordAtom)).toBe(0.15);
  expect(
    screen.getByText("The wing uses the values you entered")
  ).toBeVisible();
});
