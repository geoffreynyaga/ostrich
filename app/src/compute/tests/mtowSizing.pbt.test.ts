import * as fc from "fast-check";

import { calculateMtowSizing } from "../mtowSizing";

const METHODS = ["raymer", "gudmundsson", "roskam", "sadraey"] as const;

test("weight closes on its own structure, fuel and load in every class, whatever range is plotted", () => {
  fc.assert(
    fc.property(
      fc.record({
        type: fc.constantFrom(
          "GA_Single",
          "GA_Twin",
          "Homebuilt_Composite",
          "Agricultural",
          "SailPlane_Unpowered",
          "UAV_Small"
        ),
        pax: fc.integer({ min: 0, max: 4 }),
        payloadLb: fc.integer({ min: 0, max: 800 }),
        rangeKm: fc.integer({ min: 100, max: 900 }),
      }),
      ({ type, pax, payloadLb, rangeKm }) => {
        const size = (cargoLb: number, low = 3000) =>
          calculateMtowSizing({
            aircraft_type: type,
            altitude: 8000,
            pax,
            crew: 1,
            payloadLb: cargoLb,
            range: rangeKm,
            propellerEfficiency: 0.8,
            aspectRatio: 9,
            xAxisLimits: [low, 2 * low],
          });
        const sized = size(payloadLb);
        const heavier = size(payloadLb + 100);
        const replotted = size(payloadLb, 9000);
        for (const method of METHODS) {
          const weight = sized[`${method}Intersect`]![0];
          const share =
            1 - sized.emptyWeightFraction![method] - sized.fuelFraction![method];
          // Each passenger is 180 lb with 50 lb of baggage; each pilot is 200 lb.
          expect(weight * share, method).toBeCloseTo(
            230 * pax + 200 + payloadLb,
            5
          );
          expect(heavier[`${method}Intersect`]![0]).toBeGreaterThan(weight + 100);
          expect(replotted[`${method}Intersect`]![0]).toBeCloseTo(weight, 6);
          if (type === "SailPlane_Unpowered")
            expect(sized.fuelFraction![method]).toBe(0);
          else expect(sized.fuelFraction![method]).toBeGreaterThan(0);
        }
      }
    ),
    { numRuns: 200 }
  );
});
