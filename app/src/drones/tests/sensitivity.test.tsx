import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { evaluate } from "../model/evaluate";
import {
  analyzeDroneSensitivity,
  type DroneSensitivityMetric,
} from "../model/sensitivity";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

/** The fixture's wing is too thin to hold its payload box inside. */
const STUDY = { ...FLYING_WING, mount: "belly" };

function analyze(changes: Record<string, string> = {}, step = 0.1) {
  const { draft } = testStudy({ ...STUDY, ...changes });
  const result = analyzeDroneSensitivity(draft, step);
  if (result.status !== "ok") throw new Error(result.status);
  const item = (metric: DroneSensitivityMetric, id: string) =>
    result.metrics[metric].items.find((candidate) => candidate.id === id)!;
  return { ...result, item };
}

describe("analyzeDroneSensitivity", () => {
  it("matches a study sized with the changed entry, and leaves the draft alone", () => {
    const { draft } = testStudy(FLYING_WING);
    const before = JSON.stringify(draft);
    analyzeDroneSensitivity(draft, 0.1);
    expect(JSON.stringify(draft)).toBe(before);

    const further = evaluate(
      testStudy({ ...FLYING_WING, outboundKm: "66", returnKm: "66" }).draft
    );
    if (further.status !== "ok") throw new Error(further.status);
    const { item } = analyze();
    expect(item("takeoffKg", "range").high.metricValue).toBeCloseTo(
      further.takeoffKg,
      6
    );
    expect(item("batteryKg", "range").high.metricValue).toBeCloseTo(
      further.batteryKg,
      6
    );
  });

  it("names the limit that sizes the battery, and flags the ones a change breaks", () => {
    expect(analyze().diagnosis).toMatchObject({
      status: "feasible",
      headline: "Reserve at landing sets the battery size",
    });
    const wide = analyze({ spanLimit: "3" });
    expect(wide.diagnosis).toMatchObject({
      status: "infeasible",
      headline: "Wingspan limit: not met",
    });
    // Already over the limit, so a longer wing breaks nothing new.
    expect(wide.item("takeoffKg", "span").high.causesFailure).toBe(false);

    const { high, low } = analyze({ ceiling: "105" }).item(
      "cruisePowerW",
      "cruiseAltitude"
    );
    expect(high.failureReason).toBe("Above the 105 m maximum altitude");
    expect(high.delta).not.toBeNull();
    expect(low.causesFailure).toBe(false);
  });
});

test("the report shows costs once the mission is complete, and what it waits for until then", async () => {
  const view = renderDrones("/sensitivity", testStudy(FLYING_WING));
  const chart = await screen.findByRole("img", {
    name: /Tornado chart of takeoff mass/i,
  });
  expect(within(chart).getByText("wing mass not counted")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Endurance" }));
  expect(
    await screen.findByRole("img", { name: /Tornado chart of endurance/i })
  ).toBeVisible();
  view.unmount();

  const { requiredTime: _, ...open } = FLYING_WING;
  renderDrones(
    "/sensitivity",
    testStudy({ ...open, profile: "overhead", timeMeasure: "endurance" })
  );
  expect(await screen.findByText("This result waits for:")).toBeVisible();
  expect(screen.queryByRole("img", { name: /Tornado chart/i })).toBeNull();
});
