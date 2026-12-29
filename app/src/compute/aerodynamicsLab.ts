/**
 * Vortex lattice shared by the drone and aviation aerodynamics pages. The
 * method is that of `drones/model/vortexLattice.ts`, with twist, camber,
 * tail surfaces, panel loads, stability derivatives and a second wing.
 */

import {
  aerodynamicsLabRequestSchema,
  type AerodynamicsLabRequest,
  type AerodynamicsLabResult,
  type AeroPoint,
  type AeroStation,
  type ControlSurfaceInput,
  type ParsedAerodynamicsLabRequest,
  type ResolvedAeroSurface,
  type VerticalTailInput,
  type VlmComparisonDelta,
  type VlmPanelOutput,
  type VlmSolution,
  type VlmSpanStrip,
  type VlmStabilityDerivatives,
  type VlmWakeLine,
  type WingComparisonInput,
} from "../api/aerodynamicsLab";
import { densityKgM3 as standardDensityKgM3 } from "../domain/atmosphere";

const DEG_TO_RAD = Math.PI / 180;
const MIRROR = ([x, y, z]: AeroPoint): AeroPoint => [x, -y, z];

const cross = (a: AeroPoint, b: AeroPoint): AeroPoint => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

interface InternalPanel {
  strip: number;
  surfaceIndex: number;
  chordIndex: number;
  a: AeroPoint;
  b: AeroPoint;
  control: AeroPoint;
  corners: [AeroPoint, AeroPoint, AeroPoint, AeroPoint];
  tilt: number;
  alphaEffRad: number;
  panelChord: number;
}

interface InternalStrip {
  surfaceId: string;
  role: ResolvedAeroSurface["role"];
  y: number;
  z: number;
  x: number;
  chord: number;
  width: number;
  inner: number;
  outer: number;
  zInner: number;
  zOuter: number;
  tilt: number;
  sweepQuarterRad: number;
}

/** Flow induced at `p` by a unit-strength bound vortex segment from `a` to `b`. */
function boundFlow(p: AeroPoint, a: AeroPoint, b: AeroPoint): AeroPoint {
  const r1x = p[0] - a[0];
  const r1y = p[1] - a[1];
  const r1z = p[2] - a[2];
  const r2x = p[0] - b[0];
  const r2y = p[1] - b[1];
  const r2z = p[2] - b[2];
  const cx = r1y * r2z - r1z * r2y;
  const cy = r1z * r2x - r1x * r2z;
  const cz = r1x * r2y - r1y * r2x;
  const square = cx * cx + cy * cy + cz * cz;
  if (square < 1e-14) return [0, 0, 0];
  const n1 = Math.hypot(r1x, r1y, r1z);
  const n2 = Math.hypot(r2x, r2y, r2z);
  if (n1 < 1e-12 || n2 < 1e-12) return [0, 0, 0];
  const along =
    (b[0] - a[0]) * (r1x / n1 - r2x / n2) +
    (b[1] - a[1]) * (r1y / n1 - r2y / n2) +
    (b[2] - a[2]) * (r1z / n1 - r2z / n2);
  const scale = along / (4 * Math.PI * square);
  return [cx * scale, cy * scale, cz * scale];
}

/** Flow induced at `p` by a unit-strength semi-infinite trailing vortex starting at `q` along +x. */
function trailingFlow(p: AeroPoint, q: AeroPoint): AeroPoint {
  const x = p[0] - q[0];
  const y = p[1] - q[1];
  const z = p[2] - q[2];
  const across = y * y + z * z;
  if (across < 1e-14) return [0, 0, 0];
  const size = (1 + x / Math.hypot(x, y, z)) / (4 * Math.PI * across);
  return [0, -z * size, y * size];
}

/** Flow induced at `p` by a unit horseshoe vortex with bound segment a -> b. */
function horseshoe(p: AeroPoint, a: AeroPoint, b: AeroPoint): AeroPoint {
  const bound = boundFlow(p, a, b);
  const left = trailingFlow(p, a);
  const right = trailingFlow(p, b);
  return [
    bound[0] + right[0] - left[0],
    bound[1] + right[1] - left[1],
    bound[2] + right[2] - left[2],
  ];
}

/** Solves A · X = B for multiple right-hand side columns via Gaussian elimination with partial pivoting. */
function solveMultipleRhs(
  matrix: Float64Array[],
  rhsColumns: Float64Array[]
): Float64Array[] {
  const size = matrix.length;
  const numRhs = rhsColumns.length;
  const rows = matrix.map((row) => new Float64Array(row));
  const rhs = rhsColumns.map((col) => new Float64Array(col));

  for (let pivot = 0; pivot < size; pivot++) {
    let best = pivot;
    let bestVal = Math.abs(rows[pivot][pivot]);
    for (let row = pivot + 1; row < size; row++) {
      const candidate = Math.abs(rows[row][pivot]);
      if (candidate > bestVal) {
        bestVal = candidate;
        best = row;
      }
    }
    if (best !== pivot) {
      [rows[pivot], rows[best]] = [rows[best], rows[pivot]];
      for (let c = 0; c < numRhs; c++) {
        const tmp = rhs[c][pivot];
        rhs[c][pivot] = rhs[c][best];
        rhs[c][best] = tmp;
      }
    }
    const diag = rows[pivot][pivot];
    if (Math.abs(diag) < 1e-14)
      throw new Error("These surfaces overlap, so the lift has no solution.");
    for (let row = pivot + 1; row < size; row++) {
      const factor = rows[row][pivot] / diag;
      if (factor === 0) continue;
      for (let at = pivot; at < size; at++) {
        rows[row][at] -= factor * rows[pivot][at];
      }
      for (let c = 0; c < numRhs; c++) {
        rhs[c][row] -= factor * rhs[c][pivot];
      }
    }
  }

  for (let row = size - 1; row >= 0; row--) {
    const diag = rows[row][row];
    for (let c = 0; c < numRhs; c++) {
      let sum = rhs[c][row];
      for (let at = row + 1; at < size; at++) {
        sum -= rows[row][at] * rhs[c][at];
      }
      rhs[c][row] = sum / diag;
    }
  }

  return rhs;
}

