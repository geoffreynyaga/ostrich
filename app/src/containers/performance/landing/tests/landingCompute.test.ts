import { expectParity } from "../../../../testing/parity";
import { landing, landingWarnings } from "../landingCompute";
import { WORKBOOK_INPUTS } from "./fixture";

/** The sheet rounds the flare radius grouping to 0.1512. */
const FLARE_TOLERANCE = 1e-4;

it("reproduces the landing sheet in workbook mode and names its defects", () => {
  const result = landing(WORKBOOK_INPUTS, { mode: "workbook" });
  expectParity(
    Object.fromEntries(result.speeds.map(({ key, kcas }) => [key, kcas])),
    { reference: 70.148, touchdown: 59.356 }
  );
  expectParity(
    result,
    {
      flareHeightFt: 1.7191294658580942,
      approachDistanceFt: 921.253890064471,
      flareDistanceFt: 65.65090563323727,
      totalDistanceFt: 1928.0438798727341,
    },
    FLARE_TOLERANCE
  );
  expectParity(result, {
    liftLbf: 1402.5774771749,
    dragLbf: 61.543548801004825,
    staticThrustLbf: 1864.877049186326,
    groundRollFt: 941.139084175026,
  });

  expect(
    landingWarnings(WORKBOOK_INPUTS, result, { mode: "workbook" }).map(
      ({ key }) => key
    )
  ).toEqual(
    expect.arrayContaining(["lands-at-mtow", "idle-thrust-methods-disagree"])
  );

  const idleUnknown = landing(
    { ...WORKBOOK_INPUTS, idlePowerBhp: null, idlePropEfficiency: null },
    { mode: "workbook" }
  );
  expect(idleUnknown.brakingUsed.distanceFt).toBeCloseTo(700.6617309, 6);
});
