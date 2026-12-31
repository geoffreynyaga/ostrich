import { fireEvent, render, screen } from "@testing-library/react";

import { Hint } from "./Hint";

test("a focused help button gives the formula, its numbers and source outside the scrolling column", () => {
  const { container } = render(
    <div className="overflow-y-auto">
      <Hint
        inputId="mf-prop"
        spec={{
          label: "Propulsion mass fraction",
          body: "Share of take-off mass that is the propulsion group.",
          tex: "MF_{prop} = f_{install} \\cdot \\frac{(P/W)_{ac}}{(P/W)_{pp}}",
          texValues: "0.05 = 1 \\cdot \\frac{0.05}{1.0}",
          cite: "Gundlach, Eq. 6.4",
        }}
      />
    </div>
  );

  fireEvent.focus(
    screen.getByRole("button", { name: "Help for Propulsion mass fraction" })
  );
  const tooltip = screen.getByRole("tooltip");
  expect(tooltip).toHaveTextContent(/MF.*install/);
  expect(tooltip).toHaveTextContent(/0\.05\s*=\s*1/);
  expect(tooltip).toHaveTextContent("Gundlach, Eq. 6.4");
  expect(tooltip.textContent).not.toContain("\\frac");
  expect(container).not.toContainElement(tooltip);
});
