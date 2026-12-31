import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import MtowCalculator from "./MtowCalculator";
import StallSpeedCalculator from "./StallSpeedCalculator";

test("the stall speed calculator gives results only for physical entries", async () => {
  const user = userEvent.setup();
  render(<StallSpeedCalculator />, { wrapper: MemoryRouter });
  const results = () => screen.queryByRole("region", { name: "Stall speed results" });
  expect(results()).toBeNull();

  const wingLoading = screen.getByLabelText(/wing loading/i);
  await user.type(screen.getByLabelText(/maximum lift coefficient/i), "1.9");
  await user.type(screen.getByLabelText(/isa altitude/i), "5000");
  await user.type(wingLoading, "-14.7");
  expect(results()).toBeNull();

  await user.clear(wingLoading);
  await user.type(wingLoading, "14.7");
  // Hand calculation with 1.0555 kg/m³ at 5,000 ft, from the ISA lapse rate.
  expect(results()).toHaveTextContent("51.5 KTAS");
  expect(results()).toHaveTextContent("47.8 KEAS");
  expect(results()).toHaveTextContent("1.0555 kg/m³");
});

test("the takeoff weight calculator solves its worked example with every method", async () => {
  const user = userEvent.setup();
  render(<MtowCalculator />, { wrapper: MemoryRouter });
  expect(screen.queryByRole("region", { name: "MTOW sizing results" })).toBeNull();
  await user.click(screen.getByRole("button", { name: /load worked example/i }));

  // Solved separately from the Breguet range equation and Raymer Table 3.1.
  const results = screen.getByRole("region", { name: "MTOW sizing results" });
  expect(results).toHaveTextContent("Estimated MTOW is 2,977 lb");
  expect(results).toHaveTextContent("940 lb");
  const table = within(screen.getByRole("region", { name: "Method comparison table" }));
  expect(table.getByRole("row", { name: /^Raymer 2,995 / })).toBeVisible();
  expect(table.getByRole("row", { name: /^Gudmundsson 2,863 / })).toBeVisible();
  expect(table.getByRole("row", { name: /^Roskam 2,966 / })).toBeVisible();
  expect(table.getByRole("row", { name: /^Sadraey 3,085 / })).toBeVisible();
});
