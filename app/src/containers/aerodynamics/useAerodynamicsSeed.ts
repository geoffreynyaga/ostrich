import { useAtomValue } from "jotai";
import { useMemo } from "react";

import type {
  AeroSurfaceInput,
  VerticalTailInput,
} from "../../api/aerodynamicsLab";
import type { AerodynamicsLabSeed } from "../../components/aerodynamics/useAerodynamicsLab";
import type { Waiting } from "../../components/sheet/waiting";
import {
  buildTrapezoidalSurface,
  surfaceMac,
} from "../../compute/aerodynamicsLab";
import { densityKgM3 } from "../../domain/atmosphere";
import {
  aspectRatioAtom,
  clMaxAtom,
  committedStagesAtom,
  cruiseAltitudeFtAtom,
  cruiseSpeedKnotsAtom,
  horizontalTailAreaM2Atom,
  horizontalTailAspectRatioAtom,
  horizontalTailTaperAtom,
  mtowLbAtom,
  quantityStatusesAtom,
  stallSpeedKcasAtom,
  sweepQuarterChordDegAtom,
  tailArmMAtom,
  taperRatioAtom,
  verticalTailAreaM2Atom,
  verticalTailAspectRatioAtom,
  wingDihedralDegAtom,
  wingIncidenceDegAtom,
  wingLoadingOverrideAtom,
  wingTwistDegAtom,
  zeroLiftAlphaDegAtom,
} from "../../domain/atoms";
import {
  KNOT_TO_MPS,
  M_PER_FT,
  NEWTON_PER_LBF,
} from "../../domain/constants";
import { resolvedPlanformAtom } from "../../domain/layoutInputs";

