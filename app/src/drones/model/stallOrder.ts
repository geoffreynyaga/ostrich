import { frontWingOf, type Geometry, type Surface } from "./designFields";
import { meanChord, sideArea } from "./geometry";
import { angleFor, type Lattice } from "./vortexLattice";

export interface StallOrder {
  /** Highest section lift coefficient on each wing when the aircraft stalls. */
  front: number;
  rear: number;
  /** The front wing has to stall first, so that the nose drops. */
  frontFirst: boolean;
}

const quarterX = ({ stations }: Surface) => {
  const { x, chord } = meanChord(stations);
  return x + chord / 4;
};

/**
 * Highest section lift on a wing over its mean, from the lift along its span
 * when the whole aircraft makes `maxLift`.
 */
function peakOf(wing: Surface, lattice: Lattice, maxLift: number): number {
  const angle = angleFor(lattice, maxLift);
  const own = lattice.strips
    .filter(({ surface }) => surface === wing.id)
    .map(({ load, basic, ...strip }) => ({
      ...strip,
      load: load * angle + basic,
    }));
  const lift = own.reduce((sum, { load, width }) => sum + load * width, 0);
  const area = own.reduce((sum, { chord, width }) => sum + chord * width, 0);
  return Math.max(...own.map(({ load, chord }) => load / chord)) / (lift / area);
}

/**
 * Which wing of a tandem stalls first in steady flight. The two lifts carry the
 * weight and balance about the centre of gravity with the moment of both
 * sections. Null for other layouts, whose surfaces have different sections.
 */
export function stallOrder(
  geometry: Geometry,
  lattice: Lattice,
  cgX: number,
  maxLift: number,
  /** Moment coefficient of the section about its quarter chord. */
  sectionMoment: number
): StallOrder | null {
  const { wing, liftingM2 } = geometry;
  const front = frontWingOf(geometry);
  if (!wing || !front || !liftingM2) return null;
  const spacing = quarterX(wing) - quarterX(front);
  if (spacing <= 0) return null;
  const areaOf = ({ stations }: Surface) => 2 * sideArea(stations);
  const moment = [wing, front].reduce(
    (sum, on) =>
      sum + sectionMoment * areaOf(on) * meanChord(on.stations).chord,
    0
  );
  const whole = maxLift * liftingM2;
  const onFront = (whole * (quarterX(wing) - cgX) - moment) / spacing;
  const peak = (on: Surface, lift: number) =>
    (lift / areaOf(on)) * peakOf(on, lattice, maxLift);
  const highest = {
    front: peak(front, onFront),
    rear: peak(wing, whole - onFront),
  };
  return { ...highest, frontFirst: highest.front > highest.rear };
}