/** Leading edge and chord of a surface at spanwise distance `y`. */
function sectionAt(stations: AeroStation[], y: number) {
  let index = stations.findIndex((station) => station.y >= y - 1e-9);
  if (index <= 0) index = 1;
  if (index >= stations.length) index = stations.length - 1;
  const a = stations[index - 1];
  const b = stations[index];
  const span = b.y - a.y;
  const share = span > 1e-12 ? (y - a.y) / span : 0;
  return {
    x: a.x + share * (b.x - a.x),
    chord: a.chord + share * (b.chord - a.chord),
  };
}

/** Dihedral in degrees of the panel that ends at station `index`. */
const panelDihedral = (
  { stations, dihedralDeg }: ResolvedAeroSurface,
  index: number
): number => stations[index].dihedralDeg ?? dihedralDeg;

/** Dihedral at `y` in radians, and the height above the root there. */
function riseAt(surface: ResolvedAeroSurface, y: number) {
  const { stations } = surface;
  let z = 0;
  let tilt = 0;
  for (let i = 1; i < stations.length; i++) {
    const last = i === stations.length - 1;
    const inside = last || y <= stations[i].y + 1e-9;
    const from = stations[i - 1].y;
    tilt = panelDihedral(surface, i) * DEG_TO_RAD;
    z += ((inside ? y : stations[i].y) - from) * Math.tan(tilt);
    if (inside) break;
  }
  return { z, tilt };
}

/** Adds `delta`, up to 45 degrees or the angle the panel already has. */
const tilted = (dihedralDeg: number, delta: number): number => {
  const reach = Math.max(45, Math.abs(dihedralDeg));
  return Math.max(-reach, Math.min(reach, dihedralDeg + delta));
};

const tiltedStation = ({ dihedralDeg }: AeroStation, delta: number) =>
  dihedralDeg === undefined ? {} : { dihedralDeg: tilted(dihedralDeg, delta) };

/** Planform area of one half of a surface (m²). */
function halfSurfaceArea(stations: AeroStation[]): number {
  let area = 0;
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1];
    const b = stations[i];
    area += 0.5 * (a.chord + b.chord) * (b.y - a.y);
  }
  return area;
}

/** Mean aerodynamic chord and its leading-edge x station for a surface. */
export function surfaceMac(stations: AeroStation[]): {
  chord: number;
  x: number;
} {
  let areaSum = 0;
  let chordMoment = 0;
  let xMoment = 0;
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1];
    const b = stations[i];
    const dy = b.y - a.y;
    const c0 = a.chord;
    const c1 = b.chord;
    const segArea = 0.5 * (c0 + c1) * dy;
    const lambda = c0 > 0 ? c1 / c0 : 1;
    const segMac =
      (2 / 3) * c0 * ((1 + lambda + lambda * lambda) / (1 + lambda));
    const yLocal = (dy / 3) * ((1 + 2 * lambda) / (1 + lambda));
    const segX = a.x + (dy > 1e-12 ? (yLocal / dy) * (b.x - a.x) : 0);
    areaSum += segArea;
    chordMoment += segMac * segArea;
    xMoment += segX * segArea;
  }
  return { chord: chordMoment / areaSum, x: xMoment / areaSum };
}

/** Applies interactive sweep delta, dihedral delta, twist, and zero-lift AoA to the main wing. */
function applyWingAdjustments(
  surfaces: ResolvedAeroSurface[],
  {
    twistDeg,
    sweepDeltaDeg,
    dihedralDeltaDeg,
    zeroLiftAlphaDeg,
  }: {
    twistDeg: number;
    sweepDeltaDeg: number;
    dihedralDeltaDeg: number;
    zeroLiftAlphaDeg: number;
  }
): ResolvedAeroSurface[] {
  const wingIndex = surfaces.findIndex((s) => s.role === "wing");
  const primaryIndex = wingIndex >= 0 ? wingIndex : 0;

  return surfaces.map((surface, idx) => {
    if (idx !== primaryIndex) return surface;
    const adjustedStations: AeroStation[] = [surface.stations[0]];
    for (let i = 1; i < surface.stations.length; i++) {
      const prevOrig = surface.stations[i - 1];
      const currOrig = surface.stations[i];
      const prevNew = adjustedStations[i - 1];
      const dy = currOrig.y - prevOrig.y;
      const baseSweepRad = Math.atan2(currOrig.x - prevOrig.x, dy);
      const newSweepRad = Math.max(
        -75 * DEG_TO_RAD,
        Math.min(75 * DEG_TO_RAD, baseSweepRad + sweepDeltaDeg * DEG_TO_RAD)
      );
      adjustedStations.push({
        y: currOrig.y,
        x: prevNew.x + dy * Math.tan(newSweepRad),
        chord: currOrig.chord,
        ...tiltedStation(currOrig, dihedralDeltaDeg),
      });
    }
    const dihedralDeg = tilted(surface.dihedralDeg, dihedralDeltaDeg);
    return {
      ...surface,
      stations: adjustedStations,
      dihedralDeg,
      twistDeg: surface.twistDeg + twistDeg,
      zeroLiftAlphaDeg: surface.zeroLiftAlphaDeg + zeroLiftAlphaDeg,
    };
  });
}

