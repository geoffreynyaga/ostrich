import { expectParity } from "../../../../testing/parity";
import { cruise, cruiseWarnings } from "../cruiseCompute";
import { WORKBOOK_INPUTS } from "./fixture";

/** The sheet types the density lapse a digit short of the app's atmosphere. */
const DENSITY_TOLERANCE = 1e-4;

it("reproduces the cruise sheet in workbook mode and names its defects", () => {
  const result = cruise(WORKBOOK_INPUTS, { mode: "workbook" });

  expectParity(
    result,
    {
      dynamicPressure: 49.03654630475448,
      thrustSettingLbf: 662.5973256601219,
    },
    DENSITY_TOLERANCE
  );
  expectParity(result, {
    stallSpeedKcas: 61.00002833544805,
    stallSpeedBankedKcas: 69.69522965240239,
    wingMomentFtLbf: -2206.9631999999997,
    thrustAtStallLbf: 1520.7144672506768,
  });
  expectParity(
    result,
    {
      maxEnduranceSpeedKtas: 87.53744318360559,
    },
    DENSITY_TOLERANCE
  );

  const [first] = result.polar;
  expect(first.speedKtas).toBe(70);
  expect(result.polar.at(-1)!.speedKtas).toBe(230);
  expectParity(
    first,
    {
      dragLbf: 664.504666963408,
      thrustAvailableLbf: 1542.0950468429182,
      maxSpeedKtas: 304.80079120099043,
    },
    DENSITY_TOLERANCE
  );

  expect(cruiseWarnings(WORKBOOK_INPUTS, result).map(({ key }) => key)).toEqual(
    expect.arrayContaining([
      "level-flight-model",
      "cg-stall-parenthesis",
      "cg-stall-arm",
    ])
  );
});
