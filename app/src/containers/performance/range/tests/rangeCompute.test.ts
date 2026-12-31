import { expectParity } from "../../../../testing/parity";
import { range, rangeWarnings } from "../rangeCompute";
import { WORKBOOK_INPUTS } from "./fixture";

/** Covers the rounded density lapse and unit conversions the sheet types. */
const TYPED_CONSTANT_TOLERANCE = 1e-4;

it("reproduces the range and endurance sheet in workbook mode and names its defects", () => {
  const result = range(WORKBOOK_INPUTS, { mode: "workbook" });

  expectParity(result, {
    initialWeightLb: 5561.01,
    finalWeightLb: 4760.409492467239,
    liftToDragMax: 13.547933564579795,
  });
  expectParity(
    result,
    {
      liftToDrag: 11.929314323351093,
      bestLiftToDragSpeedKtas: 115.2057541342486,
      enduranceHours: 6.460811419469164,
      weightChangeLb: -800.600507532761,
    },
    TYPED_CONSTANT_TOLERANCE
  );
  expectParity(
    Object.fromEntries(
      Object.entries(result.ranges).map(([method, { nm }]) => [method, nm])
    ),
    {
      speedAndAltitude: 904.6155704321316,
      altitudeAndAttitude: 905.2733516264726,
      speedAndAttitude: 906.4120038489518,
      bestLiftToDrag: 1029.3977740401795,
    },
    TYPED_CONSTANT_TOLERANCE
  );
  // The sheet divides by 3280.4 here and by 3280.84 everywhere else.
  expectParity(result.sanity.distance, { km: 1093.9458586299513 });

  // The sheet types this block by hand. At 189.8 lb/h and 5.87 lb/gal:
  expect(result.fuelFlowGalPerHr).toBeCloseTo(32.334, 3);
  expect(result.specificRangeNmPerLb).toBeCloseTo(0.73762, 5);
  expect(result.efficiencyPaxMilePerLb).toBeCloseTo(3.3953, 4);

  expect(
    rangeWarnings(WORKBOOK_INPUTS, result, { mode: "workbook" }).map(
      ({ key }) => key
    )
  ).toEqual(
    expect.arrayContaining([
      "mission-fraction-double-counted",
      "sanity-km-conversion",
      "specific-range-typed",
    ])
  );
});
