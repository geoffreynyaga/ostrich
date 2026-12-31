import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";

import {
  committedStagesAtom,
  cruiseFractionAtom,
  designRangeKmAtom,
  mtowLbAtom,
  passengerCountAtom,
  pilotCountAtom,
  quantityStatusesAtom,
} from "../../domain/atoms";
import MTOWSizing from "./MTOWSizing";

test("sizes a mission, hands the chosen weight to later sheets and takes it back", async () => {
  const store = createStore();
  const before = {
    weight: store.get(mtowLbAtom),
    statuses: store.get(quantityStatusesAtom),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Provider store={store}>
        <MTOWSizing />
      </Provider>
    </QueryClientProvider>
  );
  const enter = (label: string, value: string) =>
    fireEvent.change(
      screen.getByLabelText(new RegExp(`^${label}`), {
        selector: "input, select",
      }),
      { target: { value } }
    );
  enter("Aircraft", "GA_Single");
  enter("Passengers", "3");
  enter("Crew", "1");
  enter("Range", "850");

  expect(
    await screen.findByRole("button", { name: "Use 2,715 lb" })
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /^Sadraey/ }));
  fireEvent.click(screen.getByRole("button", { name: "Use 2,795 lb" }));

  expect(store.get(mtowLbAtom)).toBeCloseTo(2795, -1);
  expect(store.get(designRangeKmAtom)).toBe(850);
  expect(store.get(passengerCountAtom)).toBe(3);
  expect(store.get(pilotCountAtom)).toBe(1);
  expect(store.get(cruiseFractionAtom)).toBeLessThan(1);
  expect(store.get(quantityStatusesAtom).cruiseFraction).toBe("confirmed");
  expect(store.get(committedStagesAtom).mtow).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: /^Go back to/ }));
  expect(store.get(mtowLbAtom)).toBe(before.weight);
  expect(store.get(quantityStatusesAtom)).toEqual(before.statuses);
  expect(store.get(committedStagesAtom).mtow).toBe(false);

  enter("Range", "");
  expect(
    screen.getByText("Enter a design range greater than 0 km.")
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: /^Use/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /^Sadraey/ })).toBeNull();
});
