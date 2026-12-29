import { boomPairs } from "./boom";
import {
  eachWing,
  type Body,
  type Geometry,
  type Surface,
} from "./designFields";
import { aboveBoom, type Part } from "./equipment";
import { bodyCutAt, cutRing, stationAt } from "./geometry";
import { partsOn } from "./hover";
import type { Face, Point } from "./mesh";
import { sectionLoop, SMOOTH_SECTION } from "./section";
import { sparBetween, sparLine, sparPlaneAxes } from "./spar";
import type { BoomMount } from "./wingFields";
import { MM_PER_M } from "./tube";
import { meetsSkin, wingPoint } from "./wingRoot";
import { REAR_SHARE, rearDepth, rearLine, WALL_MM } from "./wingTubes";

/*
 * Sizes of small fittings, for drawing. They are usual workshop figures. None
 * is a result and none is strength checked.
 */
const SADDLE_LIP_MM = 4;
const SADDLE_CHORD: [number, number] = [0.15, 0.6];
const FRAME_MM = 5;
/** Depth of a frame from the skin inwards, over the smaller side of the body. */
const FRAME_DEPTH = 0.1;
/** Room for the skin outside a frame. */
const FRAME_INSET_MM = 1;
/** Thickness of a peg, over the depth of the wing there. */
const PEG_FILL = 0.3;
const PEG_CHORD = 0.08;

const PLASTIC = "nylon";
const PLYWOOD = "birch";

export interface Joint {
  side: 1 | -1;
  /** Distance out of the boom, in metres. */
  y: number;
  /** Where the joint piece begins and ends, the same without one. */
  span: [number, number];
  mount: BoomMount;
  boomMm: number;
  /** The axis of the boom from front to rear, on its own side. */
  boom: [Point, Point];
  /** The lift motors on it, or the ends of a boom without them. */
  ids: string[];
  /** Whether the joint piece has room between the body and the tip. */
  fits: boolean;
}

const sideName = (side: number) => (side < 0 ? "left" : "right");

/** Names a part of one wing, with the wing itself where there are two. */
export const nameOn = ({ wing }: Geometry, name: string): string =>
  !wing || wing.label === "Wing" ? name : `${wing.label}: ${name}`;

/** What `build` puts into a wing, for every wing there is. */
const inEachWing = <Item extends { name: string }>(
  geometry: Geometry,
  parts: Part[],
  build: (view: Geometry, parts: Part[]) => Item[]
): Item[] =>
  eachWing(geometry).flatMap((view) =>
    build(view, view.wing ? partsOn(view.wing, parts) : parts).map((item) => ({
      ...item,
      name: nameOn(view, item.name),
    }))
  );

/** Where each boom meets the wing, left then right. */
export function jointsOf(
  { wing, body, booms }: Geometry,
  parts: Part[]
): Joint[] {
  if (!wing) return [];
  const tip = wing.stations[wing.stations.length - 1].y;
  return boomPairs(parts, booms).flatMap((pair) => {
    const [{ boomMm, boomMount, jointMm, point }] = pair;
    if (!boomMm || !boomMount) return [];
    const y = Math.abs(point[1]);
    const half = (jointMm ?? 0) / 2 / MM_PER_M;
    return [
      {
        side: point[1] < 0 ? -1 : 1,
        y,
        span: [y - half, y + half],
        mount: boomMount,
        boomMm,
        boom: pair.map((part) => boomPoint(part, boomMm)) as [Point, Point],
        ids: pair.map(({ id }) => id),
        fits: y - half > (body?.width ?? 0) / 2 && y + half < tip,
      },
    ];
  });
}

/** Where the axis of a boom passes under or through a motor. */
function boomPoint(part: Part, boomMm: number): Point {
  const [x, y, z] = part.point;
  return [x, y, z - aboveBoom(part, boomMm) / MM_PER_M];
}

const isSplit = ({ span: [from, to] }: Joint) => to > from;

/** A joint piece that splits the wing, when there is one with room. */
const splitOn = (joints: Joint[], side: 1 | -1) =>
  joints.find((joint) => joint.side === side && joint.fits && isSplit(joint));

const onSide = ([x, y, z]: Point, side: number): Point => [x, side * y, z];

export interface WingTube {
  name: string;
  from: Point;
  to: Point;
  outerMm: number;
  spar: boolean;
}

