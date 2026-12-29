import type { Geometry, Surface } from "./designFields";
import type { Part } from "./equipment";
import {
  lengthOf,
  sparBetween,
  sparPlaneAxes,
  strengthUsed,
  stripsBeyond,
} from "./spar";
import type { Tube } from "./tube";
import type { CruiseLoad, Lattice } from "./vortexLattice";
import { sectionAt } from "./vortexLattice";
import { jointsOf, rootReach } from "./wingBuild";
import { meetsSkin } from "./wingRoot";

/** What one place along a wing has to carry from the lift outboard of it. */
export interface PlaceLoad {
  shearN: number;
  momentNm: number;
  /** About the spar, nose up. */
  torqueNm: number;
}

const QUARTER = 0.25;

/**
 * Shear, bending and torque at `from` metres out, summed over the strips of
 * lift from there to the tip. Lift acts at a quarter of each chord, and the
 * section adds its own moment. Raymer, 6th ed., p. 503, and Gundlach, section
 * 7.6.2.
 */
export function loadAt(
  wing: Surface,
  { strips }: Lattice,
  { newtonsPerMetre, pressurePa }: CruiseLoad,
  loadFactor: number,
  /** Moment coefficient of the section about its quarter chord. */
  sectionMoment: number,
  from: number
): PlaceLoad {
  // Torque is about the straight length of spar that begins or ends here.
  const {
    from: root,
    to: end,
    axis: [, ay],
  } = sparPlaneAxes(wing, from);
  const load: PlaceLoad = { shearN: 0, momentNm: 0, torqueNm: 0 };
  for (const { index, y, width } of stripsBeyond(wing, strips, from)) {
    const force = loadFactor * newtonsPerMetre[index] * width;
    const { x, chord } = sectionAt(wing, y);
    const sparX =
      root[0] + ((end[0] - root[0]) * (y - root[1])) / (end[1] - root[1]);
    load.shearN += force;
    load.momentNm += force * lengthOf(sparBetween(wing, from, y));
    load.torqueNm +=
      force * (sparX - (x + QUARTER * chord)) * ay +
      pressurePa * sectionMoment * chord ** 2 * width;
  }
  return load;
}

export interface SparCheck extends PlaceLoad {
  /** Null without a tube spar to check. */
  strength: ReturnType<typeof strengthUsed> | null;
}

export interface WingLoads {
  /** Where each wing meets the body. Null without a body. */
  body: PlaceLoad | null;
  /** Force on what holds the wing behind its spar, up or down. */
  rearN: number | null;
  /** Each side of the joint nearest the body, or null for wings in one part. */
  joint: { inner: SparCheck; outer: SparCheck } | null;
}

/** The loads that the joints of a wing pass on. */
export function wingLoads(
  geometry: Geometry,
  parts: Part[],
  lattice: Lattice,
  cruise: CruiseLoad,
  loadFactor: number,
  sectionMoment: number,
  tube: Tube | null
): WingLoads {
  const wing = geometry.wing!;
  const { body } = geometry;
  const at = (y: number) =>
    loadAt(wing, lattice, cruise, loadFactor, sectionMoment, y);
  const checked = (y: number): SparCheck => {
    const load = at(y);
    return {
      ...load,
      strength: tube && strengthUsed(tube, load.momentNm),
    };
  };
  const attached = body &&
    body.width / 2 < wing.stations[wing.stations.length - 1].y;
  const skin = attached ? meetsSkin(wing, body, [QUARTER, 0])[1] : null;
  const held = skin === null ? null : at(skin);
  let rearN: number | null = null;
  if (attached && held && wing.hold) {
    const { frontX, rearX } = rootReach(wing, body);
    rearN = Math.abs(held.torqueNm) / (rearX - frontX);
  }
  const [near] = jointsOf(geometry, parts)
    .filter(({ fits, span: [from, to] }) => fits && to > from)
    .sort((a, b) => a.y - b.y);
  return {
    body: held,
    rearN,
    joint: near
      ? { inner: checked(near.span[0]), outer: checked(near.span[1]) }
      : null,
  };
}
