import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

import {
  committedStagesAtom,
  sectionMomentCoefficientAtom,
  thicknessToChordAtom,
  wingSectionNameAtom,
} from "../../../domain/atoms";
import WingAndAirfoil from "../WingAndAirfoil";

const VIEW_KEY = "kenya-one:aerofoil:view";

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

it("asks for an airfoil and holds the sheet until there is one", () => {
  renderSheet();

  expect(screen.getByText("The wing has no airfoil yet.")).toBeVisible();
  expect(title()).toBe("Wing and airfoil");
  expect(screen.queryByText(/The wing stalls at/)).toBeNull();
  expect(screen.queryByText("Clean stall speed")).toBeNull();
  expect(screen.queryByText("Lift slope ratio")).toBeNull();
  expect(screen.getByText("Wing CL max is not available yet.")).toBeVisible();
  expect(confirmButton()).toBeNull();
  for (const field of ["thicknessToChord", "zeroLiftAlphaDeg", "clmaxAtRe3M"])
    expect(entry(field)).toHaveValue("");
});

it("leads from the attention area to the airfoil search", () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  renderSheet();

  const aside = screen.getByRole("complementary", {
    name: "Results and entries",
  });
  fireEvent.click(
    within(aside).getByRole("button", { name: "Choose an airfoil" })
  );

  expect(scroll).toHaveBeenCalled();
  expect(screen.getByLabelText("Search or type a designation")).toHaveFocus();
});

it("keeps asking while an airfoil is only previewed", async () => {
  const store = renderSheet();
  await preview("4412");

  expect(screen.getByText("Preview, not on the wing")).toBeVisible();
  expect(screen.getByText("The wing has no airfoil yet.")).toBeVisible();
  expect(confirmButton()).toBeNull();
  expect(store.get(wingSectionNameAtom)).toBeNull();
});

it("says which airfoil is in use and releases the sheet once one is applied", async () => {
  const store = renderSheet();
  await screen.findByText("Tested");
  await preview("4412");
  use();

  expect(screen.getByText("The wing uses NACA 4412")).toBeVisible();
  expect(
    screen.getByRole("button", { name: /^NACA 4412(?!\d)/ })
  ).toHaveTextContent("In use");
  expect(screen.queryByText("The wing has no airfoil yet.")).toBeNull();
  expect(title()).toMatch(/^The wing stalls at/);
  expect(entry("thicknessToChord")).toHaveValue("0.12");

  fireEvent.click(confirmButton()!);
  expect(store.get(committedStagesAtom).wingAndAirfoil).toBe(true);
  expect(store.get(wingSectionNameAtom)).toBe("NACA 4412");
});

it("does not give a stall speed for an airfoil without a CL max", async () => {
  renderSheet();
  await screen.findByText("Tested");
  await preview("4412");
  use();
  await preview("2412");
  use();

  expect(title()).toBe("Wing and airfoil");
  expect(entry("clmaxAtRe3M")).toHaveValue("");
  expect(screen.queryByText("Clean stall speed")).toBeNull();
  expect(confirmButton()).toBeVisible();

  type("clmaxAtRe3M", "1.5");
  type("clmaxAtRe6M", "1.6");
  expect(title()).toMatch(/^The wing stalls at/);
});

it("accepts airfoil values typed by hand", () => {
  const store = renderSheet();
  type("sectionLiftSlopePerDeg", "0.105");
  type("zeroLiftAlphaDeg", "-2");
  type("thicknessToChord", "0.15");
  expect(confirmButton()).toBeNull();
  // The same figure as the hidden placeholder still counts once it is typed.
  type("sectionMomentSlope", "-0.092");

  expect(
    screen.getByText("The wing uses the values you entered")
  ).toBeVisible();
  expect(screen.queryByText("The wing has no airfoil yet.")).toBeNull();

  type("clmaxAtRe3M", "1.4");
  type("clmaxAtRe6M", "1.5");
  expect(title()).toMatch(/^The wing stalls at/);
  fireEvent.click(confirmButton()!);
  expect(store.get(committedStagesAtom).wingAndAirfoil).toBe(true);
  expect(store.get(thicknessToChordAtom)).toBe(0.15);
  expect(store.get(sectionMomentCoefficientAtom)).toBe(-0.092);
});

it("keeps the other values when one of an applied airfoil is changed", async () => {
  renderSheet();
  await preview("2412");
  use();
  type("thicknessToChord", "0.13");

  expect(
    screen.getByText("The wing uses the values you entered")
  ).toBeVisible();
  expect(confirmButton()).toBeVisible();
});

it("leaves a sheet confirmed without an airfoil confirmed, and reminds", () => {
  const store = createStore();
  store.set(committedStagesAtom, (now) => ({ ...now, wingAndAirfoil: true }));
  renderSheet(store);

  expect(screen.getByText(/^Later sheets use these values/)).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Choose an airfoil" })
  ).toBeVisible();
  expect(title()).toBe("Wing and airfoil");
  expect(store.get(committedStagesAtom).wingAndAirfoil).toBe(true);
});

it.each([
  ["NACA 4412", /^The wing stalls at/],
  ["NACA 2412", /^Wing and airfoil$/],
])("reads a saved sheet that used %s", (sectionName, expected) => {
  window.localStorage.setItem(VIEW_KEY, JSON.stringify({ sectionName }));
  const store = createStore();
  store.set(wingSectionNameAtom, sectionName);
  renderSheet(store);

  expect(title()).toMatch(expected);
  expect(confirmButton()).toBeVisible();
});

it("asks again after the entries are reset", async () => {
  renderSheet();
  await preview("2412");
  use();
  fireEvent.click(screen.getByRole("button", { name: "Reset wing entries" }));

  expect(screen.getByText("The wing has no airfoil yet.")).toBeVisible();
  expect(confirmButton()).toBeNull();
});

it("offers Clark Y first as a provisional suggestion with 4412 second, and withholds CL max without tunnel data", () => {
  const store = renderSheet();

  const list = screen
    .getByLabelText("Search or type a designation")
    .parentElement!.querySelector("ul")!;
  const items = within(list).getAllByRole("button");
  expect(items[0]).toHaveTextContent(/Clark Y/);
  expect(items[0]).toHaveTextContent(/Provisional/);
  expect(items[1]).toHaveTextContent(/NACA 4412/);
  expect(screen.getByText(/Clark Y is suggested/)).toBeVisible();

  use();
  expect(screen.getByText("The wing uses Clark Y")).toBeVisible();
  expect(store.get(wingSectionNameAtom)).toBe("Clark Y");
  expect(entry("clmaxAtRe3M")).toHaveValue("");
  expect(screen.queryByText("Clean stall speed")).toBeNull();
  expect(screen.getByText("Wing CL max is not available yet.")).toBeVisible();
});
