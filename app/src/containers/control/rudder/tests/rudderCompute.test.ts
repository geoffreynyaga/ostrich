import { expectParity } from "../../../../testing/parity";
import { rudder, rudderWarnings } from "../rudderCompute";
import { WORKBOOK_INPUTS, WORKBOOK_SOLVED_CRAB_RAD } from "./fixture";

/** The control workbook rounds every unit conversion it types. */
const CONVERSION_TOLERANCE = 3e-3;

test("reproduces the workbook crosswind and engine failure and reports its control speed defect", () => {
  const result = rudder(WORKBOOK_INPUTS);
  expectParity(
    result,
    {
      finVolumeCoefficient: 0.051870507334625074,
      crosswindForceN: 721.8433578357123,
      crosswindSideslipRad: 0.2896784105797572,
      sideForcePerRudderRad: 0.20387802006379954,
      yawMomentPerRudderRad: -0.06413050839370318,
      yawStiffnessPerRad: 0.09430957116721055,
      sideForcePerSideslipRad: -0.5396771119335871,
      engineOutRudderDeg: 27.73747406546759,
      achievableControlSpeedKnots: 43.23596737191883,
      rudderAreaM2: 1.18488,
    },
    CONVERSION_TOLERANCE
  );
  expect(result.engineOutHolds).toBe(true);
  // The workbook crab angle was searched for by hand, so it is only near.
  expect(
    Math.abs(result.solvedCrabRad - WORKBOOK_SOLVED_CRAB_RAD)
  ).toBeLessThan(0.002);
  expect(
    Math.abs(result.crosswindRudderDeg - -1.2023189719006127)
  ).toBeLessThan(0.15);

  const defect = rudderWarnings(WORKBOOK_INPUTS, result).find(
    ({ key }) => key === "vmc-engine-offset"
  );
  expect(defect?.severity).toBe("defect");
  expect(defect?.message).toContain("43.2 kt and should be 46.9 kt");
});

test("a crosswind no crab angle can balance gives no rudder angle and says so", () => {
  const at = (crosswindKnots: number) => {
    const inputs = { ...WORKBOOK_INPUTS, crosswindKnots };
    const result = rudder(inputs);
    return {
      rudderDeg: result.crosswindRudderDeg,
      keys: rudderWarnings(inputs, result).map(({ key }) => key),
    };
  };
  expect(at(60).rudderDeg).toBeNaN();
  expect(at(60).keys).toContain("crosswind-no-solution");
  expect(at(30).rudderDeg).toBeLessThan(at(20).rudderDeg);
  expect(at(30).keys).not.toContain("crosswind-no-solution");
});
