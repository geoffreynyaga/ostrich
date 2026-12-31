import { screen, within } from "@testing-library/react";

import vtolSurvey from "../model/designs/vtol-survey.json";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

test("Aerodynamics waits for its entries, then shows figures that agree with each other", async () => {
  const blank = testStudy({});
  const waiting = renderDrones("/aerodynamics", blank);
  await screen.findByText("Waiting for:");
  for (const [name, path] of [
    ["Layout", "layout"],
    ["Design", "design"],
    ["Sizing", "sizing"],
    ["Altitude", "altitude"],
  ])
    expect(screen.getByRole("link", { name })).toHaveAttribute(
      "href",
      `/drones/${blank.id}/${path}`
    );
  waiting.unmount();

  renderDrones("/aerodynamics", testStudy(vtolSurvey));
  const title = await screen.findByRole(
    "heading",
    { level: 1, name: /^Span efficiency/ },
    { timeout: 5000 }
  );
  const efficiency = Number(/[\d.]+/.exec(title.textContent!)![0]);
  const panel = within(
    screen.getByRole("complementary", { name: "Results and entries" })
  );
  const figure = (label: string) =>
    Number.parseFloat(panel.getByText(label).parentElement!.textContent!.slice(label.length));
  const lift = figure("Lift coefficient");
  const drag = figure("Induced drag coefficient");
  // Induced drag by hand, for a straight wing of 2.9483 m by 0.3276 m.
  const aspectRatio = 2.9483 / 0.3276;
  expect(
    (drag * Math.PI * aspectRatio * efficiency) / lift ** 2
  ).toBeCloseTo(1, 1);
  expect(figure("Lift / induced drag") / (lift / drag)).toBeCloseTo(1, 1);
  // A tail moves the neutral point behind the quarter chord, at 82 mm.
  expect(figure("Neutral point")).toBeGreaterThan(82);
  expect(figure("Neutral point")).toBeLessThan(327.6);
});