/** Builds a modified comparison surface list while holding reference wing area fixed when AR or taper changes. */
export function buildComparisonSurfaces(
  baseSurfaces: ResolvedAeroSurface[],
  comparison: WingComparisonInput
): ResolvedAeroSurface[] {
  const wingIndex = baseSurfaces.findIndex((s) => s.role === "wing");
  const primaryIndex = wingIndex >= 0 ? wingIndex : 0;
  const arScale = comparison.aspectRatioScale ?? 1;
  const spanScale = Math.sqrt(arScale);
  const chordScale = 1 / spanScale;

  return baseSurfaces.map((surface, idx) => {
    if (idx !== primaryIndex) return surface;
    const origHalfArea = halfSurfaceArea(surface.stations);
    const origTipY = surface.stations[surface.stations.length - 1].y;
    const newTipY = origTipY * spanScale;

    let stations: AeroStation[];
    if (comparison.taperRatioOverride !== undefined) {
      const lambda = comparison.taperRatioOverride;
      const meanC = origHalfArea / newTipY;
      const rootChord = (2 * meanC) / (1 + lambda);
      const tipChord = rootChord * lambda;
      const baseRoot = surface.stations[0];
      const baseTip = surface.stations[surface.stations.length - 1];
      const baseSweepRad = Math.atan2(baseTip.x - baseRoot.x, origTipY);
      const newSweepRad = Math.max(
        -75 * DEG_TO_RAD,
        Math.min(
          75 * DEG_TO_RAD,
          baseSweepRad + (comparison.sweepDeltaDeg ?? 0) * DEG_TO_RAD
        )
      );
      stations = [
        { y: 0, x: baseRoot.x, chord: rootChord },
        {
          y: newTipY,
          x: baseRoot.x + newTipY * Math.tan(newSweepRad),
          chord: tipChord,
        },
      ];
    } else {
      stations = [
        {
          y: surface.stations[0].y * spanScale,
          x: surface.stations[0].x,
          chord: surface.stations[0].chord * chordScale,
        },
      ];
      for (let i = 1; i < surface.stations.length; i++) {
        const prevOrig = surface.stations[i - 1];
        const currOrig = surface.stations[i];
        const prevNew = stations[i - 1];
        const dyOrig = currOrig.y - prevOrig.y;
        const dyNew = dyOrig * spanScale;
        const baseSweepRad = Math.atan2(currOrig.x - prevOrig.x, dyOrig);
        const newSweepRad = Math.max(
          -75 * DEG_TO_RAD,
          Math.min(
            75 * DEG_TO_RAD,
            baseSweepRad + (comparison.sweepDeltaDeg ?? 0) * DEG_TO_RAD
          )
        );
        stations.push({
          y: currOrig.y * spanScale,
          x: prevNew.x + dyNew * Math.tan(newSweepRad),
          chord: currOrig.chord * chordScale,
          ...tiltedStation(currOrig, comparison.dihedralDeltaDeg ?? 0),
        });
      }
    }

    // One straight panel replaces the breaks, up to the same tip height.
    const base =
      comparison.taperRatioOverride === undefined
        ? surface.dihedralDeg
        : Math.atan(riseAt(surface, origTipY).z / origTipY) / DEG_TO_RAD;
    const dihedralDeg = tilted(base, comparison.dihedralDeltaDeg ?? 0);
    return {
      ...surface,
      stations,
      dihedralDeg,
      twistDeg: surface.twistDeg + (comparison.twistDeltaDeg ?? 0),
      zeroLiftAlphaDeg:
        comparison.zeroLiftAlphaDeg !== undefined
          ? comparison.zeroLiftAlphaDeg
          : surface.zeroLiftAlphaDeg,
    };
  });
}

/** Computes Trefftz-plane half-wing induced drag integral for a given strip circulation vector. */
function trefftzDragHalf(
  strips: InternalStrip[],
  vortex: Float64Array
): number {
  let drag = 0;
  for (let i = 0; i < strips.length; i++) {
    const strip = strips[i];
    const cosTilt = Math.cos(strip.tilt);
    const sinTilt = Math.sin(strip.tilt);
    let down = 0;
    for (let at = 0; at < strips.length; at++) {
      const other = strips[at];
      const gamma = vortex[at];
      if (gamma === 0) continue;
      for (const [sign, edge, zEdge] of [
        [1, other.outer, other.zOuter],
        [-1, other.inner, other.zInner],
      ] as const) {
        for (const side of [1, -1] as const) {
          const dy = strip.y - side * edge;
          const dz = strip.z - zEdge;
          const across = dy * dy + dz * dz;
          if (across < 1e-14) continue;
          const size = (side * sign * gamma) / (2 * Math.PI * across);
          down -= size * (dy * cosTilt + dz * sinTilt);
        }
      }
    }
    drag += vortex[i] * down * (strip.width / cosTilt);
  }
  return drag;
}

