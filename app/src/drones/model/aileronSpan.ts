import { boomPairs } from "./boom";
import {
  AILERON_INNER_PCT,
  AILERON_OUTER_PCT,
  LEAST_SPAN_PCT,
} from "./controlFields";
import type { Geometry, Surface, TailBooms } from "./designFields";
import type { Part } from "./equipment";
import { readNumber, usualOf, type NumberField } from "./fields";
import { bodySide, readRibs, RIB_SEPARATION_M } from "./ribs";
import { isWing } from "./section";
import type { Draft } from "./study";
import { MM_PER_M } from "./tube";

export type Span = [number, number];

/** Room between a boom, or its joint piece, and the end of an aileron. */
const BOOM_GAP_MM = 10;

export function boomGapM(draft: Draft, separate = false) {
  const reading = readRibs(draft);
  const rib = reading.status === "ok" ? reading.ribs.thicknessMm / MM_PER_M : 0;
  return Math.max(
    BOOM_GAP_MM / MM_PER_M,
    2 * rib,
    separate ? RIB_SEPARATION_M + rib : 0
  );
}

/** Where each boom and its joint piece cross the wing, in metres out. */
export const boomBands = (parts: Part[], booms?: TailBooms) =>
  boomPairs(
    parts.filter(({ invalid }) => !invalid),
    booms
  ).map(
    ([{ id, boomMm, jointMm, point }, rear]) => {
      const reach = Math.max(boomMm ?? 0, jointMm ?? 0) / 2 / MM_PER_M;
      const outs = [point, rear.point].map(([, y]) => Math.abs(y));
      return {
        side: point[1] < 0 ? "Left" : "Right",
        ids: [id, rear.id],
        span: [Math.min(...outs) - reach, Math.max(...outs) + reach] as Span,
      };
    }
  );

export const spansMeet = (a: Span, b: Span) =>
  a[0] < b[1] - 1e-9 && a[1] > b[0] + 1e-9;

/**
 * Both ends of the aileron or elevon, in percent of the half-span. An entered
 * end stays. A blank one takes its usual place, or one clear of the booms
 * on the side of them that gives the most roll moment.
 */
export function aileronSpan(
  draft: Draft,
  { wing, body, booms }: Pick<Geometry, "wing" | "body" | "booms">,
  parts: Part[]
): Span {
  const entry = (field: NumberField) => {
    const reading = readNumber(draft, field);
    return reading.status === "ok" ? reading.value : null;
  };
  const ends = [AILERON_INNER_PCT, AILERON_OUTER_PCT].map(
    (field) => usualOf(field, draft)!.value
  );
  const inner = entry(AILERON_INNER_PCT);
  const outer = entry(AILERON_OUTER_PCT);
  const from = inner ?? ends[0];
  const usual: Span = [
    from,
    Math.min(100, Math.max(from + LEAST_SPAN_PCT, outer ?? ends[1])),
  ];
  const bands = boomBands(parts, booms);
  if (!wing || !bands.length || (inner !== null && outer !== null))
    return usual;

  const pct = (metres: number) =>
    (100 * metres) / wing.stations[wing.stations.length - 1].y;
  const gap = pct(boomGapM(draft, inner === null && outer === null));
  const low = pct(Math.min(...bands.map(({ span }) => span[0]))) - gap;
  const high = pct(Math.max(...bands.map(({ span }) => span[1]))) + gap;
  if (!spansMeet(usual, [low, high])) return usual;

  const side = body ? pct(bodySide(body, wing.stations[0])) : 0;
  const end = outer ?? low;
  const rollMoment = ([a, b]: Span) => b ** 2 - a ** 2;
  const clear = (
    [
      [inner ?? Math.max(side, end - (ends[1] - ends[0])), end],
      [inner ?? Math.max(ends[0], high), outer ?? ends[1]],
    ] as Span[]
  )
    .filter(
      (span) =>
        span[1] - span[0] >= LEAST_SPAN_PCT && !spansMeet(span, [low, high])
    )
    .sort((a, b) => rollMoment(b) - rollMoment(a));
  return clear[0] ?? usual;
}

/**
 * How far out the elevator reaches, as a share of the half-span. It takes the
 * whole span of a tail, and stops short of the lift booms on a front wing.
 */
export function elevatorReach(
  draft: Draft,
  { stations, id }: Pick<Surface, "id" | "stations">,
  parts: Part[]
): number {
  const tip = stations[stations.length - 1].y;
  if (!isWing({ id })) return 1;
  const booms = boomBands(parts).map(({ span: [from] }) => from);
  return Math.min(tip, ...booms.map((from) => from - boomGapM(draft))) / tip;
}
