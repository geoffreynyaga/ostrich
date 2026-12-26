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

  it("puts the largest effect first", () => {
    Object.values(analyze().metrics).forEach(({ items }) => {
      const effects = items.map(({ maxAbsDelta }) => maxAbsDelta);
      expect(effects).toEqual([...effects].sort((a, b) => b - a));
      expect(items).toHaveLength(5);
    });
  });

  it("moves mass, power and endurance the way physics says", () => {
    const { item } = analyze();
    expect(item("takeoffKg", "range").high.delta).toBeGreaterThan(0);
    expect(item("takeoffKg", "payloadMass").high.delta).toBeGreaterThan(0);
    expect(item("cruisePowerW", "payloadMass").high.delta).toBeGreaterThan(0);
    expect(item("enduranceMin", "payloadMass").high.delta).toBeLessThan(0);

    // Slow and heavy, lift drag dominates, so a shorter wing costs power.
    const slow = analyze({
      outboundKm: "25",
      returnKm: "25",
      span: "2.2",
      cruiseSpeed: "52",
    });
    expect(slow.item("cruisePowerW", "span").low.delta).toBeGreaterThan(0);
    expect(slow.item("enduranceMin", "span").low.delta).toBeLessThan(0);
  });

  it("names the check that sizes the battery, and one that fails", () => {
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
  });

  it("flags the altitude limit without hiding what lies past it", () => {
    const { item } = analyze({ ceiling: "105" });
    const { high, low } = item("cruisePowerW", "cruiseAltitude");
    expect(high.failureReason).toBe("Above the 105 m maximum altitude");
    expect(high.delta).not.toBeNull();
    expect(low.causesFailure).toBe(false);
  });

  it("does not make up a payload step when nothing is carried", () => {
    const { metrics } = analyze({
      payloadMass: "0",
      payloadEvent: "retain",
      deliveredMass: "",
    });
    expect(metrics.takeoffKg.items.map(({ id }) => id)).not.toContain(
      "payloadMass"
    );
  });

  it("marks the rows whose cost is only partly counted", () => {
    const { metrics, costCards } = analyze();
    const notes = Object.fromEntries(
      metrics.takeoffKg.items.map(({ id, uncounted }) => [
        id,
        uncounted?.note ?? null,
      ])
    );
    expect(notes).toEqual({
      range: null,
      payloadMass: null,
      cruiseAltitude: null,
      span: "wing mass not counted",
      cruiseSpeed: "motor mass not counted",
    });
    const headlines = costCards.map(({ headline }) => headline).join("\n");
    expect(headlines).toMatch(/10% more payload adds [\d.]+ kg/);
    expect(headlines).not.toMatch(/wingspan|airspeed/);
  });

  it("waits for a missing mission time instead of assuming one", () => {
    const { draft } = testStudy({
      ...FLYING_WING,
      profile: "overhead",
      timeMeasure: "endurance",
      requiredTime: "",
    });
    const result = analyzeDroneSensitivity(draft, 0.1);
    expect(result.status).toBe("blocked");
    if (result.status === "blocked")
      expect(result.missing.map(({ id }) => id)).toContain("requiredTime");
  });
});

describe("SensitivityStep screen", () => {
  it("shows the report and switches metric and step", async () => {
    const user = userEvent.setup();
    renderDrones("/sensitivity", testStudy(FLYING_WING));

    expect(
      await screen.findByRole("region", { name: "Requirement cost summary" })
    ).toBeVisible();
    expect(
      screen.getByRole("img", { name: /Tornado chart of takeoff mass/i })
    ).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Binding limit diagnosis" })
    ).toBeVisible();

    const chart = screen.getByRole("img", { name: /Tornado chart/ });
    expect(within(chart).getByText("wing mass not counted")).toBeVisible();
    const table = within(screen.getByRole("table"));
    expect(table.getByText("wing mass not counted")).toBeVisible();
    await user.hover(table.getByRole("button", { name: "Help for Wingspan" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      /Structure is a fixed share of the mass/
    );

    await user.click(screen.getByRole("button", { name: "Endurance" }));
    expect(
      await screen.findByRole("img", { name: /Tornado chart of endurance/i })
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "±20%" }));
    expect(
      await screen.findByRole("columnheader", { name: "At +20%" })
    ).toBeVisible();
  });

  it("links to the steps that hold what is missing", async () => {
    renderDrones("/sensitivity", testStudy({ launch: "catapult" }));

    expect(await screen.findByText("This result waits for:")).toBeVisible();
    expect(screen.getByRole("link", { name: "Mission" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Design" })).toBeVisible();
    expect(
      screen.queryByRole("img", { name: /Tornado chart/i })
    ).not.toBeInTheDocument();
  });
});
