import { describe, expect, it, vi } from "vitest";

import {
  AviationOptimizerError,
  type AviationOptimizerRequest,
} from "../../api/aviationOptimizer";
import { localCalculationClient } from "../../api/localCalculationClient";
import { raymerWingWeightLb } from "../../domain/wingWeight";
import { optimizeAviationDesign } from "../aviationOptimizer";
import { calculateMtowSizing } from "../mtowSizing";

/** What the Takeoff weight sheet confirms for the mission below. */
const SIZED = calculateMtowSizing({
  aircraft_type: "GA_Twin",
  altitude: 10000,
  pax: 4,
  crew: 2,
  range: 1200,
  propellerEfficiency: 0.8,
  ldMax: Math.sqrt((Math.PI * 0.76 * 7.8) / 0.0252) / 2,
  aspectRatio: 7.8,
  xAxisLimits: [3000, 6000],
});

const GA_TWIN_REQUEST: AviationOptimizerRequest = {
  mission: {
    aircraftType: "GA_Twin",
    pax: 4,
    crew: 2,
    payloadLb: 0,
    rangeKm: 1200,
    altitudeFt: 10000,
    serviceCeilingFt: 18000,
    cruiseSpeedKnots: 140,
    engineCount: 2,
  },
  requirements: {
    stallSpeedKcas: 61,
    vmaxKnots: 170,
    takeoffRunFt: 1500,
    takeoffSpeedKnots: 67.1,
    rateOfClimbFpm: 1600,
    ceilingRateOfClimbFpm: 100,
  },
  baseline: {
    mtowLb: SIZED.raymerIntersect![0],
    emptyWeightFraction: SIZED.emptyWeightFraction!.raymer,
    fuelFraction: SIZED.fuelFraction!.raymer,
    wingLoadingLbPerFt2: 22.0,
    aspectRatio: 7.8,
    taperRatio: 0.45,
    sweepQuarterChordDeg: 0,
    powerToWeightHpPerLb: 1 / 10.0,
    airfoil: "2412",
    clMax: 1.8,
    cd0: 0.0252,
    oswaldEfficiency: 0.76,
    propEfficiencyCruise: 0.8,
    propEfficiencyClimb: 0.7,
    propEfficiencyTakeoff: 0.58,
    takeoffGearDrag: 0.005,
    rollingFriction: 0.04,
    taxiFraction: 0.98,
    climbFraction: 0.97,
  },
  airfoilCandidates: ["2412", "4412", "23012", "2415", "0012"],
  evaluations: 80,
  seed: 42,
};

