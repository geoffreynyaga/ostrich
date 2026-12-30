import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import CalculatorsIndex from "./CalculatorsIndex";
import MtowCalculator from "./MtowCalculator";
import StallSpeedCalculator from "./StallSpeedCalculator";
import WingLoadingCalculator from "./WingLoadingCalculator";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/calculators" element={<CalculatorsIndex />} />
        <Route
          path="/calculators/wing-loading"
          element={<WingLoadingCalculator />}
        />
        <Route
          path="/calculators/stall-speed"
          element={<StallSpeedCalculator />}
        />
        <Route path="/calculators/mtow" element={<MtowCalculator />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("Standalone engineering calculators", () => {
  test("index page lists and links to all three standalone calculators and project creation", () => {
    renderAt("/calculators");

    expect(
      screen.getByRole("heading", { name: /aircraft engineering calculators/i })
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: /open wing loading calculator/i })
    ).toHaveAttribute("href", "/calculators/wing-loading");
    expect(
      screen.getByRole("link", { name: /open stall speed calculator/i })
    ).toHaveAttribute("href", "/calculators/stall-speed");
    expect(
      screen.getByRole("link", { name: /open takeoff weight \(mtow\) calculator/i })
    ).toHaveAttribute("href", "/calculators/mtow");
    expect(
      screen.getByRole("link", { name: /start an aircraft project/i })
    ).toHaveAttribute("href", "/projects/create");
    expect(
      screen.getByRole("link", { name: /read engineering guides/i })
    ).toHaveAttribute("href", "/guides");
  });

  test("wing loading calculator starts unfilled, blocks calculation until valid, and loads worked example", async () => {
    const user = userEvent.setup();
    renderAt("/calculators/wing-loading");

    const weightInput = screen.getByLabelText(/aircraft weight/i);
    const areaInput = screen.getByLabelText(/wing reference area/i);
    expect(weightInput).toHaveValue("");
    expect(areaInput).toHaveValue("");

    // Unresolved state: no derived results or chart rendered yet.
    expect(
      screen.getByRole("region", { name: /results waiting for inputs/i })
    ).toBeVisible();
    expect(
      screen.queryByRole("region", { name: /wing loading results/i })
    ).not.toBeInTheDocument();

    // Invalid input blocks calculation and shows an error.
    await user.type(weightInput, "-100");
    await user.type(areaInput, "174");
    expect(screen.getByRole("alert")).toHaveTextContent(/greater than 0/i);
    expect(
      screen.queryByRole("region", { name: /wing loading results/i })
    ).not.toBeInTheDocument();

    // Load worked example explicitly.
    await user.click(
      screen.getByRole("button", { name: /load worked example/i })
    );
    expect(weightInput).toHaveValue("2550");
    expect(areaInput).toHaveValue("174");
    expect(
      screen.getByRole("region", { name: /wing loading results/i })
    ).toHaveTextContent("14.66 lb/ft²");
    expect(
      screen.getByRole("img", { name: /wing loading versus wing area curve/i })
    ).toBeInTheDocument();

    // CTA and cross-links present; no workbook references.
    expect(
      screen.getByRole("link", { name: /start an aircraft project/i })
    ).toHaveAttribute("href", "/projects/create");
    expect(document.body.textContent).not.toMatch(/workbook|spreadsheet cell/i);

    // Clear returns to unresolved state.
    await user.click(screen.getByRole("button", { name: /clear inputs/i }));
    expect(weightInput).toHaveValue("");
    expect(
      screen.queryByRole("region", { name: /wing loading results/i })
    ).not.toBeInTheDocument();
  });

  test("stall speed calculator starts unfilled, loads worked example, and toggles chart mode", async () => {
    const user = userEvent.setup();
    renderAt("/calculators/stall-speed");

    expect(screen.getByLabelText(/wing loading/i)).toHaveValue("");
    expect(screen.getByLabelText(/maximum lift coefficient/i)).toHaveValue("");
    expect(screen.getByLabelText(/isa altitude/i)).toHaveValue("");
    expect(
      screen.queryByRole("region", { name: /stall speed results/i })
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /load worked example/i })
    );

    expect(
      screen.getByRole("region", { name: /stall speed results/i })
    ).toBeVisible();
    expect(
      screen.getByRole("img", { name: /stall speed versus isa altitude/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /vs vs clmax/i }));
    expect(
      screen.getByRole("img", {
        name: /stall speed versus maximum lift coefficient/i,
      })
    ).toBeInTheDocument();

    expect(document.body.textContent).not.toMatch(/workbook|spreadsheet cell/i);
  });

  test("MTOW calculator starts unfilled and renders breakdown and convergence chart for worked example", async () => {
    const user = userEvent.setup();
    renderAt("/calculators/mtow");

    expect(screen.getByLabelText(/aircraft category/i)).toHaveValue("");
    expect(screen.getByLabelText(/design range/i)).toHaveValue("");
    expect(
      screen.queryByRole("region", { name: /mtow sizing results/i })
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /load worked example/i })
    );

    expect(
      screen.getByRole("region", { name: /mtow sizing results/i })
    ).toBeVisible();
    expect(
      screen.getByRole("region", { name: /method comparison table/i })
    ).toHaveTextContent(/Raymer/);
    expect(
      screen.getByRole("img", { name: /takeoff weight from 4 methods/i })
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/workbook|spreadsheet cell/i);
  });
});
