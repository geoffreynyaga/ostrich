import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import * as a from "../../../domain/atoms";
import AircraftLayout from "../AircraftLayout";

// jsdom has no WebGL. The drawn geometry is tested in meshes.test.ts.
vi.mock("../Viewport", () => ({ Viewport: () => null }));

test("parts appear as sizes are confirmed, and one project's choices stay out of another", async () => {
  const store = createStore();
  const open = (project: string) =>
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={[`/projects/${project}/aircraft-layout`]}>
          <Routes>
            <Route
              path="/projects/:id/aircraft-layout"
              element={<AircraftLayout />}
            />
          </Routes>
        </MemoryRouter>
      </Provider>
    );
  const part = (name: string) =>
    screen.getByRole("button", { name: new RegExp(`^${name}`) });

  const kestrel = open("kestrel");
  expect(
    await screen.findByRole("heading", { name: "No parts can be drawn yet" })
  ).toBeVisible();

  act(() => {
    store.set(a.mtowLbAtom, 5543);
    store.set(a.fuelFractionAtom, 0.15);
    store.set(a.pilotCountAtom, 2);
    store.set(a.passengerCountAtom, 4);
  });
  expect(part("Fuselage")).not.toHaveTextContent("Not drawn");
  expect(part("Wing")).toHaveTextContent("Not drawn");

  act(() => {
    store.set(a.aspectRatioAtom, 7.8);
    store.set(a.wingLoadingOverrideAtom, 22.7);
  });
  expect(part("Wing")).toHaveTextContent("to settle");
  expect(part("Engine installation")).toHaveTextContent("Not drawn");

  fireEvent.click(screen.getByRole("button", { name: "Confirm all parts" }));
  expect(part("Wing")).not.toHaveTextContent("to settle");
  expect(store.get(a.quantityStatusesAtom).taperRatio).toBe("confirmed");
  fireEvent.click(screen.getByRole("button", { name: "Carbon fibre" }));
  kestrel.unmount();

  const ibis = open("ibis");
  expect(part("Wing")).toHaveTextContent("to settle");
  expect(screen.getByText("Not chosen")).toBeVisible();
  ibis.unmount();

  open("kestrel");
  expect(part("Wing")).not.toHaveTextContent("to settle");
  expect(screen.queryByText("Not chosen")).toBeNull();
});
