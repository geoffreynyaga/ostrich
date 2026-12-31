import * as fc from "fast-check";

import type { SrefCurvePoint } from "../../api/srefDesign";
import {
  evaluatePoint,
  feasibleRegion,
  optimumPoint,
  type Senses,
} from "../srefFeasibility";

const KEYS = ["vmax", "takeoff", "climb", "ceiling"] as const;

const sense = fc.constantFrom("atMost" as const, "atLeast" as const);
const limit = fc.integer({ min: 40, max: 200 }).map((tenths) => tenths / 10);
const point = fc.record({
  wp_vmax: limit,
  wp_takeoff: limit,
  wp_climb: limit,
  wp_ceiling: limit,
});

const charts = fc.record({
  curves: fc
    .array(point, { minLength: 2, maxLength: 6 })
    .map((points) =>
      points.map(
        (limits, i): SrefCurvePoint => ({ wing_loading: 10 + 4 * i, ...limits })
      )
    ),
  senses: fc.record({
    stall: sense,
    constraints: fc.record({
      vmax: sense,
      takeoff: sense,
      climb: sense,
      ceiling: sense,
    }),
  }),
  stallLimit: fc.integer({ min: 10, max: 30 }),
  index: fc.nat(5),
  powerLoading: fc.integer({ min: 1, max: 250 }).map((tenths) => tenths / 10 + 0.05),
});

/** Which requirements fail at a tabulated point, read straight off the chart. */
function failures(
  row: SrefCurvePoint,
  { stall, constraints }: Senses,
  stallLimit: number,
  powerLoading: number
) {
  // A longer takeoff run needs less power. Every other requirement needs more.
  const keys: string[] = KEYS.filter((key) => {
    const capped = (key === "takeoff") === (constraints[key] === "atMost");
    const allowed = row[`wp_${key}`];
    return capped ? powerLoading > allowed : powerLoading < allowed;
  });
  const slow = row.wing_loading < stallLimit;
  const fast = row.wing_loading > stallLimit;
  if (stall === "atMost" ? fast : slow) keys.push("stall");
  return keys.sort();
}

test("a point fails exactly the requirements on its wrong side, and the drawn region holds only points that pass", () => {
  fc.assert(
    fc.property(
      charts,
      ({ curves, senses, stallLimit, index, powerLoading }) => {
        const row = curves[index % curves.length];
        const verdict = evaluatePoint(
          curves,
          stallLimit,
          senses,
          row.wing_loading,
          powerLoading
        );
        const expected = failures(row, senses, stallLimit, powerLoading);
        expect(verdict.violations.map(({ key }) => key).sort()).toEqual(expected);
        expect(verdict.feasible).toBe(expected.length === 0);

        const region = feasibleRegion(curves, stallLimit, senses);
        expect(region.empty).toBe(region.bands.length === 0);
        for (const { wingLoading, lower, upper } of region.bands) {
          const check = (wp: number) =>
            evaluatePoint(curves, stallLimit, senses, wingLoading, wp).feasible;
          expect(check((lower + upper) / 2)).toBe(true);
          expect(check(upper + 1e-6)).toBe(false);
        }

        const best = optimumPoint(curves, stallLimit, senses);
        if (best && region.bands.length)
          expect(best.wingLoading).toBeGreaterThanOrEqual(
            region.bands.at(-1)!.wingLoading - 1e-9
          );
      }
    ),
    { numRuns: 200 }
  );
});
