import { useAtomValue } from "jotai";
import { useMemo } from "react";

import type { AeroPoint } from "../../api/aerodynamicsLab";
import type { FlightStabilityRequest } from "../../api/flightStability";
import type { Waiting } from "../../components/sheet/waiting";
import { densityKgM3 } from "../../domain/atmosphere";
import {
  aircraftTypeAtom,
  cd0Atom,
  committedStagesAtom,
  cruiseEntryAtom,
  elevatorChordFractionAtom,
  elevatorSpanFractionAtom,
  engineCountAtom,
  fuselageLengthOverrideMAtom,
  mtowLbAtom,
  quantityStatusesAtom,
  sectionMomentCoefficientAtom,
  stallSpeedKcasAtom,
  vmaxKnotsAtom,
} from "../../domain/atoms";
import {
  KG_PER_LB,
  KNOT_TO_MPS,
  SEA_LEVEL_DENSITY_KG_M3,
} from "../../domain/constants";
import { tauAtChordRatio } from "../../domain/controlEffectiveness";
import { classInertia, gyrationRadii } from "../../domain/inertia";
import { useAerodynamicsSeed } from "./useAerodynamicsSeed";

export type BalanceLimit = "forward" | "aft";

const TAIL_NEEDS = [
  ["tailArmFt", "control/tail-arm", "tail arm"],
  ["horizontalTailAreaM2", "control/elevator", "tailplane area"],
  ["horizontalTailAspectRatio", "control/elevator", "tailplane aspect ratio"],
  ["horizontalTailTaper", "control/elevator", "tailplane taper"],
] as const;

const FIN_NEEDS = [
  ["verticalTailAreaM2", "control/rudder", "fin area"],
  ["verticalTailAspectRatio", "control/rudder", "fin aspect ratio"],
] as const;

const ELEVATOR_NEEDS = [
  ["elevatorChordFraction", "control/elevator", "elevator chord"],
  ["elevatorSpanFraction", "control/elevator", "elevator span"],
  ["sectionMomentCoefficient", "wing-and-airfoil", "section moment"],
  ["stallSpeedKcas", "sref", "stall speed"],
  ["vmaxKnots", "sref", "maximum speed"],
] as const;

