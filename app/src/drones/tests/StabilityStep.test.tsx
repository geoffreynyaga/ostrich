import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import vtolSurvey from "../model/designs/vtol-survey.json";
import { renderDrones, testStudy } from "./renderDrones";

const survey = vtolSurvey as Record<string, string>;

describe("Drone Stability", () => {
  test("names what is missing and links to where it is set", async () => {
    const study = testStudy({});
    renderDrones("/stability", study);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Stability" })
    ).toBeInTheDocument();
    const waiting = screen.getByText("Waiting for:").parentElement!;
    for (const [name, path] of [
      ["Layout", "layout"],
      ["Design", "design"],
      ["Sizing", "sizing"],
      ["Altitude", "altitude"],
    ])
      expect(within(waiting).getByRole("link", { name })).toHaveAttribute(
        "href",
        `/drones/${study.id}/${path}`
      );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  test("asks for part positions before it assumes a balance", async () => {
    const { equipmentSetup: _placed, ...unplaced } = survey;
    renderDrones("/stability", testStudy(unplaced));

    expect(
      await screen.findByText("a position for every part")
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  test("shows five motions, and leaves the elevator open until it is sized", async () => {
    const user = userEvent.setup();
    renderDrones("/stability", testStudy(survey));

    expect(
      await screen.findByRole("heading", { level: 1, name: /settle|doubles/ })
    ).toBeInTheDocument();
    const table = screen.getByRole("table");
    for (const term of ["short period", "phugoid", "Dutch roll", "spiral"])
      expect(within(table).getByText(`(${term})`)).toBeInTheDocument();
    // Handling limits are written for aircraft with a pilot aboard.
    expect(
      screen.queryByRole("columnheader", { name: "Handling limit" })
    ).not.toBeInTheDocument();
    expect(screen.getByText("Estimate")).toBeInTheDocument();

    expect(screen.getByText(/elevator chord ratio in/)).toBeInTheDocument();
    expect(screen.getByText(/dive speed ratio in/)).toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: /Elevator angle/ })
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Side gust" }));
    expect(
      screen.getByRole("img", { name: /Side gust: bank and sideslip/ })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  test("draws the elevator angle once its inputs are entered", async () => {
    renderDrones(
      "/stability",
      testStudy({
        ...survey,
        ctrlElevatorChordPct: "35",
        envDiveRatio: "1.3",
        airfoilDesignation: "2412",
      })
    );
    expect(
      await screen.findByRole("img", { name: /Elevator angle/ })
    ).toBeInTheDocument();
  });

  test("starts still when reduced motion is asked for", async () => {
    const user = userEvent.setup();
    const before = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("reduce"),
    })) as typeof window.matchMedia;
    try {
      renderDrones("/stability", testStudy(survey));
      await user.click(
        await screen.findByRole("button", { name: "Upward gust" })
      );
      expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    } finally {
      window.matchMedia = before;
    }
  });
});
