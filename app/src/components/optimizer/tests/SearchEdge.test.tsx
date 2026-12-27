import { render, screen } from "@testing-library/react";

import { SearchEdge } from "../SearchEdge";

const RANGE = { low: 0, high: 10 };

it("names what sits at a search bound but not at a real limit", () => {
  const { container, rerender } = render(
    <SearchEdge
      ranges={[
        { label: "Wingspan", value: 9.8, ...RANGE },
        { label: "Root chord", value: 0.2, ...RANGE },
        { label: "Taper ratio", value: 10, ...RANGE, realLimit: "high" },
        { label: "Tip chord", value: 5, ...RANGE },
      ]}
    />
  );
  expect(
    screen.getByText("At the edge of the search: wingspan, root chord.")
  ).toBeVisible();
  rerender(<SearchEdge ranges={[{ label: "Tip chord", value: 5, ...RANGE }]} />);
  expect(container).toBeEmptyDOMElement();
});
