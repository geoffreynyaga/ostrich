import { computeLocal } from "./srefCompute";

/**
 * The workbook figures for the quantities this sheet keeps to itself. The
 * shared ones are asserted in `domain/atoms.test.ts`, and both files use the
 * same numbers as `src/compute/tests/srefSizing.test.ts` — two
 * implementations of the same formulas drift, and this fixture is what stops
 * them.
 */
const WORKBOOK_INPUTS = {
  altitudeFt: 10000,
  serviceCeilingFt: 18000,
  designWeightLb: 5850,
  taxiFraction: 0.98,
  climbFraction: 0.97,
  cruiseFraction: 0.9247094817834837,
  cruiseSpeedKnots: 140,
  wingAreaM2: 23.951178858082848,
};

test("the atmosphere and corrected cruise mission agree", () => {
  const local = computeLocal(WORKBOOK_INPUTS);

  expect(local.rhoAltitude).toBeCloseTo(0.001756074594414648, 12);
  expect(local.sigma).toBeCloseTo(0.7384670287698267, 12);
  expect(local.rhoCeiling).toBeCloseTo(0.0013552150962194316, 12);
  expect(local.sigmaCeiling).toBeCloseTo(0.5698970127079191, 12);
  expect(local.weightStartCruise).toBeCloseTo(5561.01, 9);
  expect(local.weightEndCruise).toBeCloseTo(5142.31867529277, 9);
  expect(local.weightAverageCruise).toBeCloseTo(5351.664337646385, 9);
  expect(local.cruiseCl).toBeCloseTo(0.4233293675295598, 12);
});
