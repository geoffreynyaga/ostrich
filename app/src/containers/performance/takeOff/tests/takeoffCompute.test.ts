import { expectParity } from "../../../../testing/parity";
import { takeoff, takeoffWarnings } from "../takeoffCompute";
import { WORKBOOK_INPUTS } from "./fixture";

const keysOf = (inputs: typeof WORKBOOK_INPUTS) =>
  takeoffWarnings(inputs, takeoff(inputs)).map(({ key }) => key);

it("reproduces the takeoff sheet in workbook mode and names its defects", () => {
  const result = takeoff(WORKBOOK_INPUTS, {
    mode: "workbook",
    workbookLiftOffDistanceFt: 1011,
  });

  expectParity(result, {
    staticThrustLbf: 1864.877049186326,
    thrustAtCruiseLbf: 907.6675693974272,
    thrustAtMaxLbf: 747.4909395037637,
    liftOffSpeedKtas: 67.11577841941003,
    balancedFieldLengthFt: 2635.0200915174196,
  });

  expect(result.groundRun).toHaveLength(37);
  const last = result.groundRun[36];
  expectParity(last, {
    speedKtas: 73.37777802687214,
    distanceFt: 1251.3204064451193,
    thrustLbf: 1429.1228794864396,
  });
  expectParity(result, {
    groundRunIntegratedFt: 955.7019988997304,
    propEfficiencyAtLiftOff: 0.583014076612842,
    timeToLiftOffS: 17.847774797345913,
  });

  expectParity(result, {
    groundRunWithRotationFt: 568.2395734078741,
    groundRunRapidFt: 1147.7098796179619,
    climbAngleDeg: 9.077432984950509,
    transitionDistanceFt: 360.61489223121737,
    transitionHeightFt: 28.628299309039164,
    climbDistanceFt: 133.76533292439734,
    totalDistanceFt: 1169.5764730360515,
  });

  expect(keysOf(WORKBOOK_INPUTS)).toEqual(
    expect.arrayContaining([
      "closed-run-speed",
      "rotation-speed",
      "total-omits-transition",
    ])
  );
});

/** 14 CFR 25.121(b): 2.4%, 2.7% and 3.0% for two, three and four engines. */
it("applies the engine-out climb rule for the number of engines", () => {
  const withEngines = (engineCount: number) =>
    takeoff({ ...WORKBOOK_INPUTS, engineCount });

  expect(withEngines(2).requiredClimbGradientRad).toBe(0.024);
  expect(withEngines(3).requiredClimbGradientRad).toBe(0.027);
  expect(withEngines(4).requiredClimbGradientRad).toBe(0.03);
  // Losing one of three leaves 2/3 of the power; one of two leaves 1/2.
  expect(
    withEngines(3).thrustEngineOutLbf / withEngines(2).thrustEngineOutLbf
  ).toBeCloseTo(4 / 3, 8);
  expect(keysOf(WORKBOOK_INPUTS)).toContain("second-segment");

  expect(withEngines(1).balancedFieldLengthFt).toBeNaN();
  expect(keysOf({ ...WORKBOOK_INPUTS, engineCount: 1 })).toContain(
    "balanced-field-not-applicable"
  );
});
