import type { Point } from "./mesh";

/** One block of cooling fins, with its cylinder. Millimetres from the shaft. */
export interface FinBlock {
  /** Aft of the propeller face to the middle of the cylinder. */
  aft: number;
  /** Fin width fore and aft, and across the cylinder. */
  fins: [number, number];
  /** Where the fins begin and end, out from the shaft. */
  from: number;
  to: number;
  /** End of the finned head. */
  head: number;
}

/**
 * An engine as its maker draws it, in millimetres. The propeller face is at
 * zero and the mounting face at `length`. `above` and `below` run from the
 * shaft. `scaled` names what was measured off the drawing, not printed on it.
 */
export interface EngineShape {
  length: number;
  width: number;
  above: number;
  below: number;
  /** One upright cylinder, or pairs lying to each side. */
  layout: "single" | "opposed";
  /** The upright cylinder, or the ones on the right and then on the left. */
  cylinders: FinBlock[];
  /** Radius of the shaft housing and of the crankcase, and where each ends. */
  nose: { radius: number; to: number };
  case: { radius: number; to: number };
  /** Out from the shaft to the end of the intake block, on an opposed engine. */
  intake?: number;
  /** Bolt centres: half the upper and lower spacing, and height of each row. */
  mount: { upper: number; lower: number; up: number; down: number };
  /** Length of the standoffs. Zero for a beam mount. */
  standoff: number;
  /** End of each spark plug cap out from the shaft, where the width covers it. */
  plug?: number;
  drawings: string[];
  scaled: string;
}

const SITE = "https://dlengine.com/images/rcengine";
const drawn = (model: string, sheets: number[]) =>
  sheets.map((sheet) => `${SITE}/DLE${model}/DLE${model}cc${sheet}.jpg`);
const SCALED_SINGLE =
  "Overall width, height below the shaft, fins, crankcase and carburettor";
const SCALED_TWIN =
  "Height below the shaft, fins, cylinder stagger, crankcase and carburettor";

const single = (
  aft: number,
  fins: number,
  from: number,
  to: number,
  head: number
): FinBlock[] => [{ aft, fins: [fins, fins], from, to, head }];

/** Two cylinders lying down, the left one `stagger` further forward. */
const pair = (
  aft: number,
  stagger: number,
  fins: [number, number],
  from: number,
  to: number,
  head: number
): FinBlock[] =>
  [1, -1].map((side) => ({
    aft: aft + (side * stagger) / 2,
    fins,
    from,
    to,
    head,
  }));

const beam = { upper: 30, lower: 30, up: 3, down: 3 };

