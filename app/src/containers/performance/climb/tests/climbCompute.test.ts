import { expectParity } from "../../../../testing/parity";
import {
  altitudeStudyAt,
  bestRateAt,
  climb,
  climbWarnings,
  rateSweepAt,
} from "../climbCompute";
import { WORKBOOK_INPUTS } from "./fixture";

test("parity mode keeps the workbook climb and names its defects", () => {
  const options = { mode: "workbook" } as const;
  const result = climb(WORKBOOK_INPUTS, options);
  expectParity(result, {
    liftToDragMax: 13.547933564579795,
    rateOfClimbFpm: 930.4886052999547,
    bestRateSpeedKtas: 75.22503345993844,
    bestRateFpm: 1403.9783320899182,
  });
  expectParity(rateSweepAt(WORKBOOK_INPUTS, 50, options), {
    rateSeaLevelFpm: 1791.763865703572,
    rateCruiseFpm: 1728.466431745319,
  });
  expect(bestRateAt(WORKBOOK_INPUTS, 0.7, 40)).toBeCloseTo(1848.77962876, 6);
  expect(
    altitudeStudyAt(WORKBOOK_INPUTS, 40, options).ratesFpm[0]
  ).toBeCloseTo(440.68, 1);
  expect(climbWarnings(WORKBOOK_INPUTS, result).map(({ key }) => key)).toEqual(
    expect.arrayContaining(["climb-angle-seed", "altitude-study-conversion"])
  );
});

test("the default climb corrects the angle and the knot, and refuses impossible inputs", () => {
  const result = climb(WORKBOOK_INPUTS);
  expect(result.climbAngleDeg).toBeCloseTo(3.02, 1);
  expect(result.rateOfClimbFpm).toBeCloseTo(746, 0);
  expect(
    altitudeStudyAt(WORKBOOK_INPUTS, 40).speedFps /
      altitudeStudyAt(WORKBOOK_INPUTS, 40, { mode: "workbook" }).speedFps
  ).toBeCloseTo(1.688 / 1.633, 3);
  expect(() =>
    climb({ ...WORKBOOK_INPUTS, propEfficiencyClimb: 1.1 })
  ).toThrow();
  expect(() => climb({ ...WORKBOOK_INPUTS, stallSpeedKcas: 150 })).toThrow();
});
