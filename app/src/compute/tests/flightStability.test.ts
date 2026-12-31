import { describe, expect, it } from "vitest";

import {
  FT2_PER_M2,
  GRAVITY_MPS2,
  KG_PER_LB,
  M_PER_FT,
  SEA_LEVEL_DENSITY_KG_M3,
} from "../../domain/constants";
import { analyzeAerodynamicsLab } from "../aerodynamicsLab";
import {
  analyzeFlightStability,
  namePitchRoots,
  nameSidewaysRoots,
  pitchMatrix,
  rootsOf,
  sidewaysMatrix,
  type Complex,
  type FlightState,
} from "../flightStability";
import { aircraft, wingOf } from "./stabilityAircraft";

const KG_M2_PER_SLUG_FT2 = 1.3558179483314;
const KG_M3_PER_SLUG_FT3 = 515.3788184;

const frequency = ({ re, im }: Complex) => Math.hypot(re, im);
const damping = (root: Complex) => -root.re / frequency(root);
const within = (value: number, published: number, share: number) =>
  expect(Math.abs(value / published - 1)).toBeLessThan(share);

/**
 * NAVION at sea level. G. L. Teper, Aircraft Stability and Control Data, NASA
 * CR-96008 (1969), pp. 100-103, with the modes the report prints. Its table
 * gives 180 ft², but its derivatives follow only from the 184 ft² of Figure X-1.
 */
const NAVION: FlightState = {
  speedMps: 176 * M_PER_FT,
  densityKgM3: 0.002378 * KG_M3_PER_SLUG_FT3,
  massKg: 2750 * KG_PER_LB,
  areaM2: 184 / FT2_PER_M2,
  spanM: 33.4 * M_PER_FT,
  chordM: 5.7 * M_PER_FT,
  inertia: {
    rollKgM2: 1048 * KG_M2_PER_SLUG_FT2,
    pitchKgM2: 3000 * KG_M2_PER_SLUG_FT2,
    yawKgM2: 3530 * KG_M2_PER_SLUG_FT2,
    rollYawKgM2: 0,
  },
};

/**
 * Boeing 747 in the landing approach. D. A. Caughey, Introduction to Aircraft
 * Stability and Control (Cornell, 2011), Eqs. 5.48-5.56 and 5.89-5.97, pp. 83-93.
 */
const BOEING_747: FlightState = {
  speedMps: 279.1 * M_PER_FT,
  densityKgM3: 0.002377 * KG_M3_PER_SLUG_FT3,
  massKg: 564032 * KG_PER_LB,
  areaM2: 5500 / FT2_PER_M2,
  spanM: 195.7 * M_PER_FT,
  chordM: 27.3 * M_PER_FT,
  inertia: {
    rollKgM2: 14.3e6 * KG_M2_PER_SLUG_FT2,
    pitchKgM2: 32.3e6 * KG_M2_PER_SLUG_FT2,
    yawKgM2: 45.3e6 * KG_M2_PER_SLUG_FT2,
    rollYawKgM2: -2.23e6 * KG_M2_PER_SLUG_FT2,
  },
};

