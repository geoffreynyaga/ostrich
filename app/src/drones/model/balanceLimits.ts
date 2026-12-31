import { z } from "zod";

import type { AeroSurfaceInput } from "../../api/aerodynamicsLab";
import { analyzeAerodynamicsLab } from "../../compute/aerodynamicsLab";
import type { AirfoilSection } from "../../domain/airfoil";
import { tauAtChordRatio } from "../../domain/controlEffectiveness";
import { aileronSpan, elevatorReach } from "./aileronSpan";
import { selectedAirfoil } from "./airfoil";
import {
  AILERON_CHORD_PCT,
  AILERON_INNER_PCT,
  AILERON_MAX_DEFLECTION,
  AILERON_OUTER_PCT,
  ELEVATOR_CHORD_PCT,
} from "./controlFields";
import { foreplaneOf, hasBody, type Geometry, type Surface } from "./designFields";
import type { Part } from "./equipment";
import { MAX_LIFT } from "./evidenceFields";
import {
  coordinate,
  readChoice,
  readNumber,
  readText,
  toText,
  type NumberField,
} from "./fields";
import { latticeShape } from "./geometry";
import { LAYOUT } from "./layoutFields";
import { seatOf } from "./mesh";
import { isWing } from "./section";
import type { StepNeed } from "./stability";
import type { Draft } from "./study";
import { sectionAt } from "./vortexLattice";

/** Where the balance point should sit on an aircraft with a tail behind. */
export const DEFAULT_TARGET_PCT = 23;

export const CG_TARGET: NumberField = {
  id: "cgTargetPct",
  kind: "number",
  step: "equipment",
  label: "CG target",
  unit: "% MAC",
  optional: true,
  schema: z.number().min(-1000).max(200),
  hint: `Where the balance point should sit, as a share of the mean chord from its leading edge. Leave blank for ${DEFAULT_TARGET_PCT}% with a tail behind the wing. A flying wing, blended body, canard or tandem has no default, so its limits alone apply.`,
};

export const cgKeys = ["cgForwardMm", "cgAftMm"] as const;

/** Least static margin, in percent of the mean chord. */
const MARGIN_PCT = {
  tail: {
    pct: 10,
    cite: "Keane, Sóbester and Scanlan, Small Unmanned Fixed-wing Aircraft Design (2017), Table 11.2",
  },
  other: {
    pct: 5,
    cite: "Gundlach, Designing Unmanned Aircraft Systems, Chapter 4, p. 106",
  },
};

/** Elevator travel in degrees, from Sadraey (2012), Table 12.3, p. 637. */
const ELEVATOR_UP_DEG = 25;
const ELEVATOR_DOWN_DEG = 20;
/** The blank values named in the hints of Controls. */
const BLANK = {
  elevatorChordPct: 35,
  elevonChordPct: 25,
  elevonDeg: 20,
};

type Trim = {
  surfaceId: string;
  /** Positive with the trailing edge down. */
  deflectionDeg: number;
  chordRatio: number;
  tau: number;
  /** How far out it reaches, as a share of the half span. */
  reach?: number;
  /** Shares of the half span, and the wing chord there. Set on elevons only. */
  elevon?: { inner: number; outer: number; chordM: number };
};

type TrimName = "elevator" | "foreplane" | "front wing" | "elevon";

export interface CalculatedLimits {
  forwardMm: number | null;
  aftMm: number | null;
  /** What the missing limits wait for. */
  needs: StepNeed[];
  marginPct: number;
  marginCite: string;
  /** The control at its limit in the forward case. */
  trim: { name: TrimName; deg: number } | null;
}

const roleOf = (surface: Surface, wing: Surface): AeroSurfaceInput["role"] => {
  if (surface === wing) return "wing";
  return foreplaneOf([surface]) ? "foreplane" : "tail";
};

/**
 * The wings and level tail as the shared vortex lattice takes them. It gives
 * the first wing its angle of no lift itself, so only a front wing carries one.
 */