/** Every engine in the catalogue, by the ID that a study stores. */
export const ENGINE_SHAPES: Record<string, EngineShape> = {
  dle20ra: {
    length: 138, width: 71, above: 93, below: 43, layout: "single",
    cylinders: single(68, 53, 49, 76, 93),
    nose: { radius: 17, to: 25 }, case: { radius: 24.5, to: 94 },
    mount: beam, standoff: 0,
    drawings: drawn("20RA", [3, 4]), scaled: SCALED_SINGLE,
  },
  dle30: {
    length: 160, width: 85, above: 110, below: 34.5, layout: "single",
    cylinders: single(85, 64, 57, 90, 110),
    nose: { radius: 18, to: 40 }, case: { radius: 31, to: 100 },
    mount: { upper: 35, lower: 35, up: 27, down: 27 }, standoff: 60,
    drawings: drawn("30", [3, 4]), scaled: SCALED_SINGLE,
  },
  dle35ra: {
    length: 162, width: 95, above: 110, below: 35, layout: "single",
    cylinders: single(87, 64, 58, 91, 110),
    nose: { radius: 18, to: 39 }, case: { radius: 31, to: 102 },
    mount: { upper: 40, lower: 35, up: 27, down: 27 }, standoff: 60,
    drawings: drawn("35RA", [3, 4]),
    scaled: `${SCALED_SINGLE}, lower bolt spacing`,
  },
  dle40: {
    length: 161, width: 180, above: 90, below: 34, layout: "opposed",
    cylinders: pair(88, 12, [52, 54], 48, 75, 90),
    nose: { radius: 18, to: 40 }, case: { radius: 27, to: 133 }, intake: 57,
    mount: { upper: 35, lower: 35, up: 27, down: 27 }, standoff: 25,
    drawings: drawn("40", [3, 4]), scaled: SCALED_TWIN,
  },
  dle55ra: {
    length: 171, width: 109, above: 125, below: 45, layout: "single",
    cylinders: single(91.5, 79, 66, 104, 125),
    nose: { radius: 20.5, to: 39 }, case: { radius: 35, to: 103 },
    mount: { upper: 45, lower: 35, up: 31, down: 35 }, standoff: 68,
    drawings: drawn("55RA", [3, 4]), scaled: SCALED_SINGLE,
  },
  dle60: {
    length: 170, width: 276, above: 92, below: 44, layout: "opposed",
    cylinders: pair(90, 14, [66, 65], 56, 92, 109.5),
    nose: { radius: 20, to: 42 }, case: { radius: 31, to: 145 }, intake: 58,
    mount: { upper: 34, lower: 34, up: 34, down: 34 }, standoff: 25, plug: 138,
    drawings: drawn("60", [3, 4]), scaled: SCALED_TWIN,
  },
  dle61: {
    length: 172, width: 109, above: 126, below: 46, layout: "single",
    cylinders: single(92, 80, 60, 104, 126),
    nose: { radius: 20.5, to: 40 }, case: { radius: 36, to: 104 },
    mount: { upper: 45, lower: 36, up: 31, down: 36 }, standoff: 68,
    drawings: drawn("61", [3, 4]), scaled: SCALED_SINGLE,
  },
  dle65: {
    length: 174, width: 108, above: 126, below: 46, layout: "single",
    cylinders: single(92, 80, 63, 106, 126),
    nose: { radius: 20, to: 54 }, case: { radius: 37, to: 106 },
    mount: { upper: 45, lower: 40, up: 31, down: 36 }, standoff: 68,
    drawings: drawn("65", [1]), scaled: SCALED_SINGLE,
  },
  dle85: {
    length: 200, width: 125, above: 140, below: 49.5, layout: "single",
    cylinders: single(104, 91, 73, 119, 140),
    nose: { radius: 21.5, to: 55 }, case: { radius: 38, to: 120 },
    mount: { upper: 50, lower: 50, up: 38, down: 37 }, standoff: 80,
    drawings: drawn("85", [3, 4]), scaled: SCALED_SINGLE,
  },
  dle111: {
    length: 186, width: 255, above: 114, below: 50, layout: "opposed",
    cylinders: pair(113.5, 19, [80, 80], 60, 105, 127.5),
    nose: { radius: 21.5, to: 66 }, case: { radius: 35, to: 160 }, intake: 70,
    mount: { upper: 35, lower: 35, up: 40, down: 40 }, standoff: 20,
    drawings: drawn("111", [3, 4]), scaled: SCALED_TWIN,
  },
  dle120: {
    length: 186, width: 250, above: 116, below: 49, layout: "opposed",
    cylinders: pair(103, 19, [80, 80], 63, 105, 125),
    nose: { radius: 21.5, to: 64 }, case: { radius: 35, to: 160 }, intake: 72,
    mount: { upper: 35, lower: 35, up: 40, down: 40 }, standoff: 20,
    drawings: drawn("120", [3, 4]), scaled: SCALED_TWIN,
  },
  dle130: {
    length: 181, width: 296.2, above: 114.3, below: 49, layout: "opposed",
    cylinders: pair(113, 20, [80, 80.5], 63, 108, 132.1),
    nose: { radius: 21.5, to: 60 }, case: { radius: 35, to: 160 }, intake: 70,
    mount: { upper: 35, lower: 35, up: 40, down: 40 }, standoff: 15, plug: 148.1,
    drawings: drawn("130", [1]), scaled: SCALED_TWIN,
  },
  dle170: {
    length: 212, width: 288, above: 124, below: 55, layout: "opposed",
    cylinders: pair(119, 20, [89, 89], 70, 120, 144),
    nose: { radius: 22, to: 74 }, case: { radius: 40, to: 186 }, intake: 82,
    mount: { upper: 40, lower: 40, up: 45, down: 45 }, standoff: 20,
    drawings: drawn("170", [3, 4]), scaled: SCALED_TWIN,
  },
  dle222: {
    length: 286, width: 257, above: 116, below: 54, layout: "opposed",
    cylinders: [
      ...pair(113, 20, [78, 79], 62, 105, 128.5),
      ...pair(202, 18, [78, 79], 62, 105, 128.5),
    ],
    nose: { radius: 25, to: 45 }, case: { radius: 38, to: 255 }, intake: 70,
    mount: { upper: 40, lower: 40, up: 45, down: 45 }, standoff: 25,
    drawings: drawn("222", [3, 4]), scaled: SCALED_TWIN,
  },
};

/** The box around an engine, in millimetres. */
export const engineBox = ({
  length,
  width,
  above,
  below,
}: EngineShape): Point => [length, width, above + below];

/**
 * How far the shaft is above the middle of a box around the engine, in
 * millimetres. An upright cylinder puts it below, so the answer is negative.
 */
export function shaftAboveCentre(id: string, heightMm: number) {
  const { above, below } = ENGINE_SHAPES[id];
  return (heightMm * (below - above)) / (2 * (above + below));
}