/** Core single-configuration extended VLM solver. */
function solveConfiguration(
  surfaces: ResolvedAeroSurface[],
  options: {
    alphaDeg: number;
    airspeedMps: number;
    altitudeM: number;
    densityKgM3?: number;
    spanwisePanels: number;
    chordwisePanels: number;
    spacing: "cosine" | "uniform";
    referenceAreaM2?: number;
    referenceSpanM?: number;
    referenceMacM?: number;
    cgX?: number;
    cgZ?: number;
    wakeLengthSpans: number;
    verticalTail?: VerticalTailInput;
    controlSurface?: ControlSurfaceInput;
  }
): VlmSolution {
  const wingSurface =
    surfaces.find((s) => s.role === "wing") ?? surfaces[0];
  const tipOf = (s: ResolvedAeroSurface) =>
    s.stations[s.stations.length - 1].y;
  const maxTip = Math.max(...surfaces.map(tipOf));

  // Shared cuts keep the wake of one surface between the points of another.
  const ends = [
    ...new Set(surfaces.flatMap(({ stations }) => stations.map(({ y }) => y))),
  ].sort((a, b) => a - b);

  const edges: number[] = [ends[0] ?? 0];
  const controls: number[] = [];

  if (options.spacing === "cosine") {
    for (let index = 0; index < ends.length - 1; index++) {
      const start = ends[index];
      const end = ends[index + 1];
      if (end - start <= 1e-12) continue;
      const count = Math.max(
        1,
        Math.round(((end - start) / maxTip) * options.spanwisePanels)
      );
      if (edges.length === 1) {
        for (let i = 0; i < count; i++) {
          const edge = ((i + 1) * (Math.PI / 2)) / count;
          const mid = ((i + 0.5) * (Math.PI / 2)) / count;
          edges.push(
            i === count - 1 ? end : start + (end - start) * Math.sin(edge)
          );
          controls.push(start + (end - start) * Math.sin(mid));
        }
      } else {
        const centre = (start + end) / 2;
        const half = (end - start) / 2;
        for (let i = 0; i < count; i++) {
          const edge = ((i + 1) * Math.PI) / count;
          const mid = ((i + 0.5) * Math.PI) / count;
          edges.push(i === count - 1 ? end : centre - half * Math.cos(edge));
          controls.push(centre - half * Math.cos(mid));
        }
      }
    }
  } else {
    const target = tipOf(wingSurface) / options.spanwisePanels;
    for (let index = 0; index < ends.length - 1; index++) {
      const start = ends[index];
      const end = ends[index + 1];
      if (end - start <= 1e-12) continue;
      const count = Math.max(1, Math.round((end - start) / target));
      for (let i = 0; i < count; i++) {
        const inner = start + (i * (end - start)) / count;
        const outer =
          i === count - 1 ? end : start + ((i + 1) * (end - start)) / count;
        edges.push(outer);
        controls.push((inner + outer) / 2);
      }
    }
  }

  const wingMac = surfaceMac(wingSurface.stations);
  const computedWingArea = 2 * halfSurfaceArea(wingSurface.stations);
  const computedLiftingArea = surfaces
    .filter((s) => s.role === "wing" || s.role === "foreplane")
    .reduce((sum, s) => sum + 2 * halfSurfaceArea(s.stations), 0);
  const referenceAreaM2 =
    options.referenceAreaM2 ??
    (computedLiftingArea > 0 ? computedLiftingArea : computedWingArea);
  const referenceSpanM = options.referenceSpanM ?? 2 * tipOf(wingSurface);
  const referenceMacM = options.referenceMacM ?? wingMac.chord;
  const aspectRatio = (referenceSpanM * referenceSpanM) / referenceAreaM2;
  const referenceX = options.cgX ?? wingMac.x + 0.25 * referenceMacM;
  const referenceZ = options.cgZ ?? wingSurface.rootZ;

  const strips: InternalStrip[] = [];
  const panels: InternalPanel[] = [];

  surfaces.forEach((surface, surfaceIndex) => {
    const tipY = tipOf(surface);
    const heightAt = (y: number) => surface.rootZ + riseAt(surface, y).z;

    for (let i = 1; i < edges.length; i++) {
      const inner = edges[i - 1];
      const outer = edges[i];
      if (outer > tipY + 1e-9) break;
      // Two halves that do not meet have nothing between them.
      if (outer <= surface.stations[0].y + 1e-9) continue;
      const y = controls[i - 1];
      const { tilt } = riseAt(surface, y);
      const sec = sectionAt(surface.stations, y);
      const innerSec = sectionAt(surface.stations, inner);
      const outerSec = sectionAt(surface.stations, outer);
      const qxInner = innerSec.x + 0.25 * innerSec.chord;
      const qxOuter = outerSec.x + 0.25 * outerSec.chord;
      const sweepQuarterRad = Math.atan2(qxOuter - qxInner, outer - inner);

      const stripIndex = strips.length;
      strips.push({
        surfaceId: surface.id,
        role: surface.role,
        y,
        z: heightAt(y),
        x: sec.x,
        chord: sec.chord,
        width: outer - inner,
        inner,
        outer,
        zInner: heightAt(inner),
        zOuter: heightAt(outer),
        tilt,
        sweepQuarterRad,
      });

      const localTwistDeg = tipY > 1e-12 ? (y / tipY) * surface.twistDeg : 0;
      const alphaEffRad =
        (options.alphaDeg +
          surface.incidenceDeg +
          localTwistDeg -
          surface.zeroLiftAlphaDeg) *
        DEG_TO_RAD;

      const at = (out: number, share: number): AeroPoint => {
        const s = sectionAt(surface.stations, out);
        return [s.x + share * s.chord, out, heightAt(out)];
      };

      const nc = options.chordwisePanels;
      for (let j = 0; j < nc; j++) {
        const f0 = j / nc;
        const f1 = (j + 1) / nc;
        const fBound = (j + 0.25) / nc;
        const fCtrl = (j + 0.75) / nc;
        panels.push({
          strip: stripIndex,
          surfaceIndex,
          chordIndex: j,
          a: at(inner, fBound),
          b: at(outer, fBound),
          control: at(y, fCtrl),
          corners: [at(inner, f0), at(outer, f0), at(outer, f1), at(inner, f1)],
          tilt,
          alphaEffRad,
          panelChord: sec.chord / nc,
        });
      }
    }
  });

  /** Flow through each panel, with the left half equal (1) or opposite (-1). */
  const influence = (symmetry: 1 | -1) =>
    panels.map(({ control, tilt }) => {
      const sinTilt = Math.sin(tilt);
      const cosTilt = Math.cos(tilt);
      return Float64Array.from(panels, ({ a, b }) => {
        const right = horseshoe(control, a, b);
        const left = horseshoe(control, MIRROR(b), MIRROR(a));
        return (
          -sinTilt * (right[1] + symmetry * left[1]) +
          cosTilt * (right[2] + symmetry * left[2])
        );
      });
    });

  const rhsCurrent = Float64Array.from(
    panels,
    ({ alphaEffRad, tilt }) => -alphaEffRad * Math.cos(tilt)
  );
  const rhsUnitAlpha = Float64Array.from(panels, ({ tilt }) => -Math.cos(tilt));
  // Pitch rate as q · MAC / 2V, which turns distance aft into angle of attack.
  const rhsPitchRate = Float64Array.from(panels, ({ control, tilt }) => {
    const lever = (2 * (control[0] - referenceX)) / referenceMacM;
    return -lever * Math.cos(tilt);
  });

  /** Turns only the chosen strips by one radian. */
  const rhsIncidence = (turned: (panel: InternalPanel) => boolean) =>
    Float64Array.from(panels, (panel) =>
      turned(panel) ? -Math.cos(panel.tilt) : 0
    );
  const control = options.controlSurface;
  const controlIndex = control
    ? surfaces.findIndex(({ id }) => id === control.surfaceId)
    : -1;
  if (control && controlIndex < 0)
    throw new Error("The elevator is on a surface this aircraft does not have.");

  const [gammaCurrent, gammaUnit, gammaPitch, gammaTail, gammaControl] =
    solveMultipleRhs(influence(1), [
      rhsCurrent,
      rhsUnitAlpha,
      rhsPitchRate,
      rhsIncidence(({ strip }) => strips[strip].role === "tail"),
      rhsIncidence(
        ({ strip, surfaceIndex }) =>
          control !== undefined &&
          surfaceIndex === controlIndex &&
          strips[strip].y <= control.spanFraction * tipOf(surfaces[controlIndex])
      ),
    ]);

  let halfLift = 0;
  let halfLiftUnit = 0;
  let halfMomentUnit = 0;
  let halfLiftPitch = 0;
  let halfMomentPitch = 0;

  const stripVortex = new Float64Array(strips.length);
  const stripVortexUnit = new Float64Array(strips.length);

  for (let i = 0; i < panels.length; i++) {
    const panel = panels[i];
    const { width } = strips[panel.strip];
    const xBound = 0.5 * (panel.a[0] + panel.b[0]);

    const gCur = gammaCurrent[i];
    const gUnit = gammaUnit[i];
    const gPitch = gammaPitch[i];

    stripVortex[panel.strip] += gCur;
    stripVortexUnit[panel.strip] += gUnit;

    halfLift += gCur * width;
    halfLiftUnit += gUnit * width;
    halfMomentUnit += gUnit * width * xBound;

    halfLiftPitch += gPitch * width;
    // Nose-up pitching moment is negative for lift aft of referenceX.
    halfMomentPitch -= gPitch * width * (xBound - referenceX);
  }

  const cl = (4 * halfLift) / referenceAreaM2;
  const liftSlopePerRad = (4 * halfLiftUnit) / referenceAreaM2;
  const neutralX =
    Math.abs(halfLiftUnit) > 1e-12
      ? halfMomentUnit / halfLiftUnit
      : wingMac.x + 0.25 * referenceMacM;

  const halfDrag = trefftzDragHalf(strips, stripVortex);
  const cdi = Math.max(0, (2 * halfDrag) / referenceAreaM2);

  const halfDragUnit = trefftzDragHalf(strips, stripVortexUnit);
  const cdiUnit = Math.max(1e-12, (2 * halfDragUnit) / referenceAreaM2);
  const unitSpanEfficiency =
    (liftSlopePerRad * liftSlopePerRad) / (Math.PI * aspectRatio * cdiUnit);

  let spanEfficiency: number;
  if (Math.abs(cl) > 1e-5 && cdi > 1e-10) {
    spanEfficiency = (cl * cl) / (Math.PI * aspectRatio * cdi);
  } else if (cdi <= 1e-10) {
    spanEfficiency = unitSpanEfficiency;
  } else {
    spanEfficiency = 0;
  }

  const densityKgM3 =
    options.densityKgM3 ?? standardDensityKgM3(options.altitudeM);
  const dynamicPressurePa = 0.5 * densityKgM3 * options.airspeedMps ** 2;
  const liftN = dynamicPressurePa * referenceAreaM2 * cl;
  const inducedDragN = dynamicPressurePa * referenceAreaM2 * cdi;
  const liftToInducedDrag = cdi > 1e-10 ? cl / cdi : 0;

  let mainWingLiftN = 0;
  for (let i = 0; i < strips.length; i++) {
    if (strips[i].role === "wing") {
      mainWingLiftN += 2 * (2 * dynamicPressurePa * stripVortex[i]) * strips[i].width;
    }
  }
  const wingHalfSpan = tipOf(wingSurface);

  let rootBendingNm = 0;
  const stripOutputs: VlmSpanStrip[] = strips.map((strip, i) => {
    const clChord = 2 * stripVortex[i];
    const localCl = strip.chord > 1e-12 ? clChord / strip.chord : 0;
    const newtonsPerMetre = dynamicPressurePa * clChord;
    if (strip.role === "wing") {
      rootBendingNm += newtonsPerMetre * strip.y * strip.width;
    }
    const eta =
      strip.role === "wing" && wingHalfSpan > 1e-12
        ? Math.min(1, strip.y / wingHalfSpan)
        : 1;
    const ellipticalNewtonsPerMetre =
      strip.role === "wing" && wingHalfSpan > 1e-12
        ? ((2 * mainWingLiftN) / (Math.PI * wingHalfSpan)) *
          Math.sqrt(Math.max(0, 1 - eta * eta))
        : 0;

    return {
      surfaceId: strip.surfaceId,
      y: strip.y,
      z: strip.z,
      x: strip.x,
      chord: strip.chord,
      width: strip.width,
      cl: localCl,
      clChord,
      newtonsPerMetre,
      ellipticalNewtonsPerMetre,
    };
  });

  const rawPanelCls = panels.map((panel, i) =>
    panel.panelChord > 1e-12 ? (2 * gammaCurrent[i]) / panel.panelChord : 0
  );
  let minPanelCl = Infinity;
  let maxPanelCl = -Infinity;
  for (const val of rawPanelCls) {
    if (val < minPanelCl) minPanelCl = val;
    if (val > maxPanelCl) maxPanelCl = val;
  }
  if (!Number.isFinite(minPanelCl)) minPanelCl = 0;
  if (!Number.isFinite(maxPanelCl)) maxPanelCl = 0;
  const clSpan = maxPanelCl - minPanelCl;

  const panelOutputs: VlmPanelOutput[] = [];
  for (let i = 0; i < panels.length; i++) {
    const panel = panels[i];
    const strip = strips[panel.strip];
    const localCl = rawPanelCls[i];
    const circulation = gammaCurrent[i] * options.airspeedMps;
    let normalizedLoading = 0;
    if (clSpan > 1e-6) {
      normalizedLoading = Math.max(
        0,
        Math.min(1, (localCl - minPanelCl) / clSpan)
      );
    } else if (Math.abs(localCl) > 1e-6) {
      normalizedLoading = 0.5;
    }

    panelOutputs.push({
      id: `${strip.surfaceId}-R-${panel.strip}-${panel.chordIndex}`,
      surfaceId: strip.surfaceId,
      side: "right",
      stripIndex: panel.strip,
      chordIndex: panel.chordIndex,
      corners: panel.corners,
      boundVortex: [panel.a, panel.b],
      controlPoint: panel.control,
      circulation,
      cl: localCl,
      normalizedLoading,
    });

    const mirroredCorners: [AeroPoint, AeroPoint, AeroPoint, AeroPoint] = [
      MIRROR(panel.corners[0]),
      MIRROR(panel.corners[1]),
      MIRROR(panel.corners[2]),
      MIRROR(panel.corners[3]),
    ];
    panelOutputs.push({
      id: `${strip.surfaceId}-L-${panel.strip}-${panel.chordIndex}`,
      surfaceId: strip.surfaceId,
      side: "left",
      stripIndex: panel.strip,
      chordIndex: panel.chordIndex,
      corners: mirroredCorners,
      boundVortex: [MIRROR(panel.a), MIRROR(panel.b)],
      controlPoint: MIRROR(panel.control),
      circulation,
      cl: localCl,
      normalizedLoading,
    });
  }

  const wakeLengthM = options.wakeLengthSpans * referenceSpanM;
  const wakeLines: VlmWakeLine[] = [];

  surfaces.forEach((surface) => {
    const surfaceStrips = strips
      .map((s, idx) => ({ s, idx }))
      .filter(({ s }) => s.surfaceId === surface.id);
    if (surfaceStrips.length === 0) return;

    const tipY = tipOf(surface);
    const heightAt = (y: number) => surface.rootZ + riseAt(surface, y).z;

    // Draw about ten lines on each side, so a fine mesh stays readable.
    const stride = Math.max(1, Math.floor(surfaceStrips.length / 10));
    const emittedEdges = new Set<number>();

    surfaceStrips.forEach(({ s, idx }, localIdx) => {
      const isLast = localIdx === surfaceStrips.length - 1;
      const shouldEmitOuter =
        isLast || localIdx % stride === 0 || Math.abs(s.outer - tipY) < 1e-6;
      if (!shouldEmitOuter) return;

      const edgeY = s.outer;
      const key = Math.round(edgeY * 1e5);
      if (emittedEdges.has(key)) return;
      emittedEdges.add(key);

      const nextIdx =
        localIdx + 1 < surfaceStrips.length
          ? surfaceStrips[localIdx + 1].idx
          : -1;
      const gammaDiff =
        stripVortex[idx] - (nextIdx >= 0 ? stripVortex[nextIdx] : 0);
      const sec = sectionAt(surface.stations, edgeY);
      const startX = sec.x + sec.chord;
      const startZ = heightAt(edgeY);
      const isTip = Math.abs(edgeY - tipY) < 1e-5;

      const buildPoints = (side: 1 | -1): AeroPoint[] => [
        [startX, side * edgeY, startZ],
        [startX + wakeLengthM, side * edgeY, startZ],
      ];

      wakeLines.push({
        surfaceId: surface.id,
        side: "right",
        points: buildPoints(1),
        strength: gammaDiff,
        isTipVortex: isTip,
      });
      wakeLines.push({
        surfaceId: surface.id,
        side: "left",
        points: buildPoints(-1),
        strength: -gammaDiff,
        isTipVortex: isTip,
      });
    });
  });

  const staticMargin =
    options.cgX !== undefined && referenceMacM > 1e-9
      ? (neutralX - options.cgX) / referenceMacM
      : null;

  const cmAlpha = -liftSlopePerRad * ((neutralX - referenceX) / referenceMacM);
  const clq = (4 * halfLiftPitch) / referenceAreaM2;
  const cmq = (4 * halfMomentPitch) / (referenceAreaM2 * referenceMacM);

  /** Lift and nose-up moment coefficients of a symmetric set of vortices. */
  const pitchLoads = (gamma: Float64Array) => {
    let lift = 0;
    let moment = 0;
    panels.forEach((panel, i) => {
      const load = (4 * gamma[i] * strips[panel.strip].width) / referenceAreaM2;
      lift += load;
      moment -=
        (load * (0.5 * (panel.a[0] + panel.b[0]) - referenceX)) / referenceMacM;
    });
    return { lift, moment };
  };

  // Downwash reaches the tail late by its distance over the airspeed. Caughey,
  // Introduction to Aircraft Stability and Control (2011), Eqs. 4.68 to 4.73, pp. 58-59.
  let clAlphaDot = 0;
  let cmAlphaDot = 0;
  const tailSurface = surfaces.find(({ role }) => role === "tail");
  if (tailSurface) {
    const onTail = (gamma: Float64Array) =>
      panels.reduce(
        (sum, { strip }, i) =>
          strips[strip].role === "tail"
            ? sum + gamma[i] * strips[strip].width
            : sum,
        0
      );
    const downwashSlope = 1 - onTail(gammaUnit) / onTail(gammaTail);
    const tailMac = surfaceMac(tailSurface.stations);
    const tailArm =
      tailMac.x + 0.25 * tailMac.chord - (wingMac.x + 0.25 * wingMac.chord);
    const delay = (2 * tailArm * downwashSlope) / referenceMacM;
    const tail = pitchLoads(gammaTail);
    clAlphaDot = tail.lift * delay;
    cmAlphaDot = tail.moment * delay;
  }
  const controlLoads = control ? pitchLoads(gammaControl) : null;

  // Rates as pb/2V and rb/2V, so a rate of one turns the aircraft at 2V/b.
  const rate = 2 / referenceSpanM;
  const [gammaSideslip, gammaRoll, gammaYaw] = solveMultipleRhs(influence(-1), [
    // Sideslip raises the angle of attack on the upwind half of a wing with dihedral.
    Float64Array.from(panels, ({ tilt }) => -Math.sin(tilt)),
    Float64Array.from(
      panels,
      ({ control: at, tilt }) =>
        -rate *
        (at[1] * Math.cos(tilt) + (at[2] - referenceZ) * Math.sin(tilt))
    ),
    Float64Array.from(
      panels,
      ({ control: at, tilt, alphaEffRad }) =>
        rate *
        (at[1] * alphaEffRad * Math.cos(tilt) +
          (at[0] - referenceX) * Math.sin(tilt))
    ),
  ]);

  let clBeta = 0;
  let cyBeta = 0;
  let cnBeta = 0;
  panels.forEach((panel, i) => {
    const strip = strips[panel.strip];
    const load = (4 * gammaSideslip[i] * strip.width) / referenceAreaM2;
    const side = load * Math.tan(strip.tilt);
    const arm = 0.5 * (panel.a[0] + panel.b[0]) - referenceX;
    const height = strip.z - referenceZ;
    clBeta -= (load * strip.y + side * height) / referenceSpanM;
    cyBeta -= side;
    cnBeta += (side * arm) / referenceSpanM;
  });

  // Sideslip changes the speed across each half of a swept wing. Sadraey, Aircraft
  // Design (2012), Ch. 5, Eq. 5.30, p. 214; Raymer, 6th ed., Fig. 16.21, p. 617.
  strips.forEach((strip, i) => {
    if (strip.role !== "wing") return;
    clBeta -=
      (4 *
        Math.tan(strip.sweepQuarterRad) *
        stripOutputs[i].clChord *
        strip.y *
        strip.width) /
      (referenceAreaM2 * referenceSpanM);
  });

  /** Flow all the vortices induce at `at`, with the left half equal or opposite. */
  const inducedAt = (at: AeroPoint, gamma: Float64Array, symmetry: 1 | -1) =>
    panels.reduce<AeroPoint>(
      ([x, y, z], { a, b }, i) => {
        const right = horseshoe(at, a, b);
        const left = horseshoe(at, MIRROR(b), MIRROR(a));
        return [
          x + gamma[i] * (right[0] + symmetry * left[0]),
          y + gamma[i] * (right[1] + symmetry * left[1]),
          z + gamma[i] * (right[2] + symmetry * left[2]),
        ];
      },
      [0, 0, 0]
    );

  const middles = panels.map(
    ({ a, b }) => a.map((from, axis) => (from + b[axis]) / 2) as AeroPoint
  );
  const steadyFlow = middles.map(
    (at): AeroPoint => {
      const [x, y, z] = inducedAt(at, gammaCurrent, 1);
      return [1 + x, y, z];
    }
  );

  /**
   * Side force, roll and yaw while turning: the change in each vortex's force
   * with the change in its strength and in the flow past it.
   */
  const rateLoads = (
    gamma: Float64Array,
    turning: (at: AeroPoint) => AeroPoint
  ) => {
    let side = 0;
    let roll = 0;
    let yaw = 0;
    panels.forEach(({ a, b }, i) => {
      const at = middles[i];
      const along = b.map((to, axis) => to - a[axis]) as AeroPoint;
      const turn = turning(at);
      const wash = inducedAt(at, gamma, -1);
      const steady = cross(steadyFlow[i], along);
      const changed = cross(
        wash.map((flow, axis) => flow + turn[axis]) as AeroPoint,
        along
      );
      const [fx, fy, fz] = steady.map(
        (force, axis) => gamma[i] * force + gammaCurrent[i] * changed[axis]
      );
      side += fy;
      roll += (at[2] - referenceZ) * fy - at[1] * fz;
      yaw += at[1] * fx - (at[0] - referenceX) * fy;
    });
    const scale = 4 / referenceAreaM2;
    return {
      cy: side * scale,
      cl: (roll * scale) / referenceSpanM,
      cn: (yaw * scale) / referenceSpanM,
    };
  };
  const inRoll = rateLoads(gammaRoll, ([, y, z]) => [
    0,
    -rate * (z - referenceZ),
    rate * y,
  ]);
  const inYaw = rateLoads(gammaYaw, ([x, y]) => [
    -rate * y,
    rate * (x - referenceX),
    0,
  ]);

  if (options.verticalTail) {
    const {
      areaM2,
      armM,
      aspectRatio: finAspect,
      heightM = 0,
    } = options.verticalTail;
    // Helmbold's lift slope for a low aspect ratio. Gudmundsson, General
    // Aviation Aircraft Design (2013), Ch. 9, Eq. 9-56, p. 346.
    const finLiftSlope =
      (2 * Math.PI * finAspect) / (2 + Math.sqrt(finAspect * finAspect + 4));
    const finLoad = (areaM2 * finLiftSlope) / referenceAreaM2;
    const aft = armM / referenceSpanM;
    const up = heightM / referenceSpanM;
    cyBeta -= finLoad;
    clBeta -= finLoad * up;
    cnBeta += finLoad * aft;
    // A rate gives the fin a sideslip of its distance times that rate. Raymer,
    // 6th ed., Ch. 16, Eq. 16.41, p. 615 and Eq. 16.56, p. 625, over the span.
    inYaw.cy += 2 * finLoad * aft;
    inYaw.cl += 2 * finLoad * aft * up;
    inYaw.cn -= 2 * finLoad * aft ** 2;
    inRoll.cy -= 2 * finLoad * up;
    inRoll.cl -= 2 * finLoad * up ** 2;
    inRoll.cn += 2 * finLoad * aft * up;
  }

  // The lattice already holds the side force on the sloping halves of a V-tail.
  const hasFin =
    options.verticalTail !== undefined ||
    strips.some(({ role, tilt }) => role === "tail" && tilt !== 0);
  const withFin = (value: number) => (hasFin ? value : null);
  const stability: VlmStabilityDerivatives = {
    cm: pitchLoads(gammaCurrent).moment,
    clAlpha: liftSlopePerRad,
    cmAlpha,
    clq,
    cmq,
    clAlphaDot,
    cmAlphaDot,
    clControl: controlLoads && controlLoads.lift,
    cmControl: controlLoads && controlLoads.moment,
    cyBeta: withFin(cyBeta),
    clBeta,
    cnBeta: withFin(cnBeta),
    cyP: withFin(inRoll.cy),
    clP: withFin(inRoll.cl),
    cnP: withFin(inRoll.cn),
    cyR: withFin(inYaw.cy),
    clR: withFin(inYaw.cl),
    cnR: withFin(inYaw.cn),
    referenceX,
  };

  return {
    cl,
    cdi,
    liftToInducedDrag,
    liftSlopePerRad,
    neutralX,
    spanEfficiency,
    liftN,
    inducedDragN,
    rootBendingNm,
    staticMargin,
    dynamicPressurePa,
    densityKgM3,
    referenceAreaM2,
    referenceSpanM,
    referenceMacM,
    aspectRatio,
    minPanelCl,
    maxPanelCl,
    panels: panelOutputs,
    strips: stripOutputs,
    wakeLines,
    stability,
  };
}

