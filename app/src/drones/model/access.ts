import type { Part } from "./equipment";
import { overlaps } from "./equipment";
import { toText } from "./fields";
import type { Point } from "./mesh";
import { isInternal } from "./packaging";
import { spansAt } from "./enclosure";
import { racksOf } from "./resting";
import type { Solid } from "./spar";
import { readSpar } from "./spar";
import {
  tubeGapMm,
  type Finding,
  type SpatialContext,
} from "./spatialContext";
import {
  isRemovable,
  openingSides,
  readRemoval,
  type RemovalWay,
} from "./spatialFields";
import { MM_PER_M } from "./tube";
import { tubesBeside } from "./wingTubes";

const WAYS: Record<RemovalWay, { axis: 0 | 2; sign: 1 | -1; words: string }> = {
  up: { axis: 2, sign: 1, words: "through the top" },
  down: { axis: 2, sign: -1, words: "through the bottom" },
  front: { axis: 0, sign: -1, words: "through the front" },
  rear: { axis: 0, sign: 1, words: "through the rear" },
};
const SIDES = ["long", "wide", "high"];

/** The space a part passes through until it is clear of the aircraft. */
function sweptBox(context: SpatialContext, part: Part, way: RemovalWay): Solid {
  const { axis, sign } = WAYS[way];
  const half = part.sizeMm!.map((mm) => mm / 2 / MM_PER_M);
  const face = part.point[axis] + sign * half[axis];
  const ends = [face];
  const { body, wing } = context.geometry;
  if (axis === 0) {
    if (body) ends.push(body.noseX, body.noseX + body.length);
    for (const { x, chord } of wing?.stations ?? []) ends.push(x, x + chord);
  } else
    for (const u of [-1, -0.5, 0, 0.5, 1])
      for (const v of [-1, 0, 1])
        for (const span of spansAt(
          context.enclosures,
          part.point[0] + u * half[0],
          part.point[1] + v * half[1]
        ))
          ends.push(...span);
  // Parts on the outside, such as a GPS, stand in the way as well.
  for (const other of context.known)
    if (other !== part)
      ends.push(
        other.point[axis] + (sign * other.sizeMm![axis]) / 2 / MM_PER_M
      );
  const far = sign * Math.max(...ends.map((at) => sign * at));
  const point = [...part.point] as Point;
  const sizeMm = [...part.sizeMm!] as Point;
  point[axis] = (face + far) / 2;
  sizeMm[axis] = Math.abs(far - face) * MM_PER_M;
  return { point, sizeMm };
}

/** The opening a part needs, with the gap a person asked for on each side. */
export function openingNeeded(
  { gapMm }: SpatialContext,
  part: Part,
  way: RemovalWay
): [number, number] {
  return openingSides(way).map(
    (side) => part.sizeMm![side] + 2 * (gapMm ?? 0)
  ) as [number, number];
}

/** Whether each part can leave the aircraft the way that was chosen for it. */
export function removalFindings(context: SpatialContext): Finding[] {
  const { draft, geometry, known, booms } = context;
  return known.filter(isRemovable).flatMap((part): Finding[] => {
    const removal = readRemoval(draft, part.id);
    if (!removal) return [];
    const { way, openingMm } = removal;
    const { words } = WAYS[way];
    const swept = sweptBox(context, part, way);
    const findings: Finding[] = [];

    const spar = readSpar(draft);
    const tubes =
      spar.status === "ok"
        ? tubesBeside(geometry, spar.tube.outerMm, swept)
            .filter(({ box }) => overlaps(swept, box))
            .map(({ name }) => name)
        : [];
    const racks = racksOf(geometry.body, known).filter(
      ({ ids, outside }) => !ids.includes(part.id) && overlaps(swept, outside)
    );
    const held = new Set(racks.flatMap(({ ids }) => ids));
    const blockers = known.filter(
      (other) =>
        other !== part && (held.has(other.id) || overlaps(swept, other))
    );
    const names = [
      ...blockers.map(({ name }) => name),
      ...new Set(tubes.map((name) => `the ${name}`)),
      ...(booms.some((boom) => tubeGapMm(swept, boom) < 0) ? ["a boom"] : []),
    ];
    if (names.length)
      findings.push({
        rule: "removal",
        severity: "problem",
        ids: [part.id, ...blockers.map(({ id }) => id)],
        message: `${part.name} cannot come out ${words}. In the way: ${names.join(", ")}.`,
        measures: [],
      });

    if (isInternal(draft, part)) {
      const needed = openingNeeded(context, part, way);
      const short = openingSides(way).flatMap((side, i) => {
        const actual = openingMm[i];
        return actual !== null && actual < needed[i]
          ? [{ side, actual, limit: needed[i] }]
          : [];
      });
      if (short.length)
        findings.push({
          rule: "opening",
          severity: "problem",
          ids: [part.id],
          message: `${part.name} does not pass its opening. It needs ${short
            .map(({ side, limit }) => `${toText(limit, 1)} mm ${SIDES[side]}`)
            .join(" and ")}.`,
          measures: short.map(({ side, actual, limit }) => ({
            label: `Opening, ${SIDES[side]}`,
            actual,
            limit,
            bound: "least",
            unit: "mm",
          })),
        });
    }
    return findings;
  });
}