describe("aviation design optimizer", () => {
  it("is deterministic for a given seed and varies with another seed", () => {
    const first = optimizeAviationDesign(GA_TWIN_REQUEST);
    const replay = optimizeAviationDesign(GA_TWIN_REQUEST);
    const other = optimizeAviationDesign({ ...GA_TWIN_REQUEST, seed: 99 });

    expect(first.pareto).toEqual(replay.pareto);
    expect(first.candidates).toEqual(replay.candidates);
    expect(first.refused).toEqual(replay.refused);
    expect(first.pareto).not.toEqual(other.pareto);
  });

  it("enforces all flight constraints on feasible candidates and accounts for refusals", () => {
    const result = optimizeAviationDesign(GA_TWIN_REQUEST);

    expect(result.tried).toBe(80);
    expect(result.feasibleCount).toBeGreaterThan(5);
    expect(result.pareto.length).toBeGreaterThan(1);
    expect(result.airfoilEvaluations).toHaveLength(5);

    const refusedTotal = Object.values(result.refused).reduce(
      (sum, count) => sum + count,
      0
    );
    expect(result.feasibleCount + refusedTotal).toBe(result.tried);

    for (const candidate of result.candidates) {
      expect(candidate.margins.stallMarginLbPerFt2).toBeGreaterThanOrEqual(-1e-6);
      expect(candidate.margins.takeoffMarginWp).toBeGreaterThanOrEqual(-1e-6);
      expect(candidate.margins.climbMarginWp).toBeGreaterThanOrEqual(-1e-6);
      expect(candidate.margins.ceilingMarginWp).toBeGreaterThanOrEqual(-1e-6);
      expect(candidate.margins.vmaxMarginWp).toBeGreaterThanOrEqual(-1e-6);
      expect(candidate.metrics.mtowLb).toBeGreaterThan(0);
      expect(candidate.metrics.requiredPowerHp).toBeGreaterThan(0);
      expect(candidate.metrics.ldMax).toBeGreaterThan(5);
    }
  });

  it("returns every unbeaten design and no dominated design", () => {
    const result = optimizeAviationDesign(GA_TWIN_REQUEST);

    const strictlyBeats = (
      a: (typeof result.candidates)[number]["metrics"],
      b: (typeof result.candidates)[number]["metrics"]
    ) => {
      const diffs = [
        b.mtowLb - a.mtowLb,
        b.requiredPowerHp - a.requiredPowerHp,
        b.fuelWeightLb - a.fuelWeightLb,
        a.ldMax - b.ldMax,
        b.wingspanFt - a.wingspanFt,
      ];
      return diffs.every((d) => d >= -1e-9) && diffs.some((d) => d > 1e-6);
    };

    const expected = result.candidates.filter(
      (candidate) => !result.candidates.some((other) =>
        strictlyBeats(other.metrics, candidate.metrics)
      )
    );
    expect(expected.length).toBeGreaterThan(0);
    const ids = (items: typeof result.candidates) => items.map(({ id }) => id).sort();
    expect(ids(result.pareto)).toEqual(ids(expected));
    expect(ids(result.candidates.filter((c) => c.isPareto))).toEqual(ids(expected));
  });

  it("counts a heavier wing against a longer or thinner one", () => {
    const wing = {
      aircraftType: "GA_Twin",
      mtowLb: 5850,
      wingAreaFt2: 266,
      fuelWeightLb: 842,
      aspectRatio: 7.8,
      taperRatio: 0.45,
      thicknessToChord: 0.15,
      sweepQuarterDeg: 0,
      ultimateLoadFactor: 5.7,
      dynamicPressure: 49,
    };
    const now = raymerWingWeightLb(wing);
    expect(raymerWingWeightLb({ ...wing, aspectRatio: 10.9 }) / now).toBeCloseTo(
      (10.9 / 7.8) ** 0.6,
      9
    );
    expect(raymerWingWeightLb({ ...wing, thicknessToChord: 0.12 })).toBeGreaterThan(
      now
    );
  });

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

  it("gives the current design back its own weight, drag and efficiency", () => {
    const { baseline } = optimizeAviationDesign(GA_TWIN_REQUEST);
    expect(baseline.metrics.mtowLb).toBeCloseTo(GA_TWIN_REQUEST.baseline.mtowLb, 1);
    expect(baseline.metrics.emptyWeightFraction).toBeCloseTo(
      GA_TWIN_REQUEST.baseline.emptyWeightFraction,
      5
    );
    expect(baseline.metrics.cd0).toBeCloseTo(GA_TWIN_REQUEST.baseline.cd0, 6);
    expect(baseline.metrics.oswaldEfficiency).toBeCloseTo(
      GA_TWIN_REQUEST.baseline.oswaldEfficiency,
      12
    );
    expect(baseline.metrics.clMax).toBe(GA_TWIN_REQUEST.baseline.clMax);
  });

  it("gives a found design the same figures once it is the current one", () => {
    const [{ design, metrics }] = optimizeAviationDesign(GA_TWIN_REQUEST).pareto;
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

  it("keeps the wing's own section when asked", () => {
    const { candidates, airfoilEvaluations } = optimizeAviationDesign({
      ...GA_TWIN_REQUEST,
      varyAirfoil: false,
      evaluations: 40,
    });
    expect(candidates.length).toBeGreaterThan(0);
    expect(new Set(candidates.map(({ design }) => design.airfoil))).toEqual(
      new Set(["2412"])
    );
    expect(airfoilEvaluations).toHaveLength(1);
  });

  it("searches around the design it is given", () => {
    const { baseline } = GA_TWIN_REQUEST;
    const { candidates } = optimizeAviationDesign({
      ...GA_TWIN_REQUEST,
      baseline: { ...baseline, aspectRatio: 10 },
    });
    expect(candidates.length).toBeGreaterThan(0);
    candidates.forEach(({ design }) => {
      expect(design.aspectRatio).toBeGreaterThanOrEqual(6);
      expect(design.aspectRatio).toBeLessThanOrEqual(14);
    });
  });

  it("rejects invalid requests via Zod validation", () => {
    expect(() =>
      optimizeAviationDesign({
        ...GA_TWIN_REQUEST,
        evaluations: 5,
      })
    ).toThrow(AviationOptimizerError);

    expect(() =>
      optimizeAviationDesign({
        ...GA_TWIN_REQUEST,
        baseline: { ...GA_TWIN_REQUEST.baseline, airfoil: "invalid-foil" },
      })
    ).toThrow(AviationOptimizerError);
  });

  it("runs locally through localCalculationClient without calling fetch", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    try {
      const result = await localCalculationClient.optimizeAviationDesign({
        ...GA_TWIN_REQUEST,
        evaluations: 40,
      });
      expect(spy).not.toHaveBeenCalled();
      expect(result.pareto.length).toBeGreaterThan(0);
    } finally {
      spy.mockRestore();
    }
  });
});
