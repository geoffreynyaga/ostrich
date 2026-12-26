import { useAtomValue } from "jotai";
import { useContext, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import type {
  AeroSurfaceInput,
  VerticalTailInput,
} from "../../api/aerodynamicsLab";
import {
  AerodynamicsControlRail,
  AerodynamicsLabCanvas,
} from "../../components/aerodynamics/AerodynamicsLabView";
import {
  useAerodynamicsLab,
  type AerodynamicsLabSeed,
} from "../../components/aerodynamics/useAerodynamicsLab";
import type { LatticeDisplayOptions } from "../../components/aerodynamics/VortexLatticeScene";
import { Blocked } from "../../components/sheet/Blocked";
import { SheetFrame, SheetShell } from "../../components/sheet/SheetFrame";
import type { Waiting } from "../../components/sheet/waiting";
import {
  buildTrapezoidalSurface,
  surfaceMac,
} from "../../compute/aerodynamicsLab";
import { densityKgM3 } from "../../domain/atmosphere";
import {
  activeProjectIdAtom,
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

const LINK =
  "text-ink underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink";

const fmt = (value: number, digits = 2) =>
  Number.isFinite(value)
    ? value.toLocaleString("en-US", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })
    : "—";

export default function AerodynamicsLab() {
  const { href } = useContext(SheetShell);
  const projectId = useAtomValue(activeProjectIdAtom) ?? "default";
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

  const [display, setDisplay] = useState<LatticeDisplayOptions>({
    camera: "3D",
    showGrid: true,
    showVortices: true,
    showWake: true,
    showComparison: true,
  });

  const { waiting, seed, noTail } = useMemo(() => {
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
      return { waiting: missing, seed: null, noTail: !hasTail };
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

  const lab = useAerodynamicsLab(`ga-${projectId}`, seed);
  const baseline = lab.result?.baseline ?? null;

  const title = baseline
    ? `Span efficiency ${fmt(baseline.spanEfficiency, 3)} at ${fmt(lab.controls.alphaDeg, 1)}° angle of attack`
    : "Aerodynamics";
  let sheetBody = (
    <p className="m-0 text-copy text-ink-muted">
      Calculating…
    </p>
  );
  if (waiting.length > 0) {
    sheetBody = <Blocked waiting={waiting} />;
  } else if (lab.result) {
    sheetBody = (
      <AerodynamicsLabCanvas
        result={lab.result}
        cgX={seed?.cgX}
        display={display}
        onDisplayChange={setDisplay}
        assumptions={`Attached flow at small angles, without friction, stall or the body.${
          noTail
            ? ""
            : " The tail is assumed unswept, symmetric, at zero incidence and level with the wing."
        }`}
      />
    );
  } else if (lab.error) {
    sheetBody = <Blocked waiting={[]} problems={[lab.error]} />;
  }

  return (
    <SheetFrame
      title={title}
      results={
        baseline
          ? [
              { label: "Lift coefficient", value: fmt(baseline.cl, 3) },
              {
                label: "Induced drag coefficient",
                value: fmt(baseline.cdi, 5),
              },
              {
                label: "Lift / induced drag",
                value: fmt(baseline.liftToInducedDrag, 1),
              },
              {
                label: "Neutral point",
                value: `${fmt(baseline.neutralX, 3)} m`,
              },
              {
                label: "Root bending",
                value: `${fmt(baseline.rootBendingNm / 1000, 2)} kN·m`,
              },
            ]
          : []
      }
      beforeEntries={
        seed && noTail ? (
          <p className="m-0 px-5 py-[18px] text-small text-ink-muted">
            Tail left out. Set it in{" "}
            <Link to={href?.("control/tail-arm") ?? ""} className={LINK}>
              Tail arm
            </Link>{" "}
            and{" "}
            <Link to={href?.("control/elevator") ?? ""} className={LINK}>
              Elevator
            </Link>
          </p>
        ) : undefined
      }
      entries={
        seed ? (
          <AerodynamicsControlRail
            controls={lab.controls}
            onPatch={lab.patchControls}
            onReset={lab.resetControls}
            hasOverrides={lab.hasOverrides}
            cruise={seed}
          />
        ) : undefined
      }
    >
      {sheetBody}
    </SheetFrame>
  );
}