const HALVES = [-1, 1] as const;

/** Name of one of the pieces a boom and changes of dihedral cut the spar into. */
function pieceName(index: number, count: number): string {
  if (count === 1) return "Wing spar";
  if (index === 0) return "Inner wing spar";
  if (index === count - 1) return "Outer wing spar";
  return count === 3 ? "Middle wing spar" : `Middle wing spar ${index}`;
}

/** The spar of each wing, in the pieces it is cut into. */
export function sparTubes(
  geometry: Geometry,
  parts: Part[],
  outerMm: number
): WingTube[] {
  const { wing } = geometry;
  if (!wing) return [];
  const joints = jointsOf(geometry, parts);
  const from = sparLine(wing)[0][1];
  const tip = wing.stations[wing.stations.length - 1].y;
  return HALVES.flatMap((side) => {
    const joint = splitOn(joints, side);
    /** Room beside a boom for the square end of the tube that stops there. */
    const gap = (y: number) => {
      if (joint?.mount !== "between") return 0;
      const [ax, , az] = sparPlaneAxes(wing, y).axis;
      const endReachMm = (outerMm / 2) * Math.hypot(ax, az);
      return (joint.boomMm / 2 + WALL_MM + endReachMm) / MM_PER_M;
    };
    const lines = joint
      ? [
          sparBetween(wing, from, joint.y - gap(joint.span[0])),
          sparBetween(wing, joint.y + gap(joint.span[1]), tip),
        ]
      : [sparBetween(wing, from, tip)];
    const pieces = lines.flatMap((line) =>
      line.slice(1).map((to, i): [Point, Point] => [line[i], to])
    );
    return pieces.map(([a, b], i) => ({
      name: `${pieceName(i, pieces.length)}, ${sideName(side)}`,
      from: onSide(a, side),
      to: onSide(b, side),
      outerMm,
      spar: true,
    }));
  });
}

/** The spars and any rear tube of every wing. */
export const wingTubes = (
  geometry: Geometry,
  parts: Part[],
  outerMm: number
): WingTube[] =>
  inEachWing(geometry, parts, (view, on) => tubesOf(view, on, outerMm));

function tubesOf(
  geometry: Geometry,
  parts: Part[],
  outerMm: number
): WingTube[] {
  const rear = rearLine(geometry, outerMm);
  return [
    ...sparTubes(geometry, parts, outerMm),
    ...(rear
      ? HALVES.map((side) => ({
          name: `Rear wing tube, ${sideName(side)}`,
          from: onSide(rear.line[0], side),
          to: onSide(rear.line[1], side),
          outerMm: rear.outerMm,
          spar: false,
        }))
      : []),
  ];
}

/** Pegs behind the spar that stop each wing from turning on it. */
export const torquePegs = (geometry: Geometry): WingTube[] =>
  inEachWing(geometry, [], pegsOf);

function pegsOf({ wing, body, thickness }: Geometry): WingTube[] {
  if (!wing?.hold || wing.hold.by === "tubes" || !body || !thickness) return [];
  const { depth, middle } = rearDepth(wing, thickness);
  const from = meetsSkin(wing, body, [REAR_SHARE, middle]);
  const { chord } = wing.stations[0];
  const to = wingPoint(wing, [REAR_SHARE, middle], from[1] + PEG_CHORD * chord);
  return HALVES.map((side) => ({
    name: `Torque peg, ${sideName(side)}`,
    from: onSide(from, side),
    to: onSide(to, side),
    outerMm: PEG_FILL * depth * chord * MM_PER_M,
    spar: false,
  }));
}

/** Aft of the wing root, where the spar and what holds the wing behind it are. */
export function rootReach(wing: Surface, body: Body) {
  const [front] = meetsSkin(wing, body, [0.25, 0]);
  const [rear] = meetsSkin(wing, body, [REAR_SHARE, 0]);
  return { frontX: front, rearX: rear };
}

export interface Fitting {
  name: string;
  kind: "joint" | "saddle" | "frame";
  faces: Face[];
  material: string;
}

/** The strip of faces between two rings. */
const between = (a: Point[], b: Point[]): Face[] =>
  a.map((point, i): Face => {
    const next = (i + 1) % a.length;
    return [point, b[i], b[next], a[next]];
  });

