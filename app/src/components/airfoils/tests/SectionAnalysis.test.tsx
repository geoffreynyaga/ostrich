import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { setCalculationClient } from "../../../api/client";
import { localCalculationClient } from "../../../api/localCalculationClient";
import { SectionAnalysis } from "../SectionAnalysis";

afterEach(() => setCalculationClient(null));

function setup() {
  const client = new QueryClient();
  const calculate = vi.fn(localCalculationClient.sectionAnalysis);
  setCalculationClient({
    ...localCalculationClient,
    sectionAnalysis: calculate,
  });
  const view = (designation: string | null) => (
    <QueryClientProvider client={client}>
      <SectionAnalysis designation={designation} />
    </QueryClientProvider>
  );
  const { rerender } = render(view("2412"));
  return { calculate, change: (name: string | null) => rerender(view(name)) };
}
const enter = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function fill() {
  await userEvent.click(screen.getByText("NeuralFoil section analysis"));
  await screen.findByLabelText("Ncrit");
  enter("Reynolds number", "500000");
  enter("Mach number", "0.05");
  enter("Ncrit", "9");
  enter("Angle of attack [°]", "4");
}

it("loads on demand, updates with the chosen section and clears stale results", async () => {
  const { calculate, change } = setup();
  expect(calculate).not.toHaveBeenCalled();
  await fill();
  expect(await screen.findByText("0.7450")).toBeVisible();
  expect(screen.getByText("0.00861")).toBeVisible();
  expect(screen.getByText("0.9715")).toBeVisible();
  expect(calculate).toHaveBeenCalledTimes(1);
  change("0012");
  expect(screen.queryByText("0.7450")).toBeNull();
  expect(await screen.findByText("Model confidence")).toBeVisible();
  expect(calculate).toHaveBeenLastCalledWith(
    expect.objectContaining({ designation: "0012" })
  );
  enter("Mach number", " ");
  expect(screen.queryByText("Model confidence")).toBeNull();
  enter("Mach number", "0.8");
  expect(screen.getByText(/supports Mach up to/)).toBeVisible();
  expect(calculate).toHaveBeenCalledTimes(2);
  change(null);
  expect(screen.getByText(/Select or enter/)).toBeVisible();
});

it("lets a reviewer inspect a sampled angle and switch polar modes without solving again", async () => {
  const { calculate } = setup();
  await fill();
  await screen.findByText("0.7450");
  enter("End angle [°]", "8");
  const slider = await screen.findByRole("slider");
  const count = calculate.mock.calls.length;
  fireEvent.change(slider, { target: { value: "20" } });
  expect(slider).toHaveAttribute("aria-valuetext", "6°");

  // Step forward with the button control
  await userEvent.click(screen.getByRole("button", { name: "Next angle" }));
  expect(slider).toHaveAttribute("aria-valuetext", "6.1°");

  // Switch across all 4 chart modes without triggering another calculation
  await userEvent.click(screen.getByRole("button", { name: "Drag polar" }));
  expect(
    screen.getByRole("img", { name: /Drag polar for NACA 2412/ })
  ).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: "Efficiency" }));
  expect(
    screen.getByRole("img", { name: /Efficiency for NACA 2412/ })
  ).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: "Moment" }));
  expect(
    screen.getByRole("img", { name: /Moment for NACA 2412/ })
  ).toBeVisible();

  expect(calculate).toHaveBeenCalledTimes(count);

  enter("End angle [°]", "3");
  expect(screen.queryByRole("slider")).toBeNull();
  expect(screen.queryByText("Drag coefficient")).toBeNull();
});

