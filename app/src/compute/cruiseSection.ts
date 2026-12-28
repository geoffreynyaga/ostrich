import { airfoilSection } from "../domain/airfoil";
import { evaluateSection } from "./neuralfoil";

export interface CruiseSection {
  designation: string;
  /** Section drag at the cruise lift. */
  cdCruise: number;
  clMax: number;
  thicknessToChord: number;
}

/** Null when the section cannot hold the cruise lift before it stalls. */
export function cruiseSection(
  designation: string,
  flow: { reynolds: number; mach: number; cruiseCl: number }
): CruiseSection | null {
  const polar = evaluateSection({
    designation,
    reynolds: flow.reynolds,
    mach: flow.mach,
    nCrit: 9,
    alphaDeg: -6,
    endDeg: 20,
  });
  const clMax = Math.max(...polar.map(({ cl }) => cl));
  const above = polar.findIndex(({ cl }) => cl >= flow.cruiseCl);
  if (above < 1) return null;
  const low = polar[above - 1];
  const high = polar[above];
  const share = (flow.cruiseCl - low.cl) / (high.cl - low.cl);
  return {
    designation,
    cdCruise: low.cd + share * (high.cd - low.cd),
    clMax,
    thicknessToChord: airfoilSection(designation).thicknessToChord,
  };
}
