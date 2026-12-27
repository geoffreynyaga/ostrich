import { describe, expect, it } from "vitest";

import type { FlightStabilityRequest } from "../../api/flightStability";
import {
  FT2_PER_M2,
  GRAVITY_MPS2,
  KG_PER_LB,
  M_PER_FT,
  SEA_LEVEL_DENSITY_KG_M3,
} from "../../domain/constants";
import { analyzeAerodynamicsLab, buildTrapezoidalSurface } from "../aerodynamicsLab";
import {
  analyzeFlightStability,
  LARGEST_SWING_DEG,
  namePitchRoots,
  nameSidewaysRoots,
  pitchMatrix,
  rootsOf,
  sidewaysMatrix,
  type Complex,
  type FlightState,
} from "../flightStability";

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

const wingOf = (aspectRatio: number, taper: number, scale = 1) => {
  const spanM = 10 * scale;
  const rootChordM = (2 * spanM) / (aspectRatio * (1 + taper));
  return buildTrapezoidalSurface({
    id: "wing",
    label: "Wing",
    role: "wing",
    spanM,
    rootChordM,
    tipChordM: rootChordM * taper,
    sweep: { about: "quarterChord", deg: 0 },
    dihedralDeg: 0,
    rootX: 0,
    rootZ: 0,
    incidenceDeg: 0,
    twistDeg: 0,
    zeroLiftAlphaDeg: 0,
  });
};

const lattice = (
  aspectRatio: number,
  taper: number,
  alphaDeg = 5
) =>
  analyzeAerodynamicsLab({
    surfaces: [wingOf(aspectRatio, taper)],
    alphaDeg,
    airspeedMps: 40,
    altitudeM: 0,
    twistDeg: 0,
    zeroLiftAlphaDeg: 0,
    // A fin too small to matter lets the wing's own rates through.
    verticalTail: { areaM2: 1e-9, armM: 0, aspectRatio: 1 },
  }).baseline;

describe("rate derivatives from the lattice", () => {
  // Raymer, Aircraft Design, 6th ed., Fig. 16.26, p. 626, read to the nearest 0.01.
  it.each([
    [6, 0.5, -0.43],
    [8, 0.5, -0.48],
    [8, 1, -0.53],
    [10, 0.25, -0.45],
  ])("damps roll as Raymer's chart at aspect ratio %d, taper %d", (a, t, read) => {
    within(lattice(a, t).stability.clP!, read, 0.1);
  });

  it("nears Raymer's rough shares of lift for a slender wing, p. 625", () => {
    const { cl, stability } = lattice(40, 0.6);
    within(stability.clR!, cl / 4, 0.2);
    within(stability.cnP!, -cl / 8, 0.1);
  });

  it("damps yaw through induced drag, which follows lift squared", () => {
    const [full, half] = [6, 3].map((a) => lattice(7, 0.6, a).stability.cnR!);
    expect(full).toBeLessThan(0);
    expect(full / half).toBeCloseTo(4, 6);
  });
});

/** A light aircraft of its own, at any scale and with the same mass ratio. */
const aircraft = (scale = 1): FlightStabilityRequest => {
  const wing = wingOf(7, 0.6, scale);
  const tail = buildTrapezoidalSurface({
    ...wing,
    id: "tail",
    label: "Tail",
    role: "tail",
    spanM: 3.4 * scale,
    rootChordM: 0.9 * scale,
    tipChordM: 0.7 * scale,
    sweep: { about: "quarterChord", deg: 0 },
    dihedralDeg: 0,
    rootX: 5 * scale,
  });
  return {
    aerodynamics: {
      surfaces: [{ ...wing, dihedralDeg: 5 }, tail],
      airspeedMps: 55 * Math.sqrt(scale),
      altitudeM: 0,
      densityKgM3: SEA_LEVEL_DENSITY_KG_M3,
      twistDeg: 0,
      zeroLiftAlphaDeg: -3,
      cgX: 0.45 * scale,
      verticalTail: {
        areaM2: 1.3 * scale ** 2,
        armM: 5 * scale,
        aspectRatio: 1.5,
        heightM: 0.7 * scale,
      },
    },
    massKg: 1200 * scale ** 3,
    inertia: {
      rollKgM2: 1500 * scale ** 5,
      pitchKgM2: 2500 * scale ** 5,
      yawKgM2: 3700 * scale ** 5,
      rollYawKgM2: 0,
    },
    zeroLiftDrag: 0.028,
    elevator: {
      surfaceId: "tail",
      spanFraction: 1,
      effectiveness: 0.55,
      sectionMoment: -0.05,
      stallSpeedMps: 28 * Math.sqrt(scale),
      topSpeedMps: 70 * Math.sqrt(scale),
    },
  };
};

describe("a whole aircraft", () => {
  const full = analyzeFlightStability(aircraft());

  it("carries its weight at the angle it finds", () => {
    const { solution, trim } = full;
    expect(solution.cl).toBeCloseTo(trim.cl, 8);
    expect(solution.liftN).toBeCloseTo(1200 * GRAVITY_MPS2, 4);
  });

  it("names the five motions", () => {
    expect(full.pitchMotions.map(({ id }) => id)).toEqual([
      "shortPeriod",
      "phugoid",
    ]);
    expect(full.sideways!.motions.map(({ id }) => id)).toEqual([
      "dutchRoll",
      "roll",
      "spiral",
    ]);
  });

  it("keeps damping and elevator angles when everything is scaled", () => {
    // Speed as the root of size keeps the lift coefficient, so time does too.
    const scale = 0.2;
    const small = analyzeFlightStability(aircraft(scale));
    const both = (result: typeof full) => [
      ...result.pitchMotions,
      ...result.sideways!.motions,
    ];
    both(full).forEach((motion, i) => {
      const other = both(small)[i];
      expect(other.id).toBe(motion.id);
      if (motion.dampingRatio !== null)
        expect(other.dampingRatio).toBeCloseTo(motion.dampingRatio, 6);
      expect(other.halfOrDoubleS / motion.halfOrDoubleS).toBeCloseTo(
        Math.sqrt(scale),
        5
      );
    });
    full.elevator!.forEach(({ deflectionDeg }, i) =>
      expect(small.elevator![i].deflectionDeg).toBeCloseTo(deflectionDeg, 8)
    );
    expect(small.solution.stability.clP).toBeCloseTo(
      full.solution.stability.clP!,
      8
    );
  });

  it("starts every drawn swing within the stated angle", () => {
    [...full.pitchMotions, ...full.sideways!.motions].forEach(({ history }) => {
      const peak = Math.max(
        ...history.flatMap((at) =>
          [at.alphaDeg, at.pitchDeg, at.bankDeg, at.sideslipDeg].map(Math.abs)
        )
      );
      expect(peak).toBeCloseTo(LARGEST_SWING_DEG, 8);
    });
  });

  it("raises the elevator's trailing edge to fly slowly", () => {
    const angles = full.elevator!.map(({ deflectionDeg }) => deflectionDeg);
    expect(angles[0]).toBeLessThan(angles[angles.length - 1]);
  });

  it("holds the trimmed aircraft in balance on the lattice", () => {
    const request = aircraft();
    const { deflectionDeg, speedMps } = full.elevator![10];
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
