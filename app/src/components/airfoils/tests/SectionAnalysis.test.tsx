import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import reference from "../../../compute/tests/neuralfoilReference.json";
import { SectionAnalysis } from "../SectionAnalysis";

/** Lift coefficient from the original Python model at Re 500,000, Mach 0.05 and 4°. */
const original = (section: string) =>
  reference.find(
    ([name, reynolds, mach, alphaDeg]) =>
      name === section && reynolds === 500000 && mach === 0.05 && alphaDeg === 4
  )![4] as number;
const enter = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const shown = (text: string | null) => Number(/-?\d+\.\d+/.exec(text ?? "")?.[0]);
const lift = async () => {
  await screen.findByText("Lift coefficient");
  return shown(document.body.textContent!.split("Lift coefficient").at(-1)!);
};
const row = (table: HTMLElement, metric: string) =>
  within(within(table).getByRole("row", { name: new RegExp(`^${metric}`) }))
    .getAllByRole("cell")
    .map((cell) => cell.textContent);

it("matches the original model for a section and its comparison, and hides results that lack an entry", async () => {
  const client = new QueryClient();
  const sheet = (designation: string) => (
    <QueryClientProvider client={client}>
      <SectionAnalysis designation={designation} />
    </QueryClientProvider>
  );
  const { rerender } = render(sheet("2412"));
  await userEvent.click(screen.getByText("NeuralFoil section analysis"));
  await screen.findByLabelText("Ncrit");
  enter("Reynolds number", "500000");
  enter("Mach number", "0.05");
  enter("Angle of attack [°]", "4");
  expect(screen.queryByText("Lift coefficient")).toBeNull();
  enter("Ncrit", "9");
  expect(await lift()).toBeCloseTo(original("2412"), 3);

  enter("Compare with", "0012");
  const [, own, other] = row(
    await screen.findByRole("table", { name: /NACA 2412 and NACA 0012/ }),
    "CL max"
  );
  expect(shown(own)).toBeCloseTo(original("2412"), 3);
  expect(shown(other)).toBeCloseTo(original("0012"), 3);

  enter("Compare with", "");
  rerender(sheet("0012"));
  expect(await lift()).toBeCloseTo(original("0012"), 3);
  enter("Mach number", " ");
  expect(screen.queryByText("Lift coefficient")).toBeNull();
});

it("reports a stall only when the sweep reaches it", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SectionAnalysis designation="4412" />
    </QueryClientProvider>
  );
  await userEvent.click(screen.getByText("NeuralFoil section analysis"));
  await screen.findByLabelText("Ncrit");
  enter("Reynolds number", "6000000");
  enter("Mach number", "0.05");
  enter("Ncrit", "9");
  enter("Angle of attack [°]", "4");
  enter("End angle [°]", "8");
  const name = "Polar summary for NACA 4412";
  const short = await screen.findByRole("table", { name });
  expect(row(short, "Stall angle")[1]).toBe("Outside sweep");

  await userEvent.click(screen.getByRole("button", { name: "Sweep −6° to 22°" }));
  const full = await screen.findByRole("table", { name });
  const stallDeg = shown(row(full, "Stall angle")[1]);
  expect(stallDeg).toBeGreaterThan(8);
  expect(stallDeg).toBeLessThan(22);
  // Thin airfoil theory puts zero lift near -4° for 4% camber at 40% chord.
  expect(Math.abs(shown(row(full, "Zero-lift angle")[1]) + 4.15)).toBeLessThan(0.5);
});