describe("published aircraft", () => {
  it("gives the NAVION's printed pitch modes", () => {
    const named = new Map(
      namePitchRoots(
        rootsOf(
          pitchMatrix(NAVION, {
            cl: 0.41,
            cd: 0.05,
            cdAlpha: 0.33,
            clAlpha: 4.44,
            clAlphaDot: 0,
            clq: 0,
            cmAlpha: -0.683,
            cmAlphaDot: -4.36,
            cmq: -9.96,
          })
        )
      )
    );
    within(frequency(named.get("shortPeriod")!), 3.6083, 0.005);
    within(damping(named.get("shortPeriod")!), 0.6957, 0.005);
    within(frequency(named.get("phugoid")!), 0.2137, 0.005);
    within(damping(named.get("phugoid")!), 0.0801, 0.01);
  });

  it("gives the NAVION's printed sideways modes", () => {
    const named = new Map(
      nameSidewaysRoots(
        rootsOf(
          sidewaysMatrix(NAVION, {
            cyBeta: -0.564,
            clBeta: -0.074,
            cnBeta: 0.0701,
            cyP: 0,
            clP: -0.41,
            cnP: -0.0575,
            cyR: 0,
            clR: 0.107,
            cnR: -0.125,
          })
        )
      )
    );
    within(frequency(named.get("dutchRoll")!), 2.385, 0.005);
    within(damping(named.get("dutchRoll")!), 0.204, 0.01);
    within(-named.get("roll")!.re, 8.435, 0.005);
    within(-named.get("spiral")!.re, 0.00876, 0.03);
  });

  it("gives the 747's printed roots, with a product of inertia", () => {
    const pitch = new Map(
      namePitchRoots(
        rootsOf(
          pitchMatrix(BOEING_747, {
            cl: 1.108,
            cd: 0.102,
            cdAlpha: 0.66,
            clAlpha: 5.7,
            clAlphaDot: 6.7,
            clq: 5.4,
            cmAlpha: -1.26,
            cmAlphaDot: -3.2,
            cmq: -20.8,
          })
        )
      )
    );
    within(frequency(pitch.get("shortPeriod")!), 0.882, 0.005);
    within(damping(pitch.get("shortPeriod")!), 0.6255, 0.005);
    within(frequency(pitch.get("phugoid")!), 0.1339, 0.01);
    within(damping(pitch.get("phugoid")!), 0.0133, 0.05);

    const sideways = new Map(
      nameSidewaysRoots(
        rootsOf(
          sidewaysMatrix(BOEING_747, {
            cyBeta: -0.96,
            clBeta: -0.221,
            cnBeta: 0.15,
            cyP: 0,
            clP: -0.45,
            cnP: -0.121,
            cyR: 0,
            clR: 0.101,
            cnR: -0.3,
          })
        )
      )
    );
    within(frequency(sideways.get("dutchRoll")!), 0.7477, 0.005);
    within(damping(sideways.get("dutchRoll")!), 0.1079, 0.01);
    within(-sideways.get("roll")!.re, 1.2308, 0.005);
    within(-sideways.get("spiral")!.re, 0.04641, 0.01);
  });
});

const lattice = (aspectRatio: number, taper: number) =>
  analyzeAerodynamicsLab({
    surfaces: [wingOf(aspectRatio, taper)],
    alphaDeg: 5,
    airspeedMps: 40,
    altitudeM: 0,
    twistDeg: 0,
    zeroLiftAlphaDeg: 0,
    // A fin too small to matter lets the wing's own rates through.
    verticalTail: { areaM2: 1e-9, armM: 0, aspectRatio: 1 },
  }).baseline;

it("damps roll and couples yaw as Raymer's chart and shares of lift give", () => {
  // Raymer, Aircraft Design, 6th ed., Fig. 16.26, p. 626, read to the nearest 0.01.
  within(lattice(6, 0.5).stability.clP!, -0.43, 0.1);
  within(lattice(10, 0.25).stability.clP!, -0.45, 0.1);
  // The rough shares for a slender wing, p. 625.
  const { cl, stability } = lattice(40, 0.6);
  within(stability.clR!, cl / 4, 0.2);
  within(stability.cnP!, -cl / 8, 0.1);
});

describe("a whole aircraft", () => {
  it("holds the trimmed aircraft in balance on the lattice", () => {
    const request = aircraft();
    const { elevator } = analyzeFlightStability(request);
    const { deflectionDeg, speedMps } = elevator![10];
    const [wing, tail] = request.aerodynamics.surfaces;
    const turned = (alphaDeg: number) =>
      analyzeAerodynamicsLab({
        ...request.aerodynamics,
        alphaDeg,
        surfaces: [
          wing,
          { ...tail, incidenceDeg: deflectionDeg * request.elevator!.effectiveness },
        ],
      }).baseline;
    const at0 = turned(0);
    const cl =
      (1200 * GRAVITY_MPS2) /
      (0.5 * SEA_LEVEL_DENSITY_KG_M3 * speedMps ** 2 * at0.referenceAreaM2);
    const trimmed = turned(((cl - at0.cl) / at0.stability.clAlpha) * (180 / Math.PI));
    expect(trimmed.stability.cm).toBeCloseTo(0.05, 3);
  });

  it("grows when the balance is behind the neutral point", () => {
    const request = aircraft();
    const tailHeavy = analyzeFlightStability({
      ...request,
      aerodynamics: { ...request.aerodynamics, cgX: 1.6 },
    });
    expect(tailHeavy.solution.staticMargin).toBeLessThan(0);
    expect(tailHeavy.pitchMotions.some(({ grows }) => grows)).toBe(true);
  });

  it("gives no sideways motion without a fin and no elevator angle without its size", () => {
    const request = aircraft();
    const bare = analyzeFlightStability({
      ...request,
      aerodynamics: { ...request.aerodynamics, verticalTail: undefined },
      elevator: undefined,
    });
    expect(bare.sideways).toBeNull();
    expect(bare.elevator).toBeNull();
    expect(bare.pitchMotions).toHaveLength(2);
  });
});