it("compares against a second NACA section with matched flow, chart overlay, and summary table", async () => {
  const { calculate } = setup();
  await fill();
  await screen.findByText("0.7450");
  enter("Angle of attack [°]", "-4");
  enter("End angle [°]", "18");
  await screen.findByRole("slider");

  // Reject invalid designation and self-comparison
  enter("Compare with", "9999X");
  expect(
    screen.getByText(/Choose Clark Y or a NACA 4- or 5-digit section/)
  ).toBeVisible();
  enter("Compare with", "2412");
  expect(screen.getByText(/Choose a different section/)).toBeVisible();

  // Enter valid comparison section
  enter("Compare with", "0012");
  const table = await screen.findByRole("table", {
    name: /Polar comparison between NACA 2412 and NACA 0012/,
  });
  expect(table).toBeVisible();
  expect(within(table).getByText("NACA 2412")).toBeVisible();
  expect(within(table).getByText("NACA 0012")).toBeVisible();
  expect(within(table).getByText("Delta")).toBeVisible();
  expect(within(table).getByText("CL max")).toBeVisible();
  expect(within(table).getByText("Stall angle")).toBeVisible();
  expect(within(table).getByText("Zero-lift angle")).toBeVisible();
  expect(within(table).getByText("Min CD")).toBeVisible();
  expect(within(table).getByText("Max L/D")).toBeVisible();
  expect(within(table).getByText("Min confidence")).toBeVisible();

  // Chart mentions the comparison airfoil
  expect(
    screen.getByRole("img", { name: /Compared against NACA 0012/ })
  ).toBeVisible();

  // Verified matched flow parameters were passed to sectionAnalysis
  expect(calculate).toHaveBeenLastCalledWith(
    expect.objectContaining({
      designation: "0012",
      reynolds: 500_000,
      mach: 0.05,
      nCrit: 9,
      alphaDeg: -4,
      endDeg: 18,
    })
  );
});

it("warns when model confidence drops near stall", async () => {
  setup();
  await fill();
  await screen.findByText("0.7450");
  enter("Angle of attack [°]", "-4");
  enter("End angle [°]", "26");
  expect(
    await screen.findByText(/Low confidence at \d+ of 41 angles for NACA 2412/)
  ).toBeVisible();
});

it("sweeps far enough to bracket zero lift and stall at aviation Reynolds numbers", async () => {
  const { change } = setup();
  change("4412");
  await fill();
  enter("Reynolds number", "6000000");
  await userEvent.click(
    screen.getByRole("button", { name: "Sweep −6° to 22°" })
  );
  const table = await screen.findByRole("table", {
    name: "Polar summary for NACA 4412",
  });
  expect(within(table).queryByText("—")).toBeNull();
  expect(within(table).queryByText("Outside sweep")).toBeNull();
});

it("does not report a stall the sweep never reached", async () => {
  setup();
  await fill();
  enter("End angle [°]", "8");
  const table = await screen.findByRole("table", {
    name: "Polar summary for NACA 2412",
  });
  expect(within(table).getByText("Outside sweep")).toBeVisible();
  expect(within(table).getByText(/^≥ /)).toBeVisible();
});

it("leaves Ncrit for the person to enter when it fills the sweep", async () => {
  const { calculate } = setup();
  await userEvent.click(screen.getByText("NeuralFoil section analysis"));
  await userEvent.click(
    await screen.findByRole("button", { name: "Sweep −6° to 22°" })
  );
  enter("Reynolds number", "500000");
  enter("Mach number", "0.05");
  expect(screen.getByLabelText("Ncrit")).toHaveValue("");
  expect(calculate).not.toHaveBeenCalled();
});

it("puts the Reynolds and confidence cautions on one line", async () => {
  setup();
  await fill();
  enter("Reynolds number", "900");
  enter("Angle of attack [°]", "-6");
  enter("End angle [°]", "22");
  expect(
    await screen.findByText(
      /^Reynolds number outside 1,000 to 100 million\. Low confidence at \d+ of 41 angles for NACA 2412\.$/
    )
  ).toBeVisible();
});

it("names only the comparison section when it alone has low confidence", async () => {
  const { calculate } = setup();
  calculate.mockImplementation(async (request) =>
    (await localCalculationClient.sectionAnalysis(request)).map((point) => ({
      ...point,
      confidence: request.designation === "0012" ? 0.5 : 0.95,
    }))
  );
  await fill();
  enter("End angle [°]", "10");
  enter("Compare with", "0012");
  expect(
    await screen.findByText("Low confidence at 41 of 41 angles for NACA 0012.")
  ).toBeVisible();
});

it("offers a retry when the model is unavailable", async () => {
  const { calculate } = setup();
  calculate.mockRejectedValueOnce(new Error("Missing chunk"));
  await fill();
  await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
  expect(await screen.findByText("0.7450")).toBeVisible();
});
