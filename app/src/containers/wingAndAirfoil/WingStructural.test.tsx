import { act, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import {
  aspectRatioAtom,
  clMaxAtom,
  mtowLbAtom,
  stallSpeedKcasAtom,
  taperRatioAtom,
  wingLoadingOverrideAtom,
} from "../../domain/atoms";
import WingStructural from "./WingStructural";

test("structure waits for a real wing and follows changes to the sizing method", () => {
  const store = createStore();
  store.set(mtowLbAtom, 3600);
  render(<Provider store={store}><WingStructural /></Provider>);

  expect(screen.getByRole("status")).toHaveTextContent(/aspect ratio.*wing loading/i);
  expect(screen.queryByText(/\d+ ribs/)).toBeNull();
  expect(screen.queryByText("Both wings")).toBeNull();

  act(() => {
    store.set(aspectRatioAtom, 10.4);
    store.set(wingLoadingOverrideAtom, 20);
    store.set(taperRatioAtom, 0.5);
  });
  // 180 square feet at aspect ratio 10.4 gives a 43.27 ft span.
  const rail = screen.getByText("From other sheets").closest("details")!;
  expect(rail).toHaveTextContent(/Span.*13\.188/);
  expect(rail).toHaveTextContent(/Mean chord.*1\.268/);
  expect(screen.getByText("11 ribs")).toBeVisible();
  expect(screen.getByText("Both wings")).toBeVisible();

  act(() => store.set(wingLoadingOverrideAtom, null));
  expect(screen.queryByText("Both wings")).toBeNull();
  expect(screen.queryByText("11 ribs")).toBeNull();
  act(() => {
    store.set(mtowLbAtom, 2400);
    store.set(aspectRatioAtom, 6.4);
    store.set(clMaxAtom, 1.6);
    store.set(stallSpeedKcasAtom, 52);
  });
  expect(screen.getByText("7 ribs")).toBeVisible();
});