/** A flat ring inside the skin of the body. */
function frameAt(body: Body, x: number): Face[] {
  const cut = bodyCutAt(body, x - body.noseX);
  const ringOf = (inset: number) => {
    const [width, height] = [cut.width, cut.height].map((n) => n - 2 * inset);
    const radius = cut.radius === null ? null : Math.max(0, cut.radius - inset);
    return cutRing({ ...cut, width, height, radius }, 48);
  };
  const inset = FRAME_INSET_MM / MM_PER_M;
  const outer = ringOf(inset);
  const inner = ringOf(inset + FRAME_DEPTH * Math.min(body.width, body.height));
  const [front, rear] = [-1, 1].map((end) =>
    [outer, inner].map((ring) =>
      ring.map(([y, z]): Point => [
        x + (end * FRAME_MM) / 2 / MM_PER_M,
        y,
        cut.centre + z,
      ])
    )
  );
  return [
    ...between(front[0], front[1]),
    ...between(front[1], rear[1]),
    ...between(rear[1], rear[0]),
    ...between(rear[0], front[0]),
  ];
}

/** The frames that carry the bending of the wings around the body. */
export const bodyFrames = (geometry: Geometry): Fitting[] =>
  inEachWing(geometry, [], framesOf);

function framesOf({ wing, body }: Geometry): Fitting[] {
  if (!wing || !body || wing.hold?.by !== "frames") return [];
  const { frontX, rearX } = rootReach(wing, body);
  return [
    ["Front wing frame", frontX] as const,
    ["Rear wing frame", rearX] as const,
  ]
    .filter(([, x]) => x > body.noseX && x < body.noseX + body.length)
    .map(([name, x]) => ({
      name,
      kind: "frame",
      faces: frameAt(body, x),
      material: PLYWOOD,
    }));
}

/** A length of the wing itself as one solid, for the joint piece. */
function sliceFaces(
  wing: Surface,
  thickness: number,
  span: [number, number],
  side: 1 | -1
): Face[] {
  const loop = sectionLoop(
    wing.airfoil,
    thickness,
    SMOOTH_SECTION,
    wing.incidenceDeg
  );
  const [inner, outer] = span.map((y) =>
    loop.map((on) => onSide(wingPoint(wing, on, y), side))
  );
  const faces = [...between(inner, outer), [...inner].reverse(), outer];
  return side > 0 ? faces : faces.map((face) => [...face].reverse());
}

const SADDLE_STEPS = { x: 10, y: 8 };

/**
 * A block between the underside of the wing and the top half of a boom. Null
 * when the boom is not clear below the wing.
 */
function saddleFaces(
  wing: Surface,
  thickness: number,
  { side, y, boomMm, boom: [front, rear] }: Joint
): Face[] | null {
  const loop = sectionLoop(
    wing.airfoil,
    thickness,
    SMOOTH_SECTION,
    wing.incidenceDeg
  );
  const tail = loop.findIndex(([x]) => x === 1);
  const lower = [loop[0], ...loop.slice(tail).reverse()];
  const radius = boomMm / 2 / MM_PER_M;
  const { x: edge, chord } = stationAt(wing.stations, y);
  const xs = Array.from(
    { length: SADDLE_STEPS.x + 1 },
    (_, i) =>
      edge +
      chord *
        (SADDLE_CHORD[0] +
          (i / SADDLE_STEPS.x) * (SADDLE_CHORD[1] - SADDLE_CHORD[0]))
  );
  const lip = SADDLE_LIP_MM / MM_PER_M;
  const offs = [
    -radius - lip,
    ...Array.from(
      { length: SADDLE_STEPS.y + 1 },
      (_, i) => -radius * Math.cos((i / SADDLE_STEPS.y) * Math.PI)
    ),
    radius + lip,
  ];
  const under = (x: number, out: number) => {
    const at = stationAt(wing.stations, out);
    const along = (x - at.x) / at.chord;
    const i = Math.max(
      1,
      lower.findIndex(([share]) => share >= along)
    );
    const [a, b] = [lower[i - 1], lower[i]];
    const share = (along - a[0]) / (b[0] - a[0]);
    const up = a[1] + share * (b[1] - a[1]);
    return wingPoint(wing, [along, up], out)[2];
  };
  const top = xs.map((x) =>
    offs.map((off): Point => [x, side * (y + off), under(x, y + off)])
  );
  const bottom = xs.map((x) => {
    const axis =
      front[2] + ((x - front[0]) / (rear[0] - front[0])) * (rear[2] - front[2]);
    return offs.map((off): Point => [
      x,
      side * (y + off),
      axis + Math.sqrt(Math.max(0, radius ** 2 - off ** 2)),
    ]);
  });
  if (top.some((row, i) => row.some((at, j) => at[2] <= bottom[i][j][2])))
    return null;
  const last = offs.length - 1;
  const sheet = (rows: Point[][], up: boolean): Face[] =>
    rows.slice(1).flatMap((row, i) =>
      row.slice(1).flatMap((c, j) => {
        const quad = [rows[i][j], row[j], c, rows[i][j + 1]];
        const [p, q, r, s] = up ? quad : [...quad].reverse();
        return [
          [p, q, r],
          [p, r, s],
        ];
      })
    );
  const wall = (upper: Point[], beneath: Point[]): Face[] =>
    upper.slice(1).map((b, i) => [upper[i], b, beneath[i + 1], beneath[i]]);
  const column = (rows: Point[][], j: number) => rows.map((row) => row[j]);
  const faces = [
    ...sheet(top, true),
    ...sheet(bottom, false),
    ...wall([...top[0]], bottom[0]),
    ...wall(
      [...top[xs.length - 1]].reverse(),
      [...bottom[xs.length - 1]].reverse()
    ),
    ...wall(column(top, 0).reverse(), column(bottom, 0).reverse()),
    ...wall(column(top, last), column(bottom, last)),
  ];
  return side > 0 ? faces : faces.map((face) => [...face].reverse());
}

