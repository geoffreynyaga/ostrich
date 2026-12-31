import type { FlightStabilityRequest } from "../../api/flightStability";
import { SEA_LEVEL_DENSITY_KG_M3 } from "../../domain/constants";
import { buildTrapezoidalSurface } from "../aerodynamicsLab";

export const wingOf = (aspectRatio: number, taper: number, scale = 1) => {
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

/** A light aircraft of its own, at any scale and with the same mass ratio. */
export const aircraft = (scale = 1): FlightStabilityRequest => {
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
