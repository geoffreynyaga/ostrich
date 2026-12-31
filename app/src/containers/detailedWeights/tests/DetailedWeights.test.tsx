import { render, screen, within } from "@testing-library/react";
import { Provider, createStore } from "jotai";

import { mtowLbAtom } from "../../../domain/atoms";
import DetailedWeights from "../DetailedWeights";

const renderSheet = (store = createStore()) => {
  render(
    <Provider store={store}>
      <DetailedWeights />
    </Provider>
  );
  return store;
};

beforeEach(() => {
  window.localStorage.clear();
});

test("the sheet reports the weight Sheet 01 carried forward", () => {
  const store = createStore();
  store.set(mtowLbAtom, 4200);
  renderSheet(store);

  expect(
    screen.getByRole("heading", { name: "Weight of each component" })
  ).toBeVisible();
  expect(screen.getAllByText("4,200 lb").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Hydraulic system").length).toBeGreaterThan(0);
});

test("hydraulic weight follows the selected takeoff weight", () => {
  const store = createStore();
  store.set(mtowLbAtom, 3000);
  renderSheet(store);
  const column = screen.getByRole<HTMLTableCellElement>("columnheader", { name: "Average, lb" });
  const table = column.closest("table")!;
  const row = within(table).getByText("Hydraulic system").closest("tr")!;
  expect(row.cells[column.cellIndex]).toHaveTextContent(/^3\.0$/);
});
