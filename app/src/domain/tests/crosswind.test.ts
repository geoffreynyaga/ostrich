import { KNOT_TO_MPS } from "../constants";
import { crosswindBalance, type CrosswindCase } from "../crosswind";

const DEGREES = 180 / Math.PI;

/** Sadraey, Aircraft Design (Wiley, 2012), Example 12.2, pp. 698 and 699. */
function example(
  windKnots: number,
  yawAngle: CrosswindCase["yawAngle"] = "full"
) {
  const wind = windKnots * KNOT_TO_MPS;
  const approach = 82 * KNOT_TO_MPS;
  const { rudderRad, crabRad } = crosswindBalance({
    crosswindForceN: (1.225 / 2) * wind ** 2 * 34 * 0.6,
    dynamicSideN: (1.225 / 2) * (wind ** 2 + approach ** 2) * 32,
    wingspanM: 8,
    sideslipRad: Math.atan(wind / approach),
    crosswindArmM: 1.8,
    yawStiffnessPerRad: 0.1,
    yawMomentPerRudderRad: -0.08,
    sideForcePerSideslipRad: -0.6,
    sideForcePerRudderRad: 0.15,
    yawMomentAtZero: 0,
    yawAngle,
  });
  return [rudderRad * DEGREES, crabRad * DEGREES];
}

test("a 30 knot crosswind needs the rudder printed in Example 12.2", () => {
  const [rudder, crab] = example(30);
  expect(rudder).toBeCloseTo(36.6, 1);
  expect(crab).toBeCloseTo(18.12, 1);
});

test("a 25 knot crosswind needs the rudder printed in Example 12.2", () => {
  const [rudder, crab] = example(25);
  expect(rudder).toBeCloseTo(29.64, 1);
  expect(crab).toBeCloseTo(14.7, 1);
});

test("the yaw equation as printed does not give the printed answer", () => {
  expect(example(30, "relative")[0]).toBeLessThan(5);
});