export const surfacesOf = (
  { wing, surfaces, body }: Geometry,
  zeroLiftAlphaDeg: number
): AeroSurfaceInput[] =>
  [wing!, ...surfaces.filter(({ vertical }) => !vertical)].map((surface) => ({
    id: surface.id,
    label: surface.label,
    role: roleOf(surface, wing!),
    ...latticeShape(surface.stations),
    rootZ: seatOf(surface, body).centre + surface.stations[0].z,
    incidenceDeg: surface.incidenceDeg ?? 0,
    twistDeg: 0,
    zeroLiftAlphaDeg:
      surface !== wing && isWing(surface) ? zeroLiftAlphaDeg : 0,
  }));

interface Case {
  surfaces: AeroSurfaceInput[];
  areaM2: number;
  spanM: number;
  mac: { x: number; chord: number };
  section: { alphaDeg: number; moment: number } | null;
  trim: Trim | null;
  maxLift: number | null;
}

/**
 * Neutral point and the furthest forward balance point, in metres. At the
 * stall the control at its limit must still hold the nose up, with the pitching
 * moment written about the front of the mean chord:
 * x = x0 − c × Cm ÷ CLmax (Sadraey, Eq. 12.90, with the lattice's slopes).
 */
function solve({
  surfaces,
  areaM2,
  spanM,
  mac,
  section,
  trim,
  maxLift,
}: Case): { neutralX: number; forwardX: number | null } {
  // Coefficients of an incompressible lattice do not depend on speed or height.
  const flow = (spanFraction?: number) =>
    analyzeAerodynamicsLab({
      surfaces,
      referenceAreaM2: areaM2,
      referenceSpanM: spanM,
      referenceMacM: mac.chord,
      airspeedMps: 20,
      altitudeM: 0,
      alphaDeg: 0,
      twistDeg: 0,
      zeroLiftAlphaDeg: section?.alphaDeg ?? 0,
      cgX: mac.x,
      cgZ: 0,
      controlSurface:
        trim && spanFraction !== undefined
          ? { surfaceId: trim.surfaceId, spanFraction }
          : undefined,
    }).baseline;
  const level = flow(trim?.elevon?.outer ?? trim?.reach ?? 1);
  const { neutralX } = level;
  const { cm, clAlpha, cmAlpha, clControl, cmControl } = level.stability;
  if (
    !section ||
    !trim ||
    maxLift === null ||
    clControl === null ||
    cmControl === null
  )
    return { neutralX, forwardX: null };

  let lift = clControl;
  let moment = cmControl;
  if (trim.elevon) {
    const { inner, chordM } = trim.elevon;
    const inboard = flow(inner).stability;
    lift -= inboard.clControl ?? 0;
    moment -= inboard.cmControl ?? 0;
    // Flap lift acts at 0.5 − 0.25 × cf/c of the chord. Raymer, Fig. 16.9.
    moment -= lift * 0.25 * (1 - trim.chordRatio) * (chordM / mac.chord);
  }
  const sectionMoment =
    (section.moment *
      2 *
      level.strips
        .filter(({ surfaceId }) => isWing({ id: surfaceId }))
        .reduce((sum, { chord, width }) => sum + chord ** 2 * width, 0)) /
    (level.referenceAreaM2 * level.referenceMacM);
  const turned = trim.tau * ((trim.deflectionDeg * Math.PI) / 180);
  const alpha = (maxLift - level.cl - lift * turned) / clAlpha;
  const total = cm + sectionMoment + cmAlpha * alpha + moment * turned;
  return { neutralX, forwardX: mac.x - (mac.chord * total) / maxLift };
}

const KEPT = 24;
const solved = new Map<string, ReturnType<typeof solve>>();
/** The lattice takes several milliseconds and the same airframe is asked often. */
function solveOnce(input: Case) {
  const key = JSON.stringify(input);
  const known = solved.get(key);
  if (known) return known;
  const result = solve(input);
  if (solved.size >= KEPT) solved.delete(solved.keys().next().value!);
  solved.set(key, result);
  return result;
}

/** The section a person chose, whose moment and zero-lift angle set the trim. */
function chosenSection(draft: Draft): AirfoilSection | null {
  const foil = selectedAirfoil(draft);
  return foil.isConfirmed ? foil.section : null;
}

