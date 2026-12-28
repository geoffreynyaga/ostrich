import { airfoilSection } from "../../domain/airfoil";
import { selectedAirfoil } from "./airfoil";
import type { Geometry, Surface } from "./designFields";
import { sectionLoop, SMOOTH_SECTION, TAIL_AIRFOIL } from "./section";
import type { Draft } from "./study";

export interface ExportedAirfoil {
  name: string;
  designation?: string;
  source: string;
  /** Thickness-to-chord ratio drawn on this surface. */
  thickness: number;
  /** Published thickness-to-chord ratio of the section before scaling. */
  ownThickness?: number;
  /** True when a user chose and confirmed this airfoil. */
  chosen: boolean;
  /** True when this surface uses the default section rather than a chosen one. */
  default: boolean;
  /** Outline as [x, z] fractions of chord, upper surface then lower. */
  coordinates: [number, number][];
}

function surfaceAirfoil(
  surface: Surface,
  thickness: number,
  chosen: boolean,
  isDefault: boolean
): ExportedAirfoil {
  const section = airfoilSection(surface.airfoil);
  const symmetricTail =
    surface.id !== "wing" && surface.airfoil === TAIL_AIRFOIL;
  return {
    name: symmetricTail ? "Symmetric NACA 4-digit" : section.name,
    ...(symmetricTail ? {} : { designation: section.designation }),
    source: section.source,
    thickness,
    ...(symmetricTail ? {} : { ownThickness: section.thicknessToChord }),
    chosen,
    default: isDefault,
    coordinates: sectionLoop(surface.airfoil, thickness, SMOOTH_SECTION),
  };
}

/** Exported airfoil records for the wing and any tailplane, foreplane or fin. */
export function studyAirfoils(
  draft: Draft,
  geometry: Geometry
): Record<string, ExportedAirfoil> | null {
  const { wing, surfaces, thickness } = geometry;
  if (!wing || thickness === null) return null;
  const { isDefault, isConfirmed } = selectedAirfoil(draft);
  const airfoils: Record<string, ExportedAirfoil> = {
    wing: surfaceAirfoil(wing, thickness, isConfirmed, isDefault),
  };
  for (const surface of surfaces) {
    airfoils[surface.id] = surfaceAirfoil(surface, thickness, false, true);
  }
  return airfoils;
}
