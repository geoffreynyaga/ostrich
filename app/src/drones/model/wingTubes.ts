import { eachWing, type Geometry, type Surface } from "./designFields";
import { stationAt } from "./geometry";
import type { Point } from "./mesh";
import { sectionLoop, SMOOTH_SECTION } from "./section";
import { sparLine, tubeBox, type Solid } from "./spar";
import { MM_PER_M } from "./tube";
import type { BoomMount } from "./wingFields";
import { wingPoint } from "./wingRoot";

/*
 * Sizes of joints, for drawing and spacing. They are usual workshop figures.
 * None is a result and none is strength checked.
 */
/** Depth of the socket a spar sits in, over the diameter of the spar. */
const SOCKET_DEPTH = 2;
/** Wall of the joint piece between a boom and the end of a spar. */
export const WALL_MM = 2;
/** Pad between the wing and a boom under it. */
const PAD_MM = 3;
/** The widest rear tube, over the depth of the wing there. */
const REAR_FILL = 0.6;
/** How far a rear tube reaches into the wing, over the root chord. */
const REAR_REACH = 0.5;

/** Fore end of the usual place for a rear spar. Raymer, 6th ed., p. 229. */
export const REAR_SHARE = 0.6;

/** Width of the joint piece where the two parts of a wing meet. */
export const jointWidthMm = (
  mount: BoomMount,
  boomMm: number,
  sparMm: number
) =>
  2 * SOCKET_DEPTH * (sparMm || boomMm) +
  (mount === "between" ? boomMm + 2 * WALL_MM : 0);

/**
 * How far under the middle of the wing chord at `y` a boom hangs, from its axis,
 * in metres. `slope` is how much the boom rises for each metre aft.
 */
export function boomDrop(
  wing: Surface,
  thickness: number,
  y: number,
  boomMm: number,
  slope = 0
): number {
  const { chord } = stationAt(wing.stations, y);
  const lowest = Math.min(
    ...sectionLoop(
      wing.airfoil,
      thickness,
      SMOOTH_SECTION,
      wing.incidenceDeg
    ).map(
      ([along, up]) => up - slope * (along - 0.5)
    )
  );
  return -lowest * chord + (PAD_MM + boomMm / 2) / MM_PER_M;
}

/** Depth of the wing where the rear tube or peg is, over the chord. */
export function rearDepth(wing: Surface, thickness: number) {
  const loop = sectionLoop(
    wing.airfoil,
    thickness,
    SMOOTH_SECTION,
    wing.incidenceDeg
  );
  const tail = loop.findIndex(([x]) => x === 1);
  const at = loop.slice(0, tail + 1).findIndex(([x]) => x >= REAR_SHARE);
  const [top, bottom] = [loop[at][1], loop[loop.length - at][1]];
  return { depth: top - bottom, middle: (top + bottom) / 2 };
}

/** The right half of a second tube behind the spar, through the body. */
export function rearLine(
  { wing, body, thickness }: Geometry,
  outerMm: number
): { line: [Point, Point]; outerMm: number } | null {
  if (!wing || !body || !thickness || wing.hold?.by !== "tubes") return null;
  const { chord } = wing.stations[0];
  const { depth, middle } = rearDepth(wing, thickness);
  const end = Math.min(
    wing.stations[wing.stations.length - 1].y,
    body.width / 2 + REAR_REACH * chord
  );
  return {
    line: [
      wingPoint(wing, [REAR_SHARE, middle], 0),
      wingPoint(wing, [REAR_SHARE, middle], end),
    ],
    outerMm: Math.min(outerMm, REAR_FILL * depth * chord * MM_PER_M),
  };
}

/** Boxes around the wing tubes abreast of `part`, once it is known where they run. */
export const tubesBeside = (
  geometry: Geometry,
  outerMm: number,
  part: Solid
): { name: string; box: Solid }[] =>
  eachWing(geometry).flatMap((view) => tubesInWing(view, outerMm, part));

function tubesInWing(
  geometry: Geometry,
  outerMm: number,
  part: Solid
): { name: string; box: Solid }[] {
  const { wing, body } = geometry;
  if (!wing || (body && !wing.hold)) return [];
  const rear = rearLine(geometry, outerMm);
  const spar = sparLine(wing);
  return [
    ...spar.slice(1).map((to, i) => ({
      name: "wing spar",
      line: [spar[i], to] as [Point, Point],
      outerMm,
    })),
    ...(rear ? [{ name: "rear wing tube", ...rear }] : []),
  ].flatMap(({ name, line, outerMm: size }) => {
    const box = tubeBox(line, size, part);
    return box ? [{ name, box }] : [];
  });
}
