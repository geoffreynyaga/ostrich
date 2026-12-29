import type { FlightStabilityRequest } from "../../api/flightStability";
import type { AeroPoint } from "../../api/aerodynamicsLab";
import type { AerodynamicsLabSeed } from "../../components/aerodynamics/useAerodynamicsLab";
import { densityKgM3 } from "../../domain/atmosphere";
import { tauAtChordRatio } from "../../domain/controlEffectiveness";
import type { AirfoilSection } from "../../domain/airfoil";
import { elevatorReach } from "./aileronSpan";
import { ELEVATOR_CHORD_PCT } from "./controlFields";
import type { Geometry } from "./designFields";
import { ENV_DIVE_RATIO } from "./envelope";
import type { Part } from "./equipment";
import { stallSpeed } from "./evaluate";
import { MAX_LIFT } from "./evidenceFields";
import { readNumber, type NumberField } from "./fields";
import { partInertia } from "./inertia";
import { isWing } from "./section";
import { zeroLiftDrag } from "./sizing";
import { FRICTION } from "./sizingFields";
import type { Draft } from "./study";

/** A quantity a result waits for, under the step that sets it. */
export interface StepNeed {
  path: string;
  label: string;
  need: string;
}

const valueOf = (draft: Draft, field: NumberField) => {
  const reading = readNumber(draft, field);
  return reading.status === "ok" ? reading.value : null;
};

/** The elevator over the whole tail, or foreplane where there is no tail. */
function elevatorOf(
  draft: Draft,
  geometry: Geometry,
  seed: AerodynamicsLabSeed,
  massKg: number,
  section: AirfoilSection | null,
  parts: Part[]
): { elevator?: FlightStabilityRequest["elevator"]; needs: StepNeed[] } {
  const surface =
    seed.surfaces.find(({ role }) => role === "tail") ??
    seed.surfaces.find(({ role }) => role === "foreplane");
  if (!surface)
    return {
      needs: [
        { path: "layout", label: "Layout", need: "a tailplane or foreplane" },
      ],
    };
  const plane = geometry.surfaces.find(({ id }) => id === surface.id);
  const needs: StepNeed[] = [];
  const chordPct = valueOf(draft, ELEVATOR_CHORD_PCT);
  let effectiveness: number | null = null;
  if (chordPct === 100) effectiveness = 1;
  else if (chordPct !== null) effectiveness = tauAtChordRatio(chordPct / 100);
  if (effectiveness === null)
    needs.push({
      path: "controls",
      label: "Controls",
      need:
        chordPct === null
          ? "elevator chord ratio"
          : "elevator chord of at most 67.5%, or 100%",
    });
  if (!section)
    needs.push({ path: "design", label: "Design", need: "airfoil" });
  const maxLift = valueOf(draft, MAX_LIFT);
  if (maxLift === null)
    needs.push({
      path: "evidence",
      label: "Evidence",
      need: "maximum lift coefficient",
    });
  const ratio = valueOf(draft, ENV_DIVE_RATIO);
  if (ratio === null)
    needs.push({
      path: "envelope",
      label: "Envelope",
      need: "dive speed ratio",
    });
  if (
    effectiveness === null ||
    !section ||
    maxLift === null ||
    ratio === null ||
    geometry.liftingM2 === null
  )
    return { needs };
  const stallSpeedMps = stallSpeed(
    massKg,
    geometry.liftingM2,
    maxLift,
    densityKgM3(seed.altitudeM)
  );
  const topSpeedMps = seed.airspeedMps * ratio;
  if (stallSpeedMps >= topSpeedMps)
    return {
      needs: [
        {
          path: "envelope",
          label: "Envelope",
          need: "dive speed above the stall",
        },
      ],
    };
  return {
    needs,
    elevator: {
      surfaceId: surface.id,
      spanFraction: plane ? elevatorReach(draft, plane, parts) : 1,
      effectiveness,
      camberedIds: seed.surfaces.map(({ id }) => id).filter((id) => isWing({ id })),
      sectionMoment: section.theory.momentCoefficientQuarterChord,
      stallSpeedMps,
      topSpeedMps,
    },
  };
}

/** The study in cruise at its launch weight, or what is still missing. */
export function stabilityInputs({
  draft,
  geometry,
  seed,
  massReady,
  parts,
  balance,
  section,
}: {
  draft: Draft;
  geometry: Geometry;
  seed: AerodynamicsLabSeed;
  /** Whether the study's masses are worked out. */
  massReady: boolean;
  parts: Part[] | null;
  balance: AeroPoint | null;
  section: AirfoilSection | null;
}): {
  request: FlightStabilityRequest | null;
  needs: StepNeed[];
  elevatorNeeds: StepNeed[];
} {
  const needs: StepNeed[] = [];
  const friction = valueOf(draft, FRICTION);
  if (friction === null)
    needs.push({
      path: "sizing",
      label: "Sizing",
      need: "friction coefficient",
    });
  const { thickness, wettedM2, liftingM2 } = geometry;
  if (thickness === null || wettedM2 === null)
    needs.push({
      path: "design",
      label: "Design",
      need: "section thickness and every surface",
    });
  if (!massReady)
    needs.push({ path: "evidence", label: "Evidence", need: "takeoff weight" });
  else if (!parts || !balance)
    needs.push({
      path: "equipment",
      label: "Equipment",
      need: "a position for every part",
    });
  if (
    friction === null ||
    thickness === null ||
    wettedM2 === null ||
    liftingM2 === null ||
    !parts ||
    !balance
  )
    return { request: null, needs, elevatorNeeds: [] };

  const massKg = parts.reduce((sum, { kg }) => sum + (kg ?? 0), 0);
  const { elevator, needs: elevatorNeeds } = elevatorOf(
    draft,
    geometry,
    seed,
    massKg,
    section,
    parts
  );
  return {
    needs,
    elevatorNeeds,
    request: {
      aerodynamics: {
        surfaces: seed.surfaces,
        referenceAreaM2: seed.referenceAreaM2,
        referenceSpanM: seed.referenceSpanM,
        referenceMacM: seed.referenceMacM,
        airspeedMps: seed.airspeedMps,
        altitudeM: seed.altitudeM,
        twistDeg: seed.twistDeg,
        zeroLiftAlphaDeg: seed.zeroLiftAlphaDeg,
        cgX: balance[0],
        cgZ: balance[2],
        verticalTail: seed.verticalTail,
      },
      massKg,
      inertia: partInertia(parts, balance, geometry, thickness),
      zeroLiftDrag: zeroLiftDrag(friction, wettedM2, liftingM2),
      elevator,
    },
  };
}
