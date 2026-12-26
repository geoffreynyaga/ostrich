import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import type {
  AeroSurfaceInput,
  VerticalTailInput,
} from "../../api/aerodynamicsLab";
import {
  AerodynamicsControlRail,
  AerodynamicsLabCanvas,
  AerodynamicsViewportToolbar,
} from "../../components/aerodynamics/AerodynamicsLabView";
import {
  useAerodynamicsLab,
  type AerodynamicsLabSeed,
} from "../../components/aerodynamics/useAerodynamicsLab";
import type { LatticeDisplayOptions } from "../../components/aerodynamics/VortexLatticeScene";
import { AIRFOIL_KEY, selectedAirfoil } from "../model/airfoil";
import { ALTITUDE_UNIT, altitudeProfile } from "../model/altitudeFields";
import { DIHEDRAL, geometryOf } from "../model/designFields";
import { balance, equipment, setupId } from "../model/equipment";
import { readChoice, readNumber, toText } from "../model/fields";
import { meanChord, sideArea } from "../model/geometry";
import { LAYOUT } from "../model/layoutFields";
import { seatOf } from "../model/mesh";
import { CRUISE_SPEED } from "../model/sizingFields";
import { solveLattice } from "../model/vortexLattice";
import { assemblyAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";
import { PanelSection, StepFrame } from "../ui/StepFrame";
import { Unavailable } from "../ui/Unavailable";
import { ViewBar } from "../ui/ViewBar";

interface MissingRequirement {
  stepPath: string;
  stepLabel: string;
  items: string[];
}

export function AerodynamicsStep() {
  const { study, starts } = useStudy();
  const { draft } = study;
  const evaluation = useAtomValue(assemblyAtom);

  const [display, setDisplay] = useState<LatticeDisplayOptions>({
    camera: "3D",
    showGrid: true,
    showVortices: true,
    showWake: true,
    showComparison: true,
  });

  const geometry = useMemo(() => geometryOf(draft), [draft]);
  const baseLattice = useMemo(() => solveLattice(geometry), [geometry]);

  const { seed, missing, noAirfoil, cgMissing } = useMemo(() => {
    const gaps: MissingRequirement[] = [];
    const layout = readChoice(draft, LAYOUT);
    if (!layout) {
      gaps.push({
        stepPath: "layout",
        stepLabel: "Layout",
        items: ["aircraft layout"],
      });
    }

    const designMissing: string[] = [];
    if (!geometry.wing) {
      designMissing.push("wing span, chords, and sweep");
    }
    if (readNumber(draft, DIHEDRAL).status !== "ok") {
      designMissing.push("wing dihedral");
    }
    if (layout === "canard" && !geometry.liftingM2) {
      designMissing.push("foreplane dimensions");
    }
    if (designMissing.length > 0) {
      gaps.push({
        stepPath: "design",
        stepLabel: "Design",
        items: designMissing,
      });
    }

    const cruiseSpeedReading = readNumber(draft, CRUISE_SPEED);
    if (cruiseSpeedReading.status !== "ok") {
      gaps.push({
        stepPath: "sizing",
        stepLabel: "Sizing",
        items: ["cruise speed"],
      });
    }

    const alt = altitudeProfile(draft);
    const altMissing: string[] = [];
    if (draft.provisional.includes(ALTITUDE_UNIT.id)) {
      altMissing.push("altitude unit confirmation");
    }
    if (alt.elevationM === null) {
      altMissing.push("launch elevation");
    }
    if (!alt.phases.length || alt.phases.some((p) => p.heightM === null)) {
      altMissing.push("cruise flight height");
    }
    if (alt.conflicts.length > 0) {
      altMissing.push("valid altitude bounds");
    }
    let cruiseAltitudeM = 0;
    if (altMissing.length === 0 && alt.elevationM !== null) {
      let maxHeight = 0;
      for (const phase of alt.phases) {
        if (phase.heightM !== null) maxHeight = Math.max(maxHeight, phase.heightM);
      }
      cruiseAltitudeM = alt.elevationM + maxHeight;
      if (cruiseAltitudeM < 0 || cruiseAltitudeM > 11000) {
        altMissing.push("cruise altitude between 0 and 11,000 m");
      }
    }
    if (altMissing.length > 0) {
      gaps.push({
        stepPath: "altitude",
        stepLabel: "Altitude",
        items: altMissing,
      });
    }

    const thicknessPct =
      geometry.thickness !== null ? geometry.thickness * 100 : null;
    const foil = selectedAirfoil(draft, thicknessPct);
    const hasConfirmedAirfoil =
      !foil.isDefault &&
      !draft.provisional.includes(AIRFOIL_KEY) &&
      foil.section !== null;
    const zeroLiftAlphaDeg = hasConfirmedAirfoil
      ? foil.section!.theory.zeroLiftAlphaDeg
      : 0;
    const okEval = evaluation.status === "ok" ? evaluation : null;
    const cgPoint =
      okEval && draft.choices.equipmentSetup === setupId(draft)
        ? balance(equipment(draft, geometry, okEval, false, starts.preview))
        : null;

    if (gaps.length > 0 || !geometry.wing || cruiseSpeedReading.status !== "ok") {
      return {
        seed: null,
        missing: gaps,
        noAirfoil: !hasConfirmedAirfoil,
        cgMissing: cgPoint === null,
      };
    }

    const surfaces: AeroSurfaceInput[] = [
      {
        id: geometry.wing.id,
        label: geometry.wing.label,
        role: "wing",
        stations: geometry.wing.stations,
        dihedralDeg: geometry.wing.dihedralDeg,
        rootZ: seatOf(geometry.wing, geometry.body).centre,
        incidenceDeg: 0,
        twistDeg: 0,
        zeroLiftAlphaDeg: 0,
      },
      ...geometry.surfaces
        .filter((s) => !s.vertical)
        .map(
          (s): AeroSurfaceInput => ({
            id: s.id,
            label: s.label,
            role: s.id === "foreplane" ? "foreplane" : "tail",
            stations: s.stations,
            dihedralDeg: s.dihedralDeg,
            rootZ: seatOf(s, geometry.body).centre,
            incidenceDeg: 0,
            twistDeg: 0,
            zeroLiftAlphaDeg: 0,
          })
        ),
    ];

    let verticalTail: VerticalTailInput | undefined;
    const fin = geometry.surfaces.find((s) => s.vertical);
    if (fin && geometry.mac) {
      const height = fin.stations[fin.stations.length - 1].y;
      const areaM2 = sideArea(fin.stations);
      const { x, chord } = meanChord(fin.stations);
      const wingQuarterX = geometry.mac.x + 0.25 * geometry.mac.chord;
      verticalTail = {
        areaM2,
        armM: x + 0.25 * chord - (cgPoint?.[0] ?? wingQuarterX),
        aspectRatio: height ** 2 / areaM2,
      };
    }

    const cruiseLeg = okEval?.energy.packs[0]?.phases[0];
    let initialAlphaDeg = 0;
    if (cruiseLeg && baseLattice && baseLattice.liftSlope > 0) {
      const trimAlpha =
        (cruiseLeg.liftCoefficient / baseLattice.liftSlope) * (180 / Math.PI) +
        zeroLiftAlphaDeg;
      if (Number.isFinite(trimAlpha)) {
        initialAlphaDeg = Math.max(-6, Math.min(14, trimAlpha));
      }
    }

    const nextSeed: AerodynamicsLabSeed = {
      surfaces,
      referenceAreaM2: geometry.liftingM2 ?? geometry.areaM2 ?? undefined,
      referenceSpanM: geometry.spanM ?? undefined,
      referenceMacM: geometry.mac?.chord,
      airspeedMps: cruiseSpeedReading.value / 3.6,
      altitudeM: cruiseAltitudeM,
      alphaDeg: initialAlphaDeg,
      zeroLiftAlphaDeg,
      twistDeg: 0,
      cgX: cgPoint ? cgPoint[0] : null,
      verticalTail,
    };

    return {
      seed: nextSeed,
      missing: gaps,
      noAirfoil: !hasConfirmedAirfoil,
      cgMissing: cgPoint === null,
    };
  }, [baseLattice, draft, evaluation, geometry, starts]);

  const lab = useAerodynamicsLab(`drone-${study.id}`, seed);
  const baseline = lab.result?.baseline ?? null;

  const title = baseline
    ? `Span efficiency ${toText(baseline.spanEfficiency, 3)} at ${toText(lab.controls.alphaDeg, 1)}° angle of attack`
    : "Aerodynamics";
  let bodyContent = (
    <Unavailable>
      <p className="m-0 mb-3">
        Waiting for:
      </p>
      <dl className="m-0 grid grid-cols-[minmax(100px,auto)_1fr] gap-x-6 gap-y-2.5 text-copy">
        {missing.map((gap) => (
          <div key={gap.stepPath} className="contents">
            <dt className="font-medium text-ink">
              <Link
                to={`/drones/${study.id}/${gap.stepPath}`}
                className="text-ink underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                {gap.stepLabel}
              </Link>
            </dt>
            <dd className="m-0 text-ink-body">{gap.items.join(", ")}</dd>
          </div>
        ))}
      </dl>
    </Unavailable>
  );
  if (seed && lab.result) {
    bodyContent = (
      <>
        <AerodynamicsLabCanvas
          result={lab.result}
          cgX={seed.cgX}
          display={display}
          onDisplayChange={setDisplay}
          renderToolbarInPlace={false}
          assumptions="Attached flow at small angles, without friction, stall or the body. The tail has a symmetric section at zero incidence."
        />
        <ViewBar>
          <AerodynamicsViewportToolbar
            display={display}
            onDisplayChange={setDisplay}
            hasComparison={Boolean(lab.result.comparison)}
          />
        </ViewBar>
      </>
    );
  } else if (seed && lab.error) {
    bodyContent = <Unavailable>{lab.error}</Unavailable>;
  } else if (seed) {
    bodyContent = (
      <Unavailable>Calculating…</Unavailable>
    );
  }

  return (
    <StepFrame
      step="aerodynamics"
      title={title}
      stacked
      summary={
        baseline
          ? [
              { label: "Lift coefficient", value: toText(baseline.cl, 3) },
              {
                label: "Induced drag coefficient",
                value: toText(baseline.cdi, 5),
              },
              {
                label: "Lift / induced drag",
                value: toText(baseline.liftToInducedDrag, 1),
              },
              {
                label: "Neutral point",
                value: `${toText(baseline.neutralX * 1000, 0)} mm`,
              },
              {
                label: "Static margin",
                value:
                  baseline.staticMargin !== null
                    ? `${toText(baseline.staticMargin * 100, 1)}%`
                    : null,
                over:
                  baseline.staticMargin !== null && baseline.staticMargin < 0,
              },
              {
                label: "Root bending",
                value: `${toText(baseline.rootBendingNm, 1)} N·m`,
              },
            ]
          : []
      }
      rail={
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
      after={
        seed && (cgMissing || noAirfoil) ? (
          <PanelSection>
            {noAirfoil ? (
              <p className="m-0 text-small text-ink-muted">
                Symmetric section. Choose an airfoil in{" "}
                <Link
                  to={`/drones/${study.id}/design`}
                  className="text-ink underline underline-offset-4"
                >
                  Design
                </Link>
              </p>
            ) : null}
            {cgMissing ? (
              <p className="m-0 text-small text-ink-muted">
                Balance not set. Place the parts in{" "}
                <Link
                  to={`/drones/${study.id}/equipment`}
                  className="text-ink underline underline-offset-4"
                >
                  Equipment
                </Link>
              </p>
            ) : null}
          </PanelSection>
        ) : undefined
      }
    >
      {bodyContent}
    </StepFrame>
  );
}
