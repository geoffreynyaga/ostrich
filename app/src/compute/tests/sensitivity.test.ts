import { describe, expect, it } from "vitest";

import type { AviationSensitivityMetric } from "../../api/sensitivity";
import { calculateMtowSizing } from "../mtowSizing";
import { analyzeAviationSensitivity } from "../sensitivity";
import { WORKBOOK_SREF_INPUTS } from "./srefSizingFixture";

const MTOW = {
  aircraft_type: "GA_Twin",
  altitude: 10000,
  pax: 4,
  crew: 2,
  payloadLb: 0,
  range: 1200,
  propellerEfficiency: 0.8,
  cruiseSpeedKnots: 140,
  aspectRatio: 7.8,
  cd0: 0.02521994401080592,
  oswaldEfficiency: 0.7555260492234778,
  method: "raymer" as const,
};

const withSref = (
  requirements: Partial<typeof WORKBOOK_SREF_INPUTS.requirements> = {},
  powerLoading = WORKBOOK_SREF_INPUTS.design_point.power_loading_lb_per_hp,
  stepFraction = 0.1
) =>
  analyzeAviationSensitivity({
    mtow: MTOW,
    sref: {
      ...WORKBOOK_SREF_INPUTS,
      requirements: { ...WORKBOOK_SREF_INPUTS.requirements, ...requirements },
      design_point: {
        ...WORKBOOK_SREF_INPUTS.design_point,
        power_loading_lb_per_hp: powerLoading,
      },
    },
    stepFraction,
  });

const item = (
  { metrics }: ReturnType<typeof analyzeAviationSensitivity>,
  metric: AviationSensitivityMetric,
  id: string
) => metrics[metric].items.find((candidate) => candidate.id === id)!;

describe("analyzeAviationSensitivity", () => {
  it("matches the takeoff weight solver at each end of the step", () => {
    const solve = (range: number) =>
      calculateMtowSizing({
        ...MTOW,
        range,
        ldMax:
          Math.sqrt(
            (Math.PI * MTOW.aspectRatio * MTOW.oswaldEfficiency) / MTOW.cd0
          ) / 2,
        xAxisLimits: [3000, 6000],
      }).raymerIntersect![0];
    const result = withSref();
    const range = item(result, "takeoffWeightLb", "range");

    expect(result.baseline.takeoffWeightLb).toBeCloseTo(solve(1200), 6);
    expect(range.low.metricValue).toBeCloseTo(solve(1080), 6);
    expect(range.high.metricValue).toBeCloseTo(solve(1320), 6);
    expect(range.marginalSlope).toBeCloseTo(
      (solve(1320) - solve(1080)) / 240,
      9
    );
  });

  it("moves weight, fuel and power the way physics says", () => {
    const result = withSref();
    const weight = (id: string) => item(result, "takeoffWeightLb", id);
    expect(weight("range").high.delta).toBeGreaterThan(0);
    expect(weight("range").low.delta).toBeLessThan(0);
    // Every pound carried needs structure and fuel of its own.
    expect(weight("payload").marginalSlope).toBeGreaterThan(1.5);
    expect(weight("aspectRatio").high.delta).toBeLessThan(0);
    expect(weight("cd0").high.delta).toBeGreaterThan(0);
    expect(weight("takeoffRun").maxAbsDelta).toBe(0);

    // The takeoff run sets the power here, until the climb asks for more.
    const run = item(result, "requiredPowerHp", "takeoffRun");
    expect(run.high.delta).toBeLessThan(0);
    expect(run.low.delta).toBeGreaterThan(0);
    const steep = withSref({ rate_of_climb_fpm: 2000 });
    expect(steep.diagnosis?.bindingLimit).toBe("Climb");
    const climb = item(steep, "requiredPowerHp", "climbRate");
    expect(climb.high.delta).toBeGreaterThan(0);
    expect(climb.low.delta).toBeLessThan(0);
  });

  it("flags only the limits a change newly breaks", () => {
    const near = item(withSref({}, 9.5, 0.2), "requiredPowerHp", "climbRate");
    expect(near.high.causesFailure).toBe(true);
    expect(near.statusNote).toMatch(/^\+20%: .*Climb.* not met$/);
    expect(near.low.causesFailure).toBe(false);

    const broken = withSref({}, 40);
    expect(broken.diagnosis?.status).toBe("infeasible");
    expect(
      item(broken, "requiredPowerHp", "climbRate").high.causesFailure
    ).toBe(false);
  });

  it("leaves out what was not entered instead of assuming it", () => {
    const { cd0: _cd0, ...noDrag } = MTOW;
    expect(() =>
      analyzeAviationSensitivity({ mtow: noDrag, stepFraction: 0.1 })
    ).toThrow(/lift-to-drag/);

    const { cruiseSpeedKnots: _speed, ...rest } = MTOW;
    const { baseline, diagnosis, metrics } = analyzeAviationSensitivity({
      mtow: { ...rest, pax: 0 },
      stepFraction: 0.1,
    });
    expect(baseline.requiredPowerHp).toBeNull();
    expect(diagnosis).toBeNull();
    expect(metrics.requiredPowerHp.items).toEqual([]);
    expect(metrics.takeoffWeightLb.items.map(({ id }) => id).sort()).toEqual([
      "aspectRatio",
      "cd0",
      "range",
    ]);
  });
});
