import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import {
  clMaxAtom,
  stallSpeedKcasAtom,
  wingLoadingOverrideAtom,
} from "../../domain/atoms";
import { numberIn, readingOf } from "../../testing/readings";
import StallLimits from "./StallLimits";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

test("edits here move the shared stall speed and wing loading, never the design CL max", () => {
  const store = createStore();
  store.set(clMaxAtom, 1.8);
  store.set(stallSpeedKcasAtom, 61);
  store.set(wingLoadingOverrideAtom, 20);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Provider store={store}>
        <StallLimits />
      </Provider>
    </QueryClientProvider>
  );
  const heading = screen.getByRole("heading", { level: 1 });
  const needed = () => numberIn(readingOf("CL max needed"));
  const enter = (name: RegExp, value: string) => {
    const field = screen.getByLabelText(name);
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
  };

  // CL max = (W/S) ÷ ½·ρ₀·(1.688·Vs)², Gudmundsson eq. (3-7).
  expect(needed()).toBeCloseTo(1.587, 3);
  expect(heading).toHaveTextContent("The wing can stall at 61 kt");

  enter(/^Wing loading/, "26");
  expect(store.get(wingLoadingOverrideAtom)).toBe(26);
  expect(needed()).toBeCloseTo(2.063, 2);
  expect(heading).toHaveTextContent("The wing cannot stall at 61 kt");

  enter(/^Wing loading/, "-4");
  expect(store.get(wingLoadingOverrideAtom)).toBe(26);

  enter(/^Target stall speed/, "70");
  expect(store.get(stallSpeedKcasAtom)).toBe(70);
  expect(heading).toHaveTextContent("The wing can stall at 70 kt");
  expect(store.get(clMaxAtom)).toBe(1.8);

  fireEvent.click(screen.getByText(/^Go back to the stall limit/));
  expect(store.get(wingLoadingOverrideAtom)).toBeNull();
  expect(needed()).toBeCloseTo(1.8, 3);
});
