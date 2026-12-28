import {
  airfoilSection,
  CLARK_Y,
  DEFAULT_WING_AIRFOIL,
  type AirfoilSection,
} from "../../domain/airfoil";
import {
  densityKgM3,
  dynamicViscosityPaS,
  speedOfSoundMps,
} from "../../domain/atmosphere";
import { ALTITUDE_UNIT, altitudeProfile } from "./altitudeFields";
import type { Geometry } from "./designFields";
import { readNumber, type AirfoilField } from "./fields";
import { CRUISE_SPEED } from "./sizingFields";
import type { Draft } from "./study";

export { dynamicViscosityPaS, speedOfSoundMps };

export const AIRFOIL_KEY = "airfoilDesignation";

/** What the entry may hold, for people and agents writing one by hand. */
export const AIRFOIL_FORMAT =
  "clark-y, or a NACA 4- or 5-digit number such as 4412 or 23112.";

export const AIRFOIL: AirfoilField = {
  id: AIRFOIL_KEY,
  kind: "airfoil",
  step: "airfoil",
  label: "Airfoil",
  hint: "Shape of the wing section. Section thickness makes it thicker or thinner and keeps its camber. The tailplane, foreplane and fin use a symmetric NACA 0012 section (12% thickness).",
};

export interface AirfoilPreset {
  designation: string;
  note: string;
}

export const UAV_AIRFOIL_PRESETS: readonly AirfoilPreset[] = [
  { designation: CLARK_Y, note: "Flat underneath, easy to build" },
  { designation: "4412", note: "Higher lift conventional wing" },
  { designation: "2412", note: "General conventional wing" },
  { designation: "23012", note: "Low pitching moment" },
  { designation: "23112", note: "Reflexed, for flying wing or BWB" },
  { designation: "0012", note: "Symmetric baseline" },
];

export interface SelectedAirfoil {
  /** The section entered, or null when no such section is known. */
  section: AirfoilSection | null;
  designation: string;
  /** Nothing has been entered, so this is the section wings start with. */
  isDefault: boolean;
  /** Entered by a person and usable, so results may rely on it. */
  isConfirmed: boolean;
  error: string | null;
}

/** The section entered for the wing, or the Clark Y when there is none. */
export function selectedAirfoil(draft: Draft): SelectedAirfoil {
  const entered = draft.choices[AIRFOIL_KEY]?.trim() ?? "";
  const isDefault = entered === "";
  try {
    const section = airfoilSection(isDefault ? DEFAULT_WING_AIRFOIL : entered);
    return {
      section,
      designation: section.designation,
      isDefault,
      isConfirmed: !isDefault && !draft.provisional.includes(AIRFOIL_KEY),
      error: null,
    };
  } catch (err) {
    return {
      section: null,
      designation: entered,
      isDefault,
      isConfirmed: false,
      error: err instanceof Error ? err.message : "Unsupported airfoil.",
    };
  }
}

/** The section to draw the wing with, whether or not it has been confirmed. */
export const wingAirfoil = (draft: Draft): string =>
  selectedAirfoil(draft).section?.designation ?? DEFAULT_WING_AIRFOIL;

/** What has to be done before the airfoil can be relied on, or null. */
export function airfoilProblem(draft: Draft): string | null {
  const { isDefault, isConfirmed, error } = selectedAirfoil(draft);
  if (isDefault) return "Choose an airfoil.";
  return error ?? (isConfirmed ? null : "Confirm or replace this airfoil.");
}

export interface WingReynolds {
  altitudeM: number;
  speedMps: number;
  mach: number;
  rootRe: number;
  macRe: number;
  tipRe: number;
  lowReWarning: boolean;
}

/** Wing Reynolds numbers at root, MAC, and tip at the study's cruise speed and altitude. */
export function wingReynolds(
  draft: Draft,
  geometry: Geometry
): WingReynolds | null {
  if (!geometry.wing || !geometry.mac) return null;
  const speed = readNumber(draft, CRUISE_SPEED);
  if (speed.status !== "ok") return null;
  const { elevationM, phases, conflicts } = altitudeProfile(draft);
  // Never treat an unresolved altitude as sea level or clamp it into the model.
  if (
    elevationM === null ||
    !phases.length ||
    conflicts.length ||
    draft.provisional.includes(ALTITUDE_UNIT.id)
  )
    return null;
  let highest = 0;
  for (const phase of phases) {
    if (phase.heightM === null) return null;
    highest = Math.max(highest, phase.heightM);
  }
  const altM = elevationM + highest;
  if (altM < 0 || altM > 11000) return null;
  const speedMps = speed.value / 3.6;
  const rho = densityKgM3(altM);
  const mu = dynamicViscosityPaS(altM);
  const reAt = (chordM: number) => (rho * speedMps * chordM) / mu;
  const rootChord = geometry.wing.stations[0].chord;
  const tipChord =
    geometry.wing.stations[geometry.wing.stations.length - 1].chord;
  const rootRe = reAt(rootChord);
  const macRe = reAt(geometry.mac.chord);
  const tipRe = reAt(tipChord);
  return {
    altitudeM: altM,
    speedMps,
    mach: speedMps / speedOfSoundMps(altM),
    rootRe,
    macRe,
    tipRe,
    lowReWarning: tipRe < 200_000,
  };
}