/** The project in cruise at takeoff weight, or what is still missing. */
export function useStabilityInputs(limit: BalanceLimit) {
  const { waiting, seed, wingMac } = useAerodynamicsSeed();
  const statuses = useAtomValue(quantityStatusesAtom);
  const committed = useAtomValue(committedStagesAtom);
  const { forwardCgMac, aftCgMac } = useAtomValue(cruiseEntryAtom);
  const mtowLb = useAtomValue(mtowLbAtom);
  const cd0 = useAtomValue(cd0Atom);
  const aircraftType = useAtomValue(aircraftTypeAtom);
  const engineCount = useAtomValue(engineCountAtom);
  const lengthM = useAtomValue(fuselageLengthOverrideMAtom);
  const chordFraction = useAtomValue(elevatorChordFractionAtom);
  const spanFraction = useAtomValue(elevatorSpanFractionAtom);
  const sectionMoment = useAtomValue(sectionMomentCoefficientAtom);
  const stallSpeedKcas = useAtomValue(stallSpeedKcasAtom);
  const vmaxKnots = useAtomValue(vmaxKnotsAtom);

  return useMemo(() => {
    const open = (
      needs: readonly (readonly [key: string, path: string, need: string])[]
    ) =>
      needs
        .filter(([key]) => statuses[key] !== "confirmed")
        .map(([, path, need]): Waiting => ({ path, need }));

    const missing: Waiting[] = [...waiting, ...open(TAIL_NEEDS)];
    if (!committed.drag || statuses.cd0 !== "confirmed")
      missing.push({ path: "drag-analysis", need: "your confirmation" });
    if (lengthM === null)
      missing.push({ path: "aircraft-layout", need: "fuselage length" });
    const radii = gyrationRadii(
      aircraftType,
      statuses.engineCount === "confirmed" ? engineCount : null
    );
    if (radii === "engines")
      missing.push({ path: "sref", need: "engine count" });
    if (radii === "class")
      missing.push({
        path: "mtow",
        need: "an aircraft class with published radii of gyration",
      });
    if (forwardCgMac === null || aftCgMac === null)
      missing.push({
        path: "performance/cruise",
        need: "forward and aft center of gravity",
      });
    else if (forwardCgMac >= aftCgMac)
      missing.push({
        path: "performance/cruise",
        need: "a forward center of gravity ahead of the aft one",
      });

    if (
      missing.length ||
      !seed ||
      !wingMac ||
      lengthM === null ||
      typeof radii === "string" ||
      forwardCgMac === null ||
      aftCgMac === null
    )
      return {
        waiting: missing,
        request: null,
        about: null,
        fin: null,
        sidewaysNeeds: [],
        elevatorNeeds: [],
      };

    const share = limit === "forward" ? forwardCgMac : aftCgMac;
    const cgX = wingMac.x + share * wingMac.chord;
    const quarterX = wingMac.x + 0.25 * wingMac.chord;
    const massKg = mtowLb * KG_PER_LB;

    const elevatorNeeds = open(ELEVATOR_NEEDS);
    const effectiveness = tauAtChordRatio(chordFraction);
    if (effectiveness === null)
      elevatorNeeds.push({
        path: "control/elevator",
        need: "elevator chord from 5 to 67.5% of the tail's",
      });
    // Compressibility is left out, so a calibrated speed counts as equivalent.
    const toTrueMps =
      KNOT_TO_MPS *
      Math.sqrt(SEA_LEVEL_DENSITY_KG_M3 / densityKgM3(seed.altitudeM));
    if (!elevatorNeeds.length && stallSpeedKcas >= vmaxKnots)
      elevatorNeeds.push({
        path: "sref",
        need: "maximum speed above the stall speed",
      });

    const request: FlightStabilityRequest = {
      aerodynamics: {
        surfaces: seed.surfaces,
        referenceAreaM2: seed.referenceAreaM2,
        referenceSpanM: seed.referenceSpanM,
        airspeedMps: seed.airspeedMps,
        altitudeM: seed.altitudeM,
        twistDeg: seed.twistDeg,
        zeroLiftAlphaDeg: seed.zeroLiftAlphaDeg,
        cgX,
        verticalTail: seed.verticalTail && {
          ...seed.verticalTail,
          armM: seed.verticalTail.armM + quarterX - cgX,
        },
      },
      massKg,
      inertia: classInertia(
        radii,
        massKg,
        seed.referenceSpanM!,
        lengthM
      ),
      zeroLiftDrag: cd0,
      elevator:
        elevatorNeeds.length || effectiveness === null
          ? undefined
          : {
              surfaceId: "tailplane",
              spanFraction,
              effectiveness,
              sectionMoment,
              stallSpeedMps: stallSpeedKcas * toTrueMps,
              topSpeedMps: vmaxKnots * toTrueMps,
            },
    };

    return {
      waiting: missing,
      request,
      about: [cgX, 0, 0] as AeroPoint,
      fin: seed.verticalTail ? finFace(seed.verticalTail, quarterX) : null,
      sidewaysNeeds: open(FIN_NEEDS),
      elevatorNeeds,
    };
  }, [
    aftCgMac,
    aircraftType,
    cd0,
    chordFraction,
    committed.drag,
    engineCount,
    forwardCgMac,
    lengthM,
    limit,
    mtowLb,
    sectionMoment,
    seed,
    spanFraction,
    stallSpeedKcas,
    statuses,
    vmaxKnots,
    waiting,
    wingMac,
  ]);
}

/** The fin drawn unswept with one chord, because only its area, shape and arm are set. */
function finFace(
  {
    areaM2,
    aspectRatio,
    armM,
  }: { areaM2: number; aspectRatio: number; armM: number },
  quarterX: number
): AeroPoint[] {
  const height = Math.sqrt(areaM2 * aspectRatio);
  const chord = areaM2 / height;
  const front = quarterX + armM - 0.25 * chord;
  return [
    [front, 0, 0],
    [front + chord, 0, 0],
    [front + chord, 0, height],
    [front, 0, height],
  ];
}
