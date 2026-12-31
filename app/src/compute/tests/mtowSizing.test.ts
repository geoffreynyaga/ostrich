import { describe, expect, it } from "vitest";

import { MtowSizingError } from "../../api/mtowSizing";
import { calculateMtowSizing } from "../mtowSizing";

const GA_SINGLE = {
  aircraft_type: "GA_Single",
  altitude: 10000,
  pax: 3,
  crew: 1,
  range: 1200,
  propellerEfficiency: 0.78,
  aspectRatio: 7.8,
  xAxisLimits: [3000, 6000] as [number, number],
};

describe("calculateMtowSizing", () => {
  it("covers the solved weight when the requested plot range misses it", () => {
    const result = calculateMtowSizing(GA_SINGLE);
    const weights = result.wtoGuess!;

    expect(result.finalMTOW).toBeGreaterThan(2800);
    expect(result.finalMTOW).toBeLessThan(2900);
    expect(result.warnings).toMatchObject([
      {
        code: "MTOW_OUTSIDE_REQUESTED_RANGE",
        requestedAxisLimits: [3000, 6000],
        suggestedAxisLimits: [2000, 4000],
      },
    ]);
    expect([weights[0], weights.at(-1)]).toEqual([2000, 4000]);
    expect(weights).toEqual([...new Set(weights)].sort((a, b) => a - b));
  });

  it("refuses unphysical entries by field and a range no weight can fly", () => {
    const refusal = (change: Partial<typeof GA_SINGLE>) => {
      try {
        calculateMtowSizing({ ...GA_SINGLE, ...change });
      } catch (error) {
        return error;
      }
    };
    const invalid = refusal({
      altitude: -1,
      propellerEfficiency: 1.2,
      range: 0,
      crew: 0,
    });
    expect(invalid).toBeInstanceOf(MtowSizingError);
    expect(Object.keys((invalid as MtowSizingError).fieldErrors!).sort()).toEqual(
      ["altitude", "crew", "propellerEfficiency", "range"]
    );
    expect(refusal({ aircraft_type: "Unknown" })).toBeInstanceOf(MtowSizingError);
    expect(refusal({ range: 1_000_000 })).toBeInstanceOf(MtowSizingError);
  });

  it("sizes a military cargo/bomber with payload using jet Breguet and Raymer 6% reserve", () => {
    const result = calculateMtowSizing({
      yAxisLimits: [50000, 200000],
      xAxisLimits: [50000, 200000],
      aircraft_type: "Military_cargo_or_bomber",
      altitude: 35000,
      pax: 0,
      crew: 4,
      payloadLb: 40000,
      propellerEfficiency: 0.8,
      cruiseSpeedKnots: 450,
      sfc: 0.5,
      ldMax: 15,
      range: 5000,
      aspectRatio: 8.5,
    });

    const expectedCruise = Math.exp(
      (-(5000 / 1.852) * 0.5) / (450 * 0.866 * 15)
    );
    expect(result.cruiseFraction).toBeCloseTo(expectedCruise, 10);
    const raymerMtow = result.raymerIntersect![0];
    expect(raymerMtow).toBeGreaterThan(110000);
    expect(raymerMtow).toBeLessThan(155000);
    expect(result.fuelFraction!.raymer).toBeCloseTo(
      1.06 * (1 - expectedCruise * 0.97 * 0.985 * 0.995),
      10
    );
  });
});
