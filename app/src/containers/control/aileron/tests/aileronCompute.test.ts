import { expectParity } from "../../../../testing/parity";
import { aileron, aileronWarnings } from "../aileronCompute";
import { WORKBOOK_INPUTS } from "./fixture";

/** The control workbook rounds every unit conversion it types. */
const CONVERSION_TOLERANCE = 2e-3;

test("reproduces the workbook roll and reports its inertia defect", () => {
  const result = aileron(WORKBOOK_INPUTS);

  // The workbook root chord is about 5% short, and roll moment scales with it.
  const chordRatio = result.rootChordM / 2.3063963322406993;
  const steadyRate = 7.313058492208017 * Math.sqrt(chordRatio);
  const accelerationBank =
    9.403168976962004 * (Math.log(steadyRate) / Math.log(7.313058492208017));
  const rollAcceleration = steadyRate ** 2 / (2 * accelerationBank);

  expect(chordRatio).toBeCloseTo(1.048, 3);
  expectParity(result, {
    aileronAreaM2: 1.4370707314849709,
    aileronAreaFraction: 0.06,
  });
  expectParity(
    result,
    {
      approachSpeedMps: 40.7602,
      rollInertiaKgM2: 1460.4001339948557,
      rollMomentNm: 16526.27337862074 * chordRatio,
      steadyRollRateRadS: steadyRate,
      rollAccelerationRadS2: rollAcceleration,
      timeToBankS:
        0.6068081222115896 * Math.sqrt(2.843766002795714 / rollAcceleration),
    },
    CONVERSION_TOLERANCE
  );
  expect(result.meetsRequirement).toBe(true);

  const defect = aileronWarnings(WORKBOOK_INPUTS, result).find(
    ({ key }) => key === "roll-inertia-units"
  );
  expect(defect?.severity).toBe("defect");
  expect(defect?.message).toContain("does not meet the requirement");
});