/** The surface that trims the aircraft, moved to its limit. */
function trimOf(
  draft: Draft,
  geometry: Geometry,
  wing: Surface,
  surfaces: AeroSurfaceInput[],
  parts: Part[]
): { trim: Trim | null; name: TrimName } {
  const valueOr = (field: NumberField, blank: number) => {
    const reading = readNumber(draft, field);
    if (reading.status === "ok") return reading.value;
    return reading.status === "missing" ? blank : null;
  };
  const plane = geometry.surfaces.find(({ vertical }) => !vertical);
  if (plane) {
    const ahead = foreplaneOf([plane]);
    const behindName = ahead ? "foreplane" : "elevator";
    const name = isWing(plane) ? "front wing" : behindName;
    const pct = valueOr(ELEVATOR_CHORD_PCT, BLANK.elevatorChordPct);
    const tau = pct === null ? null : tauAtChordRatio(pct / 100);
    return {
      name,
      trim:
        pct === null || tau === null
          ? null
          : {
              surfaceId: plane.id,
              deflectionDeg:
                ahead ? ELEVATOR_DOWN_DEG : -ELEVATOR_UP_DEG,
              chordRatio: pct / 100,
              tau,
              reach: elevatorReach(draft, plane, parts),
            },
    };
  }
  const tip = wing.stations[wing.stations.length - 1].y;
  const [blankInner, blankOuter] = aileronSpan(draft, geometry, parts);
  const inner = valueOr(AILERON_INNER_PCT, blankInner);
  const outer = valueOr(AILERON_OUTER_PCT, blankOuter);
  const pct = valueOr(AILERON_CHORD_PCT, BLANK.elevonChordPct);
  const deg = valueOr(AILERON_MAX_DEFLECTION, BLANK.elevonDeg);
  const tau = pct === null ? null : tauAtChordRatio(pct / 100);
  return {
    name: "elevon",
    trim:
      inner === null ||
      outer === null ||
      outer <= inner ||
      pct === null ||
      deg === null ||
      tau === null
        ? null
        : {
            surfaceId: surfaces[0].id,
            deflectionDeg: -deg,
            chordRatio: pct / 100,
            tau,
            elevon: {
              inner: inner / 100,
              outer: outer / 100,
              chordM: sectionAt(wing, (tip * (inner + outer)) / 200).chord,
            },
          },
  };
}

/** Balance limits worked out from the airframe, with what is still missing. */
export function calculatedLimits(
  draft: Draft,
  geometry: Geometry,
  parts: Part[]
): CalculatedLimits {
  const layout = readChoice(draft, LAYOUT);
  const margin = layout === "conventional" ? MARGIN_PCT.tail : MARGIN_PCT.other;
  const open = {
    forwardMm: null,
    aftMm: null,
    marginPct: margin.pct,
    marginCite: margin.cite,
    trim: null,
  };
  const { wing, mac, spanM, liftingM2 } = geometry;
  const section = chosenSection(draft);
  const surfaces = wing
    ? surfacesOf(geometry, section?.theory.zeroLiftAlphaDeg ?? 0)
    : [];
  if (!layout)
    return {
      ...open,
      needs: [{ path: "layout", label: "Layout", need: "aircraft layout" }],
    };
  if (
    !wing ||
    !mac ||
    spanM === null ||
    liftingM2 === null ||
    (hasBody(draft) && surfaces.length < 2)
  )
    return {
      ...open,
      needs: [
        {
          path: "design",
          label: "Design",
          need: wing ? "tail, foreplane or front wing dimensions" : "wing dimensions",
        },
      ],
    };

  const { trim, name } = trimOf(draft, geometry, wing, surfaces, parts);
  const lift = readNumber(draft, MAX_LIFT);
  const maxLift = lift.status === "ok" ? lift.value : null;
  const needs: StepNeed[] = [];
  if (!section)
    needs.push({ path: "airfoil", label: "Airfoil", need: "airfoil" });
  if (!trim)
    needs.push({
      path: "controls",
      label: "Controls",
      need:
        name === "elevon"
          ? "elevon span, chord and deflection"
          : "elevator chord of at most 67.5%",
    });
  if (maxLift === null)
    needs.push({
      path: "evidence",
      label: "Evidence",
      need: "maximum lift coefficient",
    });
  const { neutralX, forwardX } = solveOnce({
    surfaces,
    areaM2: liftingM2,
    spanM,
    mac: { x: mac.x, chord: mac.chord },
    section: section && {
      alphaDeg: section.theory.zeroLiftAlphaDeg,
      moment: section.theory.momentCoefficientQuarterChord,
    },
    trim,
    maxLift,
  });
  return {
    ...open,
    aftMm: (neutralX - (margin.pct / 100) * mac.chord) * 1000,
    forwardMm: forwardX === null ? null : forwardX * 1000,
    needs,
    trim: trim && { name, deg: Math.abs(trim.deflectionDeg) },
  };
}

