import type { Geometry, Surface } from "./designFields";
import { stationAt, tiltAt } from "./geometry";
import { seatOf, type Point } from "./mesh";

/** One strip along the span of a surface, on the right side. */
export interface Strip {
  surface: string;
  y: number;
  /** Height of the strip above the wing root. */
  z: number;
  /** Leading edge and chord at the control point of the strip. */
  x: number;
  chord: number;
  width: number;
  /** Chord times lift coefficient, for each radian of angle of attack. */
  load: number;
  /** The same from the incidence of its surface, at no angle of attack. */
  basic: number;
}

export interface Lattice {
  /** Lift slope on the lifting area, per radian. */
  liftSlope: number;
  /** Lift coefficient from the incidence of a surface, at no angle of attack. */
  basicLift: number;
  /** Where the lift from a change in angle acts, aft of the wing root. */
  neutralX: number;
  /**
   * Induced drag of an ellipse with this span over that of this aircraft, for
   * the lift from a change in angle. `loadIn` gives it for all of the lift.
   */
  spanEfficiency: number;
  /** π × aspect ratio × induced drag coefficient, by powers of the angle. */
  ellipse: [number, number, number];
  strips: Strip[];
}

export type SpanSpacing = "cosine" | "uniform";

interface Panel {
  strip: number;
  /** Ends of the bound vortex, inboard first. */
  a: Point;
  b: Point;
  /** Where the flow has to follow the surface. */
  control: Point;
  /** Tilt of the panel, so its normal is (0, -sin, cos). */
  tilt: number;
  /** Angle of its surface to the wing, in radians. */
  incidence: number;
}

interface WakeStrip {
  inner: number;
  outer: number;
  zInner: number;
  zOuter: number;
  tilt: number;
}

const CHORDWISE = 6;
/** Spanwise strips on half the wing. */
const SPANWISE = 24;

const MIRROR = ([x, y, z]: Point): Point => [x, -y, z];

/** Flow at `p` from a vortex of unit strength from `a` to `b`, by Biot-Savart. */
function boundFlow(p: Point, a: Point, b: Point): Point {
  const [r1, r2] = [a, b].map((end) => p.map((n, i) => n - end[i]) as Point);
  const cross: Point = [
    r1[1] * r2[2] - r1[2] * r2[1],
    r1[2] * r2[0] - r1[0] * r2[2],
    r1[0] * r2[1] - r1[1] * r2[0],
  ];
  const square = cross[0] ** 2 + cross[1] ** 2 + cross[2] ** 2;
  if (square < 1e-14) return [0, 0, 0];
  const [n1, n2] = [Math.hypot(...r1), Math.hypot(...r2)];
  const along = b.reduce(
    (sum, end, i) => sum + (end - a[i]) * (r1[i] / n1 - r2[i] / n2),
    0
  );
  return cross.map((n) => (n * along) / (4 * Math.PI * square)) as Point;
}

/** Flow at `p` from a vortex that starts at `q` and runs aft for ever. */
function trailingFlow(p: Point, q: Point): Point {
  const [x, y, z] = p.map((n, i) => n - q[i]);
  const across = y * y + z * z;
  if (across < 1e-14) return [0, 0, 0];
  const size = (1 + x / Math.hypot(x, y, z)) / (4 * Math.PI * across);
  return [0, -z * size, y * size];
}

function horseshoe(p: Point, a: Point, b: Point): Point {
  const bound = boundFlow(p, a, b);
  const left = trailingFlow(p, a);
  const right = trailingFlow(p, b);
  return bound.map((n, i) => n + right[i] - left[i]) as Point;
}

/** Solves `rows · x = right` in place, by elimination with row exchanges. */
export function solve(rows: Float64Array[], right: Float64Array) {
  const size = right.length;
  for (let pivot = 0; pivot < size; pivot++) {
    let best = pivot;
    for (let row = pivot + 1; row < size; row++)
      if (Math.abs(rows[row][pivot]) > Math.abs(rows[best][pivot])) best = row;
    [rows[pivot], rows[best]] = [rows[best], rows[pivot]];
    [right[pivot], right[best]] = [right[best], right[pivot]];
    for (let row = pivot + 1; row < size; row++) {
      const factor = rows[row][pivot] / rows[pivot][pivot];
      if (factor === 0) continue;
      for (let at = pivot; at < size; at++)
        rows[row][at] -= factor * rows[pivot][at];
      right[row] -= factor * right[pivot];
    }
  }
  for (let row = size - 1; row >= 0; row--) {
    for (let at = row + 1; at < size; at++)
      right[row] -= rows[row][at] * right[at];
    right[row] /= rows[row][row];
  }
  return right;
}