/** Joint pieces inside the wing, and saddles under it. */
export const jointFittings = (geometry: Geometry, parts: Part[]): Fitting[] =>
  inEachWing(geometry, parts, fittingsOf);

function fittingsOf(geometry: Geometry, parts: Part[]): Fitting[] {
  const { wing, thickness } = geometry;
  if (!wing || !thickness) return [];
  return jointsOf(geometry, parts).flatMap((joint): Fitting[] => {
    const { side, span, mount } = joint;
    const saddle =
      mount === "under" ? saddleFaces(wing, thickness, joint) : null;
    return [
      ...(joint.fits && isSplit(joint)
        ? [
            {
              name: `Wing joint piece, ${sideName(side)}`,
              kind: "joint" as const,
              faces: sliceFaces(wing, thickness, span, side),
              material: PLASTIC,
            },
          ]
        : []),
      ...(saddle
        ? [
            {
              name: `Boom saddle, ${sideName(side)}`,
              kind: "saddle" as const,
              faces: saddle,
              material: PLASTIC,
            },
          ]
        : []),
    ];
  });
}

/** Lengths of wing between the body, the joint piece and the tip. */
export interface WingPiece {
  name: string;
  side: 1 | -1 | null;
  /** From the skin of the body when null. */
  span: [number | null, number];
}

/** The wing as it is built. One part runs across when there is no body. */
export function wingPieces(geometry: Geometry, parts: Part[]): WingPiece[] {
  const { wing, body } = geometry;
  if (!wing) return [];
  const tip = wing.stations[wing.stations.length - 1].y;
  const joints = jointsOf(geometry, parts);
  const attached = body !== null && body.width / 2 < tip;
  const cuts = HALVES.map((side) => ({ side, joint: splitOn(joints, side) }));
  const [left, right] = cuts.map(({ joint }) => joint);
  if (!attached && !left && !right)
    return [{ name: "Wing", side: null, span: [0, tip] }];
  if (!attached && left?.span[0] === right?.span[0] && left && right)
    return [
      { name: "Inner wing", side: null, span: [0, left.span[0]] },
      ...cuts.map(({ side, joint }) => ({
        name: `Outer wing, ${sideName(side)}`,
        side,
        span: [joint!.span[1], tip] as [number, number],
      })),
    ];
  return cuts.flatMap(({ side, joint }): WingPiece[] => {
    const root = attached ? null : 0;
    const named = (name: string) => `${name}, ${sideName(side)}`;
    return joint
      ? [
          {
            name: named("Inner wing"),
            side,
            span: [root, joint.span[0]],
          },
          { name: named("Outer wing"), side, span: [joint.span[1], tip] },
        ]
      : [{ name: named("Wing"), side, span: [root, tip] }];
  });
}
