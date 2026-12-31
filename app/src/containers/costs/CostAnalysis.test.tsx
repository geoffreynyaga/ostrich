import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";

import CostAnalysis from "./CostAnalysis";

vi.mock("plotly.js-basic-dist", () => ({ default: {} }));
vi.mock("react-plotly.js/factory", () => ({
  __esModule: true,
  default: () => () => null,
}));

test("prices the aircraft, refuses a blank weight and prices a heavier one", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CostAnalysis />
    </QueryClientProvider>
  );
  const price = (amount: string) =>
    screen.findByRole("heading", {
      name: `The lowest selling price is ${amount}`,
    });
  expect(await price("$1,288,289")).toBeVisible();

  const weight = screen.getByLabelText(/^Airframe structural weight/);
  fireEvent.change(weight, { target: { value: "" } });
  expect(screen.queryByRole("button", { name: "Calculate again" })).toBeNull();

  fireEvent.change(weight, { target: { value: "2000" } });
  fireEvent.click(screen.getByRole("button", { name: "Calculate again" }));
  expect(await price("$1,402,433")).toBeVisible();
});
