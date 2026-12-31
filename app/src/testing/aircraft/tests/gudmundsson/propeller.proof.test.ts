import {
  fixedPitchInches,
  woodenDiameterInches,
  activityFactor,
  chartThrust,
  propellerCoefficients,
  propellerKinematics,
  propellerInertiaSlugFt2,
} from "../../../../compute/propulsion";
import { getCalculationClient } from "../../../../api/client";
import { estimatePropellerDiameter } from "../../../../domain/propellerSizing";
import {
  KNOT_TO_FPS,
  SEA_LEVEL_DENSITY_SLUG_FT3 as rho,
} from "../../../../domain/constants";
import {
  fitThrustModel,
  staticThrustLbf,
  thrustFromPower,
} from "../../../../domain/propeller";

describe("Propeller proofs (Gudmundsson, Chapter 14)", () => {
  it("Example 14-6 sizes an 80 BHP three-blade metal propeller and checks M 0.75 tip limit (p. 615)", () => {
    const propRpm = 5800 / 2.27;
    const estimate = estimatePropellerDiameter({
      ratedPowerBhp: 80,
      ratedRpm: propRpm,
      material: "metal",
      forwardSpeedKtas: 120,
    });
    expect(estimate.threeBladeFt * 12).toBeCloseTo(54, 0);
    // The fourth root of 80 BHP at 1.7 ft for two blades and 1.5 ft for four.
    expect(estimate.twoBladeFt).toBeCloseTo(5.084, 2);
    expect(estimate.fourPlusBladeFt).toBeCloseTo(4.486, 2);
    expect(estimate.metalCompositeTipDiameterFt.atMach075).toBeCloseTo(6.07, 2);
  });

  it("Example 14-10 matches cruise and max thrust and recovers the efficiencies from the fitted curve", () => {
    const powerBhp = 65;
    expect(Math.round(thrustFromPower(powerBhp, 0.75, 65))).toBe(244);
    expect(Math.round(thrustFromPower(powerBhp, 0.7, 76))).toBe(195);
    const model = fitThrustModel({
      cruiseSpeedKcas: 65,
      maxSpeedKcas: 76,
      propEfficiencyCruise: 0.75,
      propEfficiencyMax: 0.7,
      powerBhp,
      diameterFt: 74 / 12,
      hubDiameterRatio: 0,
      densitySlugFt3: rho,
    });
    const efficiency = (speed: number) =>
      (model.at(speed) * speed * KNOT_TO_FPS) / (550 * powerBhp);
    expect(efficiency(65)).toBeCloseTo(0.75, 2);
    expect(efficiency(76)).toBeCloseTo(0.7, 2);
  });

  const geometry = { diameterFt: 76 / 12, hubDiameterRatio: 18 / 76 };

  it("Examples 14-14/15 compute the disc area and account for spinner blockage in static thrust (p. 636)", () => {
    const { disc } = fitThrustModel({
      cruiseSpeedKcas: 170,
      maxSpeedKcas: 186,
      powerBhp: 310,
      propEfficiencyCruise: 0.85,
      propEfficiencyMax: 0.85,
      diameterFt: geometry.diameterFt,
      hubDiameterRatio: geometry.hubDiameterRatio,
      densitySlugFt3: rho,
    });
    // Delta (<0.01 ft²): Ostrich uses pi = 3.142 for workbook parity.
    expect(Math.abs(disc.discAreaFt2 - 31.5)).toBeLessThan(0.01);
    // Delta (-0.01 ft²): p. 636 prints 1.78, while pi*(18/24)^2 rounds to 1.77 ft².
    expect(disc.spinnerAreaFt2).toBeCloseTo(1.77, 2);
    expect(staticThrustLbf(geometry, 310, rho)).toBeCloseTo(1310, 0);
  });
});

it("Examples 14-1 through 14-5 and 14-8 check geometry, blade area, power and inertia", () => {
  // 1.688 ft/s per knot converts to 1215.36, not the printed 1251.36.
  expect(fixedPitchInches(110, 2400, 0.75)).toBeCloseTo(74.272, 3);
  expect(woodenDiameterInches(60, 2300, 104, 3)).toBeCloseTo(61.6, 1);
  const k = propellerKinematics(76 / 12, 2700, 185, 5, 1);
  expect(k.helixDeg).toBeCloseTo(70.8, 1);
  expect(k.advanceRatio).toBeCloseTo(1.096, 3);
  expect(k.tipFps).toBeCloseTo(948, 0);
  expect(
    activityFactor(76, [
      { fraction: 0.15, chord: 5 },
      { fraction: 1, chord: 5 },
    ])
  ).toBeCloseTo(102.7, 1);
  const { cp, cq } = propellerCoefficients(225, rho, 2700, 76 / 12);
  expect(cp).toBeCloseTo(0.05604, 5);
  // The book truncates the torque coefficient to six decimals.
  expect(Math.trunc(cq * 1e6) / 1e6).toBe(0.008919);
  expect(cq).toBeCloseTo(0.00891978, 8);
  expect(propellerInertiaSlugFt2(40, 80 / 12)).toBeCloseTo(4.605, 3);
});
it("Examples 14-12 and 14-13 read efficiency at the operating point", () => {
  expect(
    chartThrust(150, rho, 2700, 70 / 12, 130, (j, cp) => {
      expect(j).toBeCloseTo(0.836, 3);
      expect(cp).toBeCloseTo(0.05637, 5);
      return 0.81;
    })
  ).toBeCloseTo(304.525, 3);
  expect(
    chartThrust(
      75,
      rho,
      2400,
      69 / 12,
      110,
      (j) => 0.096574 + 1.703049 * j - 0.952281 * j * j
    )
  ).toBeCloseTo(189, 0);
});

// NACA R-502 fits and geometry, pp. 643–647.
const prop = {
  blades: 3,
  rho,
  rpm: 2500,
  diameterFt: 76 / 12,
  hubDiameterFt: 1,
  speedKtas: 160,
  elements: 20,
  zeroLiftDeg: -6.2,
  rootPitchDeg: 65,
  tipPitchDeg: 20,
  rootChordFt: (6 - (2 * 12) / 76) / 12,
  tipChordFt: 4 / 12,
};
const clarkY = (a: number) => ({
  cl:
    -0.000004582 * a ** 4 -
    0.00002926 * a ** 3 +
    0.000249 * a * a +
    0.07239 * a +
    0.4426,
  cd: 0.000006844 * a ** 3 + 0.0003439 * a * a + 0.003488 * a + 0.01996,
});
it("Examples 14-18 through 14-20 integrate the three blades with and without induced flow", async () => {
  for (const [mode, t, q, p] of [
    ["none", 658, 782, 372],
    ["momentum", 556, 693, 330],
  ] as const) {
    const r = await getCalculationClient().bladeElements(prop, clarkY, mode);
    expect(r.rows).toHaveLength(20);
    expect(r.rows[9].radiusFt).toBeCloseTo(1.767, 3);
    expect(r.thrustLb).toBeCloseTo(t, 0);
    expect(r.torqueFtLb).toBeCloseTo(q, 0);
    expect(r.powerHp).toBeCloseTo(p, 0);
    if (mode === "momentum") expect(r.rows[9].inducedFps).toBeCloseTo(18.86, 2);
  }
});
