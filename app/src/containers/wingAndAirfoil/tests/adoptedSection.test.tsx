import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";

import { wingSectionNameAtom } from "../../../domain/atoms";
import WingAndAirfoil from "../WingAndAirfoil";

test("the sheet takes over an airfoil that another sheet chose", async () => {
  const store = createStore();
  store.set(wingSectionNameAtom, "NACA 23012");
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <WingAndAirfoil />
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
  expect(await screen.findByText("The wing uses NACA 23012")).toBeVisible();
  expect(store.get(wingSectionNameAtom)).toBe("NACA 23012");
});