/** Solves the design and, when asked, a changed wing at the same condition. */
export function analyzeAerodynamicsLab(
  rawRequest: AerodynamicsLabRequest
): AerodynamicsLabResult {
  const request: ParsedAerodynamicsLabRequest =
    aerodynamicsLabRequestSchema.parse(rawRequest);

  const baselineSurfaces = applyWingAdjustments(request.surfaces, {
    twistDeg: request.twistDeg,
    sweepDeltaDeg: request.sweepDeltaDeg,
    dihedralDeltaDeg: request.dihedralDeltaDeg,
    zeroLiftAlphaDeg: request.zeroLiftAlphaDeg,
  });

  const baseline = solveConfiguration(baselineSurfaces, {
    alphaDeg: request.alphaDeg,
    airspeedMps: request.airspeedMps,
    altitudeM: request.altitudeM,
    densityKgM3: request.densityKgM3,
    spanwisePanels: request.spanwisePanels,
    chordwisePanels: request.chordwisePanels,
    spacing: request.spacing,
    referenceAreaM2: request.referenceAreaM2,
    referenceSpanM: request.referenceSpanM,
    referenceMacM: request.referenceMacM,
    cgX: request.cgX,
    cgZ: request.cgZ,
    wakeLengthSpans: request.wakeLengthSpans,
    verticalTail: request.verticalTail,
    controlSurface: request.controlSurface,
  });

  if (!request.comparison?.enabled) {
    return { baseline, comparison: null };
  }

  const comparisonSurfaces = buildComparisonSurfaces(
    baselineSurfaces,
    request.comparison
  );

  const compWing =
    comparisonSurfaces.find((s) => s.role === "wing") ?? comparisonSurfaces[0];
  const compSpanM = 2 * compWing.stations[compWing.stations.length - 1].y;
  const compMacM = surfaceMac(compWing.stations).chord;

  const compSolution = solveConfiguration(comparisonSurfaces, {
    alphaDeg: request.alphaDeg,
    airspeedMps: request.airspeedMps,
    altitudeM: request.altitudeM,
    densityKgM3: request.densityKgM3,
    spanwisePanels: request.spanwisePanels,
    chordwisePanels: request.chordwisePanels,
    spacing: request.spacing,
    referenceAreaM2: baseline.referenceAreaM2,
    referenceSpanM: compSpanM,
    referenceMacM: compMacM,
    cgX: request.cgX,
    cgZ: request.cgZ,
    wakeLengthSpans: request.wakeLengthSpans,
    verticalTail: request.verticalTail,
    controlSurface: request.controlSurface,
  });

  const deltas: VlmComparisonDelta = {
    cl: compSolution.cl - baseline.cl,
    cdi: compSolution.cdi - baseline.cdi,
    liftToInducedDrag:
      compSolution.liftToInducedDrag - baseline.liftToInducedDrag,
    liftSlopePerRad: compSolution.liftSlopePerRad - baseline.liftSlopePerRad,
    neutralX: compSolution.neutralX - baseline.neutralX,
    spanEfficiency: compSolution.spanEfficiency - baseline.spanEfficiency,
    liftN: compSolution.liftN - baseline.liftN,
    inducedDragN: compSolution.inducedDragN - baseline.inducedDragN,
    rootBendingNm: compSolution.rootBendingNm - baseline.rootBendingNm,
  };

  return {
    baseline,
    comparison: {
      label: request.comparison.label,
      solution: compSolution,
      deltas,
    },
  };
}

