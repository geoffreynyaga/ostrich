import { drill, roundedRect, Solid } from "./solids";
import * as T from "three";

export interface Autopilot {
  id: string;
  name: string;
  maker: string;
  /** A bare board, a processor module, or a unit in a case. */
  form: "board" | "module" | "enclosed";
  /** Along the arrow, across it and up. Null where not published. */
  sizeMm: (number | null)[];
  massG: number | null;
  mountingHoles: {
    diameterMm: number | null;
    thread: string | null;
    alongMm: number;
    acrossMm: number;
    firstFromRearMm: number | null;
  } | null;
  /** The processor module on top of a baseboard. */
  module: { sizeMm: number[]; fromFrontMm: number | null } | null;
  source: string[];
  notes: string[];
}

const PLATE = 2;

/** The arrow that points forward, printed on a top face. */
function arrow(body: Solid, aft: number, size: number, top: number) {
  const shape = new T.Shape();
  const at = (x: number, y: number) => [aft + x * size, y * size] as const;
  shape.moveTo(...at(-0.5, 0));
  for (const [x, y] of [[0, 0.4], [0, 0.14], [0.5, 0.14], [0.5, -0.14], [0, -0.14], [0, -0.4]])
    shape.lineTo(...at(x, y));
  // Drawn into the face, so that it stays inside the published height.
  body.slab("white", shape, [top - 0.4, top]);
}

/** Sockets along both long sides, from `low` to `high`. */
function sockets(
  body: Solid,
  [length, width]: number[],
  [low, high]: [number, number]
) {
  const count = Math.max(2, Math.floor((length - 12) / 11));
  for (let i = 0; i < count; i++) {
    const aft = ((i + 0.5) / count - 0.5) * (length - 8);
    for (const side of [-1, 1]) {
      const [a, b] = [side * (width / 2 - 5), (side * width) / 2].sort((m, n) => m - n);
      body.box("white", [aft - 4, a, low], [aft + 4, b, high]);
    }
  }
}

export function autopilot(row: Autopilot): Solid | null {
  if (row.sizeMm.some((side) => side === null)) return null;
  const [length, width, height] = row.sizeMm as number[];
  const root = new Solid(row.id);
  const [low, high] = [-height / 2, height / 2];
  const holes = row.mountingHoles;
  const outline = (corner: number) => {
    const shape = roundedRect(length, width, corner);
    if (!holes) return shape;
    const radius = (holes.diameterMm ?? Number(holes.thread?.slice(1) ?? 2)) / 2;
    const rear =
      length / 2 - (holes.firstFromRearMm ?? (length - holes.alongMm) / 2);
    for (const x of [rear, rear - holes.alongMm])
      for (const y of [-1, 1]) drill(shape, x, (y * holes.acrossMm) / 2, radius);
    return shape;
  };

  if (row.form === "board") {
    const board = low + Math.min(3.5, height * 0.3);
    root.slab("board", outline(2), [board, board + 1.6]);
    const top = board + 1.6;
    root.box("black", [-6, -6, top], [6, 6, top + 1.4]);
    root.box("black", [length * 0.18, -5, low], [length * 0.18 + 8, 5, board]);
    root.box("aluminium", [-length * 0.32, -3, top], [-length * 0.32 + 6, 3, top + 1]);
    const inner = holes ? holes.alongMm - 8 : length;
    sockets(root, [Math.min(length, inner + 4), width], [top, high]);
    arrow(root, -length * 0.05, 5, top + 1.5);
    return root;
  }

  const { module: tier } = row;
  /** Printed arrows end at the published height, just above the case. */
  const roof = high - 0.2;
  const deck = tier ? high - tier.sizeMm[2] : roof;
  const base = low + PLATE;
  root.slab("plastic", outline(3), [low, base]);
  if (holes) {
    const rear =
      length / 2 - (holes.firstFromRearMm ?? (length - holes.alongMm) / 2);
    const aft = rear - holes.alongMm / 2;
    // The case is cut away around each screw, so that the holes stay open.
    root.slab("plastic", roundedRect(holes.alongMm - 7, width - 1, 3), [base, deck], { bevel: 0.8, aft });
    root.slab("plastic", roundedRect(length - 1, holes.acrossMm - 7, 3), [base, deck - 0.5], { bevel: 0.8 });
  } else
    root.slab("plastic", roundedRect(length - 1, width - 1, 3), [base, deck], { bevel: 0.8 });
  sockets(
    root,
    [(holes?.alongMm ?? length) - 6, width],
    [base + 0.5, Math.min(deck - 1, base + 6)]
  );
  if (tier) {
    const [l, w] = tier.sizeMm;
    const aft = tier.fromFrontMm === null ? 0 : -length / 2 + tier.fromFrontMm + l / 2;
    root.slab("black", roundedRect(l, w, 3), [deck, roof], { bevel: 1, aft });
    arrow(root, aft, Math.min(l, w) * 0.5, high);
    return root;
  }
  arrow(root, 0, Math.min(length, width) * 0.45, high);
  return root;
}

export const autopilotNotes = (row: Autopilot) => [
  ...row.notes,
  ...(row.mountingHoles
    ? []
    : ["Mounting holes are not in the source, so none are drawn."]),
  ...(row.module && row.module.fromFrontMm === null
    ? ["Where the module sits on the baseboard is not in the source. It is drawn in the middle."]
    : []),
  "Sockets, chips and rounded edges are drawn to look right.",
];