/** Leading edge and chord of a surface `y` metres out. */
export function sectionAt({ stations }: Surface, y: number) {
  const { x, chord } = stationAt(stations, y);
  return { x, chord };
}

/**
 * Lift, stability and induced drag of the wing and level tail surfaces, by a
 * vortex lattice with one horseshoe on each panel. The flow is steady, without
 * friction or compression, and the angle of attack is small. The body, the
 * fin, propellers and stall are left out. Sections are taken without camber,
 * so angles are measured from the angle of no lift.
 */
export function solveLattice(
  { wing, surfaces, body, liftingM2, spanM }: Geometry,
  spanwise = SPANWISE,
  chordwise = CHORDWISE,
  spacing: SpanSpacing = "cosine"
): Lattice | null {
  if (!wing || !liftingM2 || !spanM) return null;
  const level = [wing, ...surfaces.filter(({ vertical }) => !vertical)];
  const tipOf = ({ stations }: Surface) => stations[stations.length - 1].y;
  const maxTip = Math.max(...level.map(tipOf));
  if (!(maxTip > 0)) return null;
  // Shared cuts keep the wake of one surface between the points of another.
  const ends = [
    ...new Set(level.flatMap(({ stations }) => stations.map(({ y }) => y))),
  ].sort((a, b) => a - b);
  const edges: number[] = [ends[0] ?? 0];
  const controls: number[] = [];
  if (spacing === "cosine") {
    // Half-cosine from the root to the first station and full-cosine on each
    // outer segment, with theta-midpoint control points. This removes the
    // O(1/N) tip effective-span bias on both the wing and any shorter
    // foreplane or tailplane while keeping shared edges across surfaces.
    for (let index = 0; index < ends.length - 1; index++) {
      const [start, end] = [ends[index], ends[index + 1]];
      if (end - start <= 1e-12) continue;
      const count = Math.max(
        1,
        Math.round(((end - start) / maxTip) * spanwise)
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
    const target = tipOf(wing) / spanwise;
    for (let index = 0; index < ends.length - 1; index++) {
      const [start, end] = [ends[index], ends[index + 1]];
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

  const strips: Strip[] = [];
  const wake: WakeStrip[] = [];
  const panels: Panel[] = [];
  for (const surface of level) {
    const { centre } = seatOf(surface, body);
    const heightAt = (y: number) => centre + stationAt(surface.stations, y).z;
    for (let i = 1; i < edges.length; i++) {
      const [inner, outer] = [edges[i - 1], edges[i]];
      if (outer > tipOf(surface) + 1e-9) break;
      // Two halves that do not meet have nothing between them.
      if (outer <= surface.stations[0].y + 1e-9) continue;
      const y = controls[i - 1];
      const tilt = tiltAt(surface.stations, y);
      strips.push({
        surface: surface.id,
        y,
        z: heightAt(y),
        ...sectionAt(surface, y),
        width: outer - inner,
        load: 0,
        basic: 0,
      });
      wake.push({
        inner,
        outer,
        zInner: heightAt(inner),
        zOuter: heightAt(outer),
        tilt,
      });
      const at = (out: number, share: number): Point => {
        const { x, chord } = sectionAt(surface, out);
        return [x + share * chord, out, heightAt(out)];
      };
      for (let j = 0; j < chordwise; j++)
        panels.push({
          strip: strips.length - 1,
          a: at(inner, (j + 0.25) / chordwise),
          b: at(outer, (j + 0.25) / chordwise),
          control: at(y, (j + 0.75) / chordwise),
          tilt,
          incidence: ((surface.incidenceDeg ?? 0) * Math.PI) / 180,
        });
    }
  }

  const rows = panels.map(({ control, tilt }) =>
    Float64Array.from(panels, ({ a, b }) => {
      const right = horseshoe(control, a, b);
      const left = horseshoe(control, MIRROR(b), MIRROR(a));
      return (
        -Math.sin(tilt) * (right[1] + left[1]) +
        Math.cos(tilt) * (right[2] + left[2])
      );
    })
  );
  const turned = panels.some(({ incidence }) => incidence !== 0);
  const basicRows = turned ? rows.map((row) => row.slice()) : null;
  const strength = solve(
    rows,
    Float64Array.from(panels, ({ tilt }) => -Math.cos(tilt))
  );
  const basicStrength =
    basicRows &&
    solve(
      basicRows,
      Float64Array.from(
        panels,
        ({ tilt, incidence }) => -Math.cos(tilt) * incidence
      )
    );

  let lift = 0;
  let basicLift = 0;
  let moment = 0;
  const vortex = new Float64Array(strips.length);
  const basicVortex = new Float64Array(strips.length);
  panels.forEach(({ strip, a, b }, index) => {
    const share = strength[index] * strips[strip].width;
    vortex[strip] += strength[index];
    lift += share;
    moment += (share * (a[0] + b[0])) / 2;
    if (basicStrength) {
      basicVortex[strip] += basicStrength[index];
      basicLift += basicStrength[index] * strips[strip].width;
    }
  });
  strips.forEach((strip, index) => {
    strip.load = 2 * vortex[index];
    strip.basic = 2 * basicVortex[index];
  });

  /** Far behind, only the trailing vortices are left to push the air down. */
  const downwash = (sheet: Float64Array) =>
    strips.map((strip, index) => {
      const { tilt } = wake[index];
      let down = 0;
      wake.forEach((other, at) => {
        for (const [sign, edge, zEdge] of [
          [1, other.outer, other.zOuter],
          [-1, other.inner, other.zInner],
        ])
          for (const side of [1, -1]) {
            const y = strip.y - side * edge;
            const z = strip.z - zEdge;
            const across = y * y + z * z;
            if (across < 1e-14) continue;
            const size = (side * sign * sheet[at]) / (2 * Math.PI * across);
            down -= size * (y * Math.cos(tilt) + z * Math.sin(tilt));
          }
      });
      return (down * strip.width) / Math.cos(tilt);
    });
  const dragOn = (sheet: Float64Array, down: number[]) =>
    down.reduce((sum, n, index) => sum + sheet[index] * n, 0);
  const down = downwash(vortex);
  const basicDown = turned ? downwash(basicVortex) : down.map(() => 0);

  const liftSlope = (4 * lift) / liftingM2;
  const perDrag = (2 * Math.PI * spanM ** 2) / liftingM2 ** 2;
  const ellipse: Lattice["ellipse"] = [
    perDrag * dragOn(basicVortex, basicDown),
    perDrag * (dragOn(vortex, basicDown) + dragOn(basicVortex, down)),
    perDrag * dragOn(vortex, down),
  ];
  return {
    liftSlope,
    basicLift: (4 * basicLift) / liftingM2,
    neutralX: moment / lift,
    spanEfficiency: liftSlope ** 2 / ellipse[2],
    ellipse,
    strips,
  };
}

/** Angle of attack that gives a lift coefficient, in radians. */
export const angleFor = (
  { liftSlope, basicLift }: Lattice,
  liftCoefficient: number
): number => (liftCoefficient - basicLift) / liftSlope;

export interface CruiseLoad {
  /** From the angle at which the wing makes no lift. */
  angleDeg: number;
  /** Dynamic pressure of the flight, in pascals. */
  pressurePa: number;
  /** Lift on each metre of span at each strip, in newtons. */
  newtonsPerMetre: number[];
  /** Bending of one half of the wing about its root, by lift alone. */
  rootBendingNm: number;
  /** Induced drag of an ellipse with this span over that of this aircraft. */
  spanEfficiency: number;
}

/** The lattice at the angle that carries `weightN` at a lift coefficient. */
export function loadIn(
  lattice: Lattice,
  liftingM2: number,
  weightN: number,
  liftCoefficient: number
): CruiseLoad {
  const pressure = weightN / (liftCoefficient * liftingM2);
  const angle = angleFor(lattice, liftCoefficient);
  const [none, first, second] = lattice.ellipse;
  const newtonsPerMetre = lattice.strips.map(
    ({ load, basic }) => pressure * (load * angle + basic)
  );
  return {
    angleDeg: (angle * 180) / Math.PI,
    pressurePa: pressure,
    newtonsPerMetre,
    rootBendingNm: lattice.strips.reduce(
      (sum, { surface, y, width }, index) =>
        surface === "wing" ? sum + newtonsPerMetre[index] * y * width : sum,
      0
    ),
    spanEfficiency:
      liftCoefficient ** 2 / (none + first * angle + second * angle ** 2),
  };
}
