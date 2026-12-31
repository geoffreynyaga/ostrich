import type { SrefCurvePoint } from "../../api/srefDesign";
import {
  DEFAULT_SENSE_STATE,
  evaluatePoint,
  feasibleRegion,
  optimumPoint,
} from "../srefFeasibility";

/**
 * The workbook's own curves either side of the stall limit, from
 * `src/compute/srefSizing.ts` at the default inputs.
 */
const curves: SrefCurvePoint[] = [
  { wing_loading: 20, wp_vmax: 10.670738984542657, wp_takeoff: 10.591090504674812, wp_climb: 10.453481679267414, wp_ceiling: 14.50232001975658 },
  { wing_loading: 22, wp_vmax: 11.401, wp_takeoff: 9.874, wp_climb: 10.315, wp_ceiling: 13.899 },
  { wing_loading: 24, wp_vmax: 12.058, wp_takeoff: 9.248, wp_climb: 10.185, wp_ceiling: 13.367 },
];

const STALL_LIMIT = 22.691275793164802;

test("the takeoff run holds the default design out, and the optimum sits on it at the stall limit", () => {
  const at = (powerLoading: number) =>
    evaluatePoint(
      curves,
      STALL_LIMIT,
      DEFAULT_SENSE_STATE,
      STALL_LIMIT,
      powerLoading
    );
  const typed = at(11.5);
  expect(typed.feasible).toBe(false);
  expect(typed.bindingKey).toBe("takeoff");
  expect(typed.violations.map((v) => v.key)).toEqual(["takeoff", "climb"]);
  expect(at(9.6)).toMatchObject({ feasible: true, violations: [] });

  const best = optimumPoint(curves, STALL_LIMIT, DEFAULT_SENSE_STATE)!;
  expect(best.wingLoading).toBeCloseTo(STALL_LIMIT, 9);
  // 9.874 at 22 lb/ft² falling to 9.248 at 24 lb/ft².
  expect(best.powerLoading).toBeCloseTo(9.658, 2);
  expect(best.bindingKey).toBe("takeoff");
});

test("the drawn region runs from the first curve point to the stall limit, or past it for a minimum stall speed", () => {
  const { outline } = feasibleRegion(curves, STALL_LIMIT, DEFAULT_SENSE_STATE);
  const xs = outline.map(({ x }) => x);
  expect(Math.min(...xs)).toBeCloseTo(20, 9);
  expect(Math.max(...xs)).toBeCloseTo(STALL_LIMIT, 9);
  const edge = outline.filter(({ x }) => x > STALL_LIMIT - 1e-9);
  expect(Math.max(...edge.map(({ y }) => y))).toBeCloseTo(9.658, 2);
  expect(Math.min(...edge.map(({ y }) => y))).toBe(0);

  const { bands } = feasibleRegion(curves, STALL_LIMIT, {
    ...DEFAULT_SENSE_STATE,
    stall: "atLeast",
  });
  expect(bands[0].wingLoading).toBeCloseTo(STALL_LIMIT, 9);
  expect(bands.at(-1)!.wingLoading).toBeCloseTo(24, 9);
});
