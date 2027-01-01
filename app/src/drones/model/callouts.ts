import type { ControlSurface } from "./controlSurfaces";
import { toText } from "./fields";
import { drawnSize, type Part } from "./equipment";
import { pointMass } from "./packaging";
import type { Point } from "./mesh";

/** A name on the drawing, and the point its line leads to. */
export interface Callout {
  /** The ID of the part it names, or one of its own. */
  id: string;
  text: string;
  at: Point;
  /** Whether choosing it selects a part. */
  part: boolean;
}

export interface NamedTube {
  from: Point;
  to: Point;
  outerMm: number;
}

/** How near two parts must be to a mirror image of each other, in metres. */
const MIRROR_M = 0.001;

const mirrors = (a: Part, b: Part) =>
  a.kind === b.kind &&
  Math.abs(a.point[1]) > MIRROR_M &&
  Math.abs(a.point[0] - b.point[0]) < MIRROR_M &&
  Math.abs(a.point[1] + b.point[1]) < MIRROR_M &&
  Math.abs(a.point[2] - b.point[2]) < MIRROR_M;

const between = (a: Point, b: Point, share: number) =>
  a.map((n, i) => n + share * (b[i] - n)) as Point;

/** Whether an upright fore and aft cut passes through a part. */
export const isCut = (part: Part, cutM: number) =>
  Math.abs(part.point[1] - cutM) <= (drawnSize(part)?.[1] ?? 0) / 2000;

/** The name of a pair, from the name of the one on the right. */
const pairName = (name: string) =>
  name
    .replace(/^Right (.)/, (_, first: string) => first.toUpperCase())
    .replace(/(, right| \d+)$/, "");

/**
 * Names for everything the assembly holds. A mirrored pair is named once, on
 * the right, unless the left one is selected. On a section only what the cut
 * passes through is named, and the selected part.
 */
export function calloutsOf({
  parts,
  controls,
  tubes,
  cg,
  selected,
  cutM = null,
}: {
  parts: Part[];
  controls: ControlSurface[];
  tubes: NamedTube[];
  cg: Point | null;
  selected?: string;
  /** Distance of a section right of the centreline, or null without one. */
  cutM?: number | null;
}): Callout[] {
  const named = parts.flatMap((part) => {
    const { id, name, point } = part;
    const callout = { id, text: name, at: point, part: true };
    if (id === selected) return [callout];
    if (pointMass(part)) return [];
    if (cutM !== null) return isCut(part, cutM) ? [callout] : [];
    const twin = parts.find((other) => mirrors(part, other));
    if (!twin) return [callout];
    return twin.id !== selected && point[1] > 0
      ? [{ ...callout, text: pairName(name) }]
      : [];
  });
  const crossing = ({ from, to }: NamedTube) => {
    const aim = cutM ?? 0.55 * Math.max(from[1], to[1]);
    const share = (aim - from[1]) / (to[1] - from[1] || 1);
    return share >= 0 && share <= 1 && to[1] !== from[1]
      ? between(from, to, share)
      : null;
  };
  const spar = [...tubes]
    .sort((a, b) => b.outerMm - a.outerMm)
    .find((tube) => crossing(tube));
  const hinged =
    cutM === null ? controls.filter(({ hinge }) => hinge) : [];
  return [
    ...named,
    ...(spar
      ? [
          {
            id: "spar",
            text: `Wing spar, ${toText(spar.outerMm, 1)} mm`,
            at: crossing(spar)!,
            part: false,
          },
        ]
      : []),
    ...hinged.map(({ id, label, on, hinge }) => ({
      id: `control-${on.id}-${id}`,
      text: label,
      at: between(hinge![0], hinge![1], 0.8),
      part: false,
    })),
    ...(cg
      ? [
          {
            id: "cg",
            text: `CG ${toText(cg[0] * 1000, 1)} mm`,
            at: cg,
            part: false,
          },
        ]
      : []),
  ];
}