/** Convenience helper for comparing a baseline configuration against a modified wing directly. */
export function compareWingDesigns(
  baselineRequest: Omit<AerodynamicsLabRequest, "comparison">,
  comparison: Omit<WingComparisonInput, "enabled">
): AerodynamicsLabResult {
  return analyzeAerodynamicsLab({
    ...baselineRequest,
    comparison: { ...comparison, enabled: true },
  });
}

/** A straight-tapered surface, swept about its leading edge or quarter chord. */
export function buildTrapezoidalSurface({
  spanM,
  rootChordM,
  tipChordM,
  sweep,
  rootX,
  ...rest
}: Omit<ResolvedAeroSurface, "stations"> & {
  spanM: number;
  rootChordM: number;
  tipChordM: number;
  sweep: { about: "leadingEdge" | "quarterChord"; deg: number };
  rootX: number;
}): ResolvedAeroSurface {
  const halfSpan = spanM / 2;
  const taperShift =
    sweep.about === "quarterChord" ? 0.25 * (rootChordM - tipChordM) : 0;
  return {
    ...rest,
    stations: [
      { y: 0, x: rootX, chord: rootChordM },
      {
        y: halfSpan,
        x: rootX + taperShift + halfSpan * Math.tan(sweep.deg * DEG_TO_RAD),
        chord: tipChordM,
      },
    ],
  };
}
