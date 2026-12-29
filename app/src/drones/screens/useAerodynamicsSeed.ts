import { useAtomValue } from "jotai";
import { useMemo } from "react";

import type {
  AeroSurfaceInput,
  VerticalTailInput,
} from "../../api/aerodynamicsLab";
import type { AerodynamicsLabSeed } from "../../components/aerodynamics/useAerodynamicsLab";
import { selectedAirfoil } from "../model/airfoil";
import { ALTITUDE_UNIT, altitudeProfile } from "../model/altitudeFields";
import {
  DIHEDRAL,
  geometryOf,
  breaksOf,
} from "../model/designFields";
import { balance, equipment, setupId } from "../model/equipment";
import { readChoice, readNumber } from "../model/fields";
import {
  areaHeight,
  latticeShape,
  meanChord,
  sideArea,
} from "../model/geometry";
import { LAYOUT } from "../model/layoutFields";
import { seatOf } from "../model/mesh";
import { problemWith } from "../model/requirements";
import { CRUISE_SPEED } from "../model/sizingFields";
import { isVee } from "../model/tail";
import { solveLattice } from "../model/vortexLattice";
import { assemblyAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";

export interface MissingRequirement {
  stepPath: string;
  stepLabel: string;
  items: string[];
}

/** The study's cruise condition for the vortex lattice, or what it still needs. */
export function useAerodynamicsSeed() {
  const { study, starts } = useStudy();
  const { draft } = study;
  const evaluation = useAtomValue(assemblyAtom);

  const geometry = useMemo(() => geometryOf(draft), [draft]);
  const baseLattice = useMemo(() => solveLattice(geometry), [geometry]);

  return useMemo(() => {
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
    if (breaksOf(draft).some(({ dihedral }) => problemWith(draft, dihedral))) {
      designMissing.push("dihedral of the outer wing panels");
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
        if (phase.heightM !== null)
          maxHeight = Math.max(maxHeight, phase.heightM);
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

    const foil = selectedAirfoil(draft);
    const section = foil.isConfirmed ? foil.section : null;
    if (!section)
      gaps.push({
        stepPath: "airfoil",
        stepLabel: "Airfoil",
        items: ["confirmed wing airfoil"],
      });
    const okEval = evaluation.status === "ok" ? evaluation : null;
    const placed =
      okEval && draft.choices.equipmentSetup === setupId(draft)
        ? equipment(draft, geometry, okEval, false, starts.preview)
        : null;
    const cgPoint = placed && balance(placed);
    const known = {
      geometry,
      massReady: okEval !== null,
      parts: cgPoint && placed,
      balance: cgPoint,
      section,
      cgMissing: cgPoint === null,
    };

    if (
      gaps.length > 0 ||
      !section ||
      !geometry.wing ||
      cruiseSpeedReading.status !== "ok"
    ) {
      return { ...known, seed: null, missing: gaps };
    }
    const { zeroLiftAlphaDeg } = section.theory;

    const surfaces: AeroSurfaceInput[] = [
      {
        id: geometry.wing.id,
        label: geometry.wing.label,
        role: "wing",
        ...latticeShape(geometry.wing.stations),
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
            ...latticeShape(s.stations),
            rootZ: seatOf(s, geometry.body).centre,
            incidenceDeg: 0,
            twistDeg: 0,
            zeroLiftAlphaDeg: 0,
          })
        ),
    ];

    let verticalTail: VerticalTailInput | undefined;
    const fin = geometry.surfaces.find((s) => s.vertical);
    // Winglets alone would leave out what a V-tail adds.
    if (fin && !isVee(draft) && geometry.mac) {
      const height = fin.stations[fin.stations.length - 1].y;
      const oneFinM2 = sideArea(fin.stations);
      const { x, chord } = meanChord(fin.stations);
      const wingQuarterX = geometry.mac.x + 0.25 * geometry.mac.chord;
      verticalTail = {
        areaM2: (fin.pairY ? 2 : 1) * oneFinM2,
        armM: x + 0.25 * chord - (cgPoint?.[0] ?? wingQuarterX),
        aspectRatio: height ** 2 / oneFinM2,
        // The lattice puts the wing root at the datum when no balance is set.
        heightM:
          seatOf(fin, geometry.body).base +
          areaHeight(fin.stations) -
          (cgPoint?.[2] ?? 0),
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
      cgZ: cgPoint ? cgPoint[2] : null,
      verticalTail,
    };

    return { ...known, seed: nextSeed, missing: gaps };
  }, [baseLattice, draft, evaluation, geometry, starts]);
}
