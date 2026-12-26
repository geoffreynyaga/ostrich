import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import vtolSurvey from "../model/designs/vtol-survey.json";
import { renderDrones, testStudy } from "./renderDrones";

describe("Drone AerodynamicsStep", () => {
  test("gates cleanly and links to owning steps when geometry or cruise inputs are missing", async () => {
    const study = testStudy({});
    renderDrones("/aerodynamics", study);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Aerodynamics" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Waiting for:")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Layout" })).toHaveAttribute(
      "href",
      `/drones/${study.id}/layout`
    );
    expect(screen.getByRole("link", { name: "Design" })).toHaveAttribute(
      "href",
      `/drones/${study.id}/design`
    );
    expect(screen.getByRole("link", { name: "Sizing" })).toHaveAttribute(
      "href",
      `/drones/${study.id}/sizing`
    );
    expect(screen.getByRole("link", { name: "Altitude" })).toHaveAttribute(
      "href",
      `/drones/${study.id}/altitude`
    );
  });

  test("solves and renders VLM results, spanwise lift chart, and comparison controls for a complete study", async () => {
    const user = userEvent.setup();
    const study = testStudy(vtolSurvey as Record<string, string>);
    renderDrones("/aerodynamics", study);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Span efficiency/i,
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Lift across the span",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Stability, per radian",
      })
    ).toBeInTheDocument();
    expect(screen.getByText("Lift / induced drag")).toBeInTheDocument();
    expect(screen.getByText("Neutral point")).toBeInTheDocument();

    const chart = screen.getByRole("heading", { name: "Lift across the span" });
    expect(
      screen
        .getByRole("group", { name: "Camera preset" })
        .compareDocumentPosition(chart)
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    // Turn on side-by-side comparison via preset button.
    await user.click(screen.getByRole("button", { name: "−3° twist" }));
    expect(
      await screen.findByRole("columnheader", { name: "−3° twist" })
    ).toBeInTheDocument();
  });
});