export interface CgRange {
  forwardMm: number | null;
  aftMm: number | null;
  /** Which sides a person entered. */
  typed: { forward: boolean; aft: boolean };
  /** An entry that is not a number. */
  invalid: boolean;
  /** The forward limit lies behind the aft one, so no position satisfies both. */
  crossed: boolean;
  calculated: CalculatedLimits;
  /** Target in percent of the mean chord and in mm, or null without one. */
  target: { pct: number; mm: number; isDefault: boolean } | null;
  macMm: number | null;
}

/** The limits in force. An entered one replaces the calculated one. */
export function cgRange(
  draft: Draft,
  geometry: Geometry,
  parts: Part[]
): CgRange {
  const calculated = calculatedLimits(draft, geometry, parts);
  const [forward, aft] = cgKeys.map((key) =>
    draft.provisional.includes(key)
      ? { status: "missing" as const }
      : readText(draft.choices[key] ?? "", coordinate)
  );
  const pick = (entry: typeof forward, own: number | null) => {
    if (entry.status === "ok") return entry.value;
    return entry.status === "missing" ? own : null;
  };
  const forwardMm = pick(forward, calculated.forwardMm);
  const aftMm = pick(aft, calculated.aftMm);
  const { mac } = geometry;
  const wanted = readNumber(draft, CG_TARGET);
  const isDefault = wanted.status === "missing";
  let pct: number | null = null;
  if (wanted.status === "ok") pct = wanted.value;
  else if (isDefault && readChoice(draft, LAYOUT) === "conventional")
    pct = DEFAULT_TARGET_PCT;
  return {
    forwardMm,
    aftMm,
    typed: { forward: forward.status === "ok", aft: aft.status === "ok" },
    invalid: forward.status === "invalid" || aft.status === "invalid",
    crossed: forwardMm !== null && aftMm !== null && forwardMm > aftMm,
    calculated,
    target:
      pct === null || !mac
        ? null
        : { pct, isDefault, mm: (mac.x + (pct / 100) * mac.chord) * 1000 },
    macMm: mac ? mac.chord * 1000 : null,
  };
}

export interface CgReading {
  status: "inside" | "outside" | "open";
  /** A few words for the drawing, such as "CG 6% too far aft". */
  label: string | null;
}

/** Room for rounding in an entered position, in mm. */
const ROUNDING_MM = 0.01;

const percent = (value: number) =>
  toText(value < 1 ? Math.max(0.1, value) : value, value < 1 ? 1 : 0);

/** Compares the launch and landing balance points with the limits in force. */
export function cgReading(
  { forwardMm, aftMm, crossed, macMm }: CgRange,
  [launchMm, landingMm]: (number | null)[]
): CgReading {
  if (launchMm === null || landingMm === null || macMm === null)
    return { status: "open", label: null };
  if (crossed) return { status: "outside", label: "No CG position works" };
  const past = [launchMm, landingMm].map((x) => {
    if (forwardMm !== null && x < forwardMm - ROUNDING_MM) return x - forwardMm;
    return aftMm !== null && x > aftMm + ROUNDING_MM ? x - aftMm : 0;
  });
  const worst = Math.abs(past[1]) > Math.abs(past[0]) ? 1 : 0;
  if (past[worst] !== 0) {
    const when = past[0] === 0 ? " at landing" : "";
    const side = past[worst] < 0 ? "forward" : "aft";
    const share = percent((Math.abs(past[worst]) / macMm) * 100);
    return {
      status: "outside",
      label: `CG ${share}% too far ${side}${when}`,
    };
  }
  return {
    status: forwardMm === null || aftMm === null ? "open" : "inside",
    label: null,
  };
}
