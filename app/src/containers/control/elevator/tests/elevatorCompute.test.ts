import { expectParity } from "../../../../testing/parity";
import { elevator, elevatorWarnings } from "../elevatorCompute";
import { WORKBOOK_INPUTS } from "./fixture";

/** The control workbook rounds every unit conversion it types. */
const CONVERSION_TOLERANCE = 3e-3;
/** Moments about the wheels are differences of large, nearly equal numbers. */
const MOMENT_TOLERANCE = 1e-2;

test("reproduces the workbook rotation, trim and tail stall and reports its defects", () => {
  const result = elevator(WORKBOOK_INPUTS);
  expectParity(
    result.moments,
    {
      aerodynamicNm: -1811.4138114843324,
      weightNm: -16111.615541523426,
      dragNm: 3452.534317745761,
      thrustNm: -4940,
      liftNm: 10238.739199280366,
    },
    CONVERSION_TOLERANCE
  );
  expectParity(
    result,
    {
      tailLoadN: -1621.5490820727327,
      requiredEffectiveness: 0.4973242695173146,
      momentSlopePerRad: -1.5998434265261503,
      momentPerElevatorRad: -1.9539568616217966,
      liftPerElevatorRad: 0.7407150872908425,
      cruiseTrimDeg: -1.6715597843447585,
      tailAngleAtRotationDeg: 0.056367577718858364,
      tailStallMarginDeg: 8.7,
      elevatorAreaM2: 2.22005,
    },
    MOMENT_TOLERANCE
  );
  expect(result.tailFlies).toBe(true);
  expectParity(
    result.trimSeaLevel[0],
    { aftDeg: -17.48100175580902, forwardDeg: -19.569066200539144 },
    MOMENT_TOLERANCE
  );
  expectParity(
    result.trimCruise[0],
    { aftDeg: -24.400307338363746, forwardDeg: -27.53492748708076 },
    MOMENT_TOLERANCE
  );

  const keys = elevatorWarnings(WORKBOOK_INPUTS, result).map(({ key }) => key);
  expect(keys).toEqual(
    expect.arrayContaining([
      "rotation-friction-coefficient",
      "pitch-inertia-units",
    ])
  );
  expect(keys).not.toContain("tail-stalls-at-rotation");
});
