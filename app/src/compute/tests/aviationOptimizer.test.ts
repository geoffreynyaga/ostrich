import { describe, expect, it } from "vitest";

import { optimizeAviationDesign } from "../aviationOptimizer";
import { GA_TWIN_REQUEST } from "./optimizerRequest";

describe("aviation design optimizer", () => {
  it("does not settle on the longest wing it may try", () => {
    [42, 1, 2].forEach((seed) => {
      const { bounds, pareto } = optimizeAviationDesign({
        ...GA_TWIN_REQUEST,
        evaluations: 300,
        seed,
      });
      const [low, high] = bounds.aspectRatio;
      const lowestPower = pareto.reduce((best, next) =>
        next.metrics.requiredPowerHp < best.metrics.requiredPowerHp ? next : best
      );
      [pareto[0], lowestPower].forEach(({ design }) =>
        expect(design.aspectRatio).toBeLessThan(high - 0.2 * (high - low))
      );
    });
  });

  it("gives a found design the same figures once it becomes the current one", () => {
    const { baseline, pareto } = optimizeAviationDesign(GA_TWIN_REQUEST);
    const { mtowLb, emptyWeightFraction, cd0 } = GA_TWIN_REQUEST.baseline;
    expect(baseline.metrics.mtowLb).toBeCloseTo(mtowLb, 1);
    expect(baseline.metrics.emptyWeightFraction).toBeCloseTo(
      emptyWeightFraction,
      5
    );
    expect(baseline.metrics.cd0).toBeCloseTo(cd0, 6);

    const [{ design, metrics }] = pareto;
    const again = optimizeAviationDesign({
      ...GA_TWIN_REQUEST,
      baseline: {
        ...GA_TWIN_REQUEST.baseline,
        mtowLb: metrics.mtowLb,
        emptyWeightFraction: metrics.emptyWeightFraction,
        fuelFraction: metrics.fuelFraction,
        wingLoadingLbPerFt2: design.wingLoadingLbPerFt2,
        aspectRatio: design.aspectRatio,
        taperRatio: design.taperRatio,
        powerToWeightHpPerLb: design.powerToWeightHpPerLb,
        airfoil: design.airfoil,
        clMax: metrics.clMax,
        cd0: metrics.cd0,
        oswaldEfficiency: metrics.oswaldEfficiency,
      },
    }).baseline;
    expect(again.feasible).toBe(true);
    expect(Math.abs(again.metrics.mtowLb - metrics.mtowLb)).toBeLessThan(1);
    expect(again.metrics.requiredPowerHp).toBeCloseTo(metrics.requiredPowerHp, 0);
    expect(again.metrics.ldMax).toBeCloseTo(metrics.ldMax, 3);
  });
});