/** The project's cruise condition for the vortex lattice, or what it still needs. */
export function useAerodynamicsSeed() {
  const committed = useAtomValue(committedStagesAtom);
  const statuses = useAtomValue(quantityStatusesAtom);
  const planform = useAtomValue(resolvedPlanformAtom);

  const mtowLb = useAtomValue(mtowLbAtom);
  const aspectRatio = useAtomValue(aspectRatioAtom);
  const wingLoadingOverride = useAtomValue(wingLoadingOverrideAtom);
  const clMax = useAtomValue(clMaxAtom);
  const stallSpeedKcas = useAtomValue(stallSpeedKcasAtom);
  const cruiseSpeedKnots = useAtomValue(cruiseSpeedKnotsAtom);
  const cruiseAltitudeFt = useAtomValue(cruiseAltitudeFtAtom);

  const taperRatio = useAtomValue(taperRatioAtom);
  const sweepQuarterChordDeg = useAtomValue(sweepQuarterChordDegAtom);
  const wingDihedralDeg = useAtomValue(wingDihedralDegAtom);
  const wingTwistDeg = useAtomValue(wingTwistDegAtom);
  const wingIncidenceDeg = useAtomValue(wingIncidenceDegAtom);
  const zeroLiftAlphaDeg = useAtomValue(zeroLiftAlphaDegAtom);

  const horizontalTailAreaM2 = useAtomValue(horizontalTailAreaM2Atom);
  const horizontalTailAspectRatio = useAtomValue(horizontalTailAspectRatioAtom);
  const horizontalTailTaper = useAtomValue(horizontalTailTaperAtom);
  const tailArmM = useAtomValue(tailArmMAtom);

  const verticalTailAreaM2 = useAtomValue(verticalTailAreaM2Atom);
  const verticalTailAspectRatio = useAtomValue(verticalTailAspectRatioAtom);

  return useMemo(() => {
    const missing: Waiting[] = [];

    if (!committed.mtow && statuses.mtowLb !== "confirmed") {
      missing.push({ path: "mtow", need: "takeoff weight" });
    } else if (!committed.mtow) {
      missing.push({ path: "mtow", need: "your confirmation" });
    } else if (statuses.mtowLb !== "confirmed" || !(mtowLb > 0)) {
      missing.push({ path: "mtow", need: "takeoff weight" });
    }

    const srefNeeds: string[] = [];
    if (statuses.aspectRatio !== "confirmed" || !(aspectRatio > 0)) {
      srefNeeds.push("aspect ratio");
    }
    if (statuses.cruiseSpeedKnots !== "confirmed" || !(cruiseSpeedKnots > 0)) {
      srefNeeds.push("cruise speed");
    }
    if (statuses.cruiseAltitudeFt !== "confirmed" || cruiseAltitudeFt < 0) {
      srefNeeds.push("cruise altitude");
    }
    if (wingLoadingOverride === null) {
      if (statuses.clMax !== "confirmed" || !(clMax > 0)) {
        srefNeeds.push("maximum lift coefficient");
      }
      if (statuses.stallSpeedKcas !== "confirmed" || !(stallSpeedKcas > 0)) {
        srefNeeds.push("stall speed");
      }
    }
    if (srefNeeds.length > 0) {
      srefNeeds.forEach((need) => missing.push({ path: "sref", need }));
    } else if (!committed.sref) {
      missing.push({ path: "sref", need: "your confirmation" });
    }

    const wingReady =
      statuses.taperRatio === "confirmed" &&
      statuses.sweepQuarterChordDeg === "confirmed" &&
      statuses.wingIncidenceDeg === "confirmed" &&
      statuses.zeroLiftAlphaDeg === "confirmed" &&
      wingDihedralDeg !== null &&
      wingTwistDeg !== null;
    if (statuses.taperRatio !== "confirmed" || !(taperRatio > 0)) {
      missing.push({ path: "wing-and-airfoil", need: "taper ratio" });
    } else if (!committed.wingAndAirfoil || !wingReady) {
      missing.push({ path: "wing-and-airfoil", need: "your confirmation" });
    }

    const confirmed = (...keys: string[]) =>
      keys.every((key) => statuses[key] === "confirmed");
    const hasTail = confirmed(
      "horizontalTailAreaM2",
      "tailArmFt",
      "horizontalTailAspectRatio",
      "horizontalTailTaper"
    );
    const hasFin = confirmed(
      "verticalTailAreaM2",
      "tailArmFt",
      "verticalTailAspectRatio"
    );

    if (
      missing.length > 0 ||
      !planform?.root ||
      wingDihedralDeg === null ||
      wingTwistDeg === null
    ) {
      return { waiting: missing, seed: null, noTail: !hasTail, wingMac: null };
    }

    const wingSurface = buildTrapezoidalSurface({
      id: "wing",
      label: "Main wing",
      role: "wing",
      spanM: planform.span,
      rootChordM: planform.root,
      tipChordM: planform.root * taperRatio,
      sweep: { about: "quarterChord", deg: sweepQuarterChordDeg },
      dihedralDeg: wingDihedralDeg,
      rootX: 0,
      rootZ: 0,
      incidenceDeg: wingIncidenceDeg,
      // The sliders carry the twist and camber confirmed for this wing.
      twistDeg: 0,
      zeroLiftAlphaDeg: 0,
    });
    const wingMac = surfaceMac(wingSurface.stations);
    const surfaces: AeroSurfaceInput[] = [wingSurface];

    if (hasTail) {
      const span = Math.sqrt(horizontalTailAreaM2 * horizontalTailAspectRatio);
      const root =
        (2 * horizontalTailAreaM2) / (span * (1 + horizontalTailTaper));
      surfaces.push(
        buildTrapezoidalSurface({
          id: "tailplane",
          label: "Horizontal tail",
          role: "tail",
          spanM: span,
          rootChordM: root,
          tipChordM: root * horizontalTailTaper,
          // No sheet owns these yet, so the page states them as assumptions.
          sweep: { about: "quarterChord", deg: 0 },
          dihedralDeg: 0,
          rootZ: 0,
          incidenceDeg: 0,
          twistDeg: 0,
          zeroLiftAlphaDeg: 0,
          rootX: wingMac.x + 0.25 * wingMac.chord + tailArmM - 0.25 * root,
        })
      );
    }

    const verticalTail: VerticalTailInput | undefined = hasFin
      ? {
          areaM2: verticalTailAreaM2,
          armM: tailArmM,
          aspectRatio: verticalTailAspectRatio,
        }
      : undefined;

    const airspeedMps = cruiseSpeedKnots * KNOT_TO_MPS;
    const altitudeM = cruiseAltitudeFt * M_PER_FT;
    const rho = densityKgM3(altitudeM);
    const weightN = mtowLb * NEWTON_PER_LBF;
    const q = 0.5 * rho * airspeedMps * airspeedMps;
    const cruiseCl = weightN / (q * planform.area);
    const estSlope =
      (2 * Math.PI * planform.aspect) /
      (2 + Math.sqrt(planform.aspect * planform.aspect + 4));
    const initialAlphaDeg = Math.max(
      -4,
      Math.min(
        12,
        (cruiseCl / estSlope) * (180 / Math.PI) +
          zeroLiftAlphaDeg -
          wingIncidenceDeg
      )
    );

    const nextSeed: AerodynamicsLabSeed = {
      surfaces,
      referenceAreaM2: planform.area,
      referenceSpanM: planform.span,
      airspeedMps,
      altitudeM,
      alphaDeg: initialAlphaDeg,
      zeroLiftAlphaDeg,
      twistDeg: wingTwistDeg,
      cgX: null,
      verticalTail,
    };

    return {
      waiting: missing,
      seed: nextSeed,
      noTail: !hasTail,
      wingMac,
    };
  }, [
    aspectRatio,
    clMax,
    committed.mtow,
    committed.sref,
    committed.wingAndAirfoil,
    cruiseAltitudeFt,
    cruiseSpeedKnots,
    horizontalTailAreaM2,
    horizontalTailAspectRatio,
    horizontalTailTaper,
    mtowLb,
    planform,
    stallSpeedKcas,
    statuses,
    sweepQuarterChordDeg,
    tailArmM,
    taperRatio,
    verticalTailAreaM2,
    verticalTailAspectRatio,
    wingDihedralDeg,
    wingIncidenceDeg,
    wingLoadingOverride,
    wingTwistDeg,
    zeroLiftAlphaDeg,
  ]);
}
