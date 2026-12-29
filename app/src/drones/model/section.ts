import { airfoilSection } from "../../domain/airfoil";

/** The tailplane, foreplane and fin, whichever airfoil the wing has. */
export const TAIL_AIRFOIL = "0012";

/** Thickness-to-chord ratio of the symmetric NACA 0012 tail surfaces. */
export const TAIL_THICKNESS = 0.12;

/** Whether a surface is built as a wing. A tandem layout has two of them. */
export const isWing = ({ id }: { id: string }): boolean =>
  id === "wing" || id === "frontWing";

/** Thickness-to-chord ratio drawn on `surface`: a wing uses `wingThickness`, tail surfaces use 12% (NACA 0012). */
export const surfaceThickness = (
  surface: { id: string },
  wingThickness: number
): number => (isWing(surface) ? wingThickness : TAIL_THICKNESS);

/** Pieces along the chord that make a section look smooth on screen. */
export const SMOOTH_SECTION = 40;

/** Corners of a section as positions along and up, over the chord. */
type Loop = [number, number][];

interface Sampled {
  camber: Loop;
  /** From the camber line to the upper surface, for a thickness of one chord. */
  upper: Loop;
  lower: Loop;
}

const sampled = new Map<string, Sampled>();

/** Points along a section, always with the ones at its greatest thickness. */
function sample(airfoil: string, steps: number): Sampled {
  const key = `${airfoil} ${steps}`;
  const known = sampled.get(key);
  if (known) return known;
  const { camberX, camberY, upperX, upperY, lowerX, lowerY } =
    airfoilSection(airfoil).coordinates;
  const depths = upperX.map((x, i) =>
    Math.hypot(x - lowerX[i], upperY[i] - lowerY[i])
  );
  const depth = Math.max(...depths);
  const last = upperX.length - 1;
  const indices = [
    ...new Set([
      ...Array.from({ length: steps + 1 }, (_, i) =>
        Math.round((i * last) / steps)
      ),
      depths.indexOf(depth),
    ]),
  ].sort((a, b) => a - b);
  const offsets = (x: number[], y: number[]) =>
    indices.map((i): [number, number] =>
      i === 0 || i === last
        ? [0, 0]
        : [(x[i] - camberX[i]) / depth, (y[i] - camberY[i]) / depth]
    );
  const found: Sampled = {
    camber: indices.map((i): [number, number] =>
      i === last ? [1, 0] : [camberX[i], camberY[i]]
    ),
    upper: offsets(upperX, upperY),
    lower: offsets(lowerX, lowerY),
  };
  sampled.set(key, found);
  return found;
}

const sideOf = ({ camber }: Sampled, offsets: Loop, thickness: number): Loop =>
  camber.map(([x, z], i) => [
    x + offsets[i][0] * thickness,
    z + offsets[i][1] * thickness,
  ]);

/**
 * How much incidence lifts a point at a share of the chord, over the chord. It
 * turns about the quarter chord, and the chord seen from above stays as entered.
 */
export const incidenceRise = (incidenceDeg: number, fraction: number): number =>
  Math.tan((incidenceDeg * Math.PI) / 180) * (0.25 - fraction);

/**
 * The outline of an airfoil at `thickness` over the chord, along the top from
 * the leading edge and back underneath. The camber line is the airfoil's own.
 */
export function sectionLoop(
  airfoil: string,
  thickness: number,
  steps: number,
  incidenceDeg = 0
): Loop {
  const shape = sample(airfoil, steps);
  const loop = [
    ...sideOf(shape, shape.upper, thickness),
    ...sideOf(shape, shape.lower, thickness).slice(1, -1).reverse(),
  ];
  return incidenceDeg
    ? loop.map(([x, z]) => [x, z + incidenceRise(incidenceDeg, x)])
    : loop;
}

/** Height of a line from the leading to the trailing edge, or null beyond it. */
function heightOn(line: Loop, fraction: number): number | null {
  if (fraction <= 0 || fraction >= 1) return null;
  const index = line.findIndex(([x]) => x >= fraction);
  if (index <= 0) return null;
  const [a, za] = line[index - 1];
  const [b, zb] = line[index];
  if (b === a) return za;
  return za + ((fraction - a) / (b - a)) * (zb - za);
}

/** Heights of the lower and upper surface at a share of the chord, over it. */
export function sectionHeights(
  airfoil: string,
  thickness: number,
  incidenceDeg = 0
) {
  const shape = sample(airfoil, SMOOTH_SECTION);
  const top = sideOf(shape, shape.upper, thickness);
  const bottom = sideOf(shape, shape.lower, thickness);
  return (fraction: number): [number, number] => {
    const rise = incidenceDeg ? incidenceRise(incidenceDeg, fraction) : 0;
    return [
      (heightOn(bottom, fraction) ?? 0) + rise,
      (heightOn(top, fraction) ?? 0) + rise,
    ];
  };
}

/** Height of the middle of the section at a share of the chord, over it. */
export const camberAt = (airfoil: string, fraction: number): number =>
  heightOn(sample(airfoil, SMOOTH_SECTION).camber, fraction) ?? 0;

/** Length around the section over its chord. */
export function perimeterOf(airfoil: string, thickness: number): number {
  const loop = sectionLoop(airfoil, thickness, SMOOTH_SECTION);
  return loop.reduce((sum, [x, z], i) => {
    const [nextX, nextZ] = loop[(i + 1) % loop.length];
    return sum + Math.hypot(nextX - x, nextZ - z);
  }, 0);
}
