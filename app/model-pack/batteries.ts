import { roundedRect, Solid } from "./solids";

export interface Battery {
  id: string;
  name: string;
  maker: string;
  chemistry: string;
  /** Cells in series, and strings in parallel inside the pack. */
  cells: number;
  parallel: number;
  capacityMah: number;
  nominalV: number | null;
  ratingC: number | null;
  continuousA: number | null;
  pulseA: number | null;
  connector: string | null;
  sizeMm: [number, number, number];
  massG: number;
  source: string;
  notes: string[];
}

/** Packs sold in a hard case with a battery management board. */
const CASED = /Plus|Pro|4\.0 14S|Neo/;

/** A pack without its leads, which the published size leaves out. */
export function battery(row: Battery): Solid {
  const root = new Solid(row.id);
  const [length, width, height] = row.sizeMm;
  const [low, high] = [-height / 2, height / 2];
  const cased = CASED.test(`${row.maker} ${row.name}`);
  const corner = Math.min(width, height) * (cased ? 0.08 : 0.12);
  const rear = length / 2;
  const cap = Math.min(length * 0.08, 12);
  root.slab(cased ? "plastic" : "wrap", roundedRect(length - 1, width - 0.6, corner), [low, high - 0.3], {
    bevel: corner * 0.5,
    aft: -0.5,
  });
  root.slab("label", roundedRect(length * 0.62, width * 0.72, corner * 0.5), [high - 0.4, high], { aft: -length * 0.08 });
  if (cased) {
    root.box("black", [rear - cap, -width * 0.36, low + height * 0.12], [rear - 0.4, width * 0.36, high - height * 0.12]);
    for (let i = 0; i < 4; i++)
      root.box("white", [rear - 0.5, width * (0.04 + i * 0.06), high - height * 0.24], [rear, width * (0.07 + i * 0.06), high - height * 0.2]);
    for (let i = 1; i < row.cells / 2; i++) {
      const aft = (i / (row.cells / 2) - 0.5) * length * 0.86;
      for (const side of [-1, 1])
        root.box("black", [aft - 1, side * (width / 2 - 0.3) - 0.3, low + height * 0.2], [aft + 1, side * (width / 2 - 0.3) + 0.3, high - height * 0.2]);
    }
  } else
    root.box("black", [rear - cap, -width * 0.42, low + height * 0.1], [rear - 0.4, width * 0.42, high - height * 0.14]);
  const radius = Math.min(4.5, height * 0.12);
  root.round("red", [rear - 0.5, rear], radius, { y: -width * 0.16, sides: 20 });
  root.round("gold", [rear - 0.5, rear], radius, { y: width * 0.16, sides: 20 });
  return root;
}

export const batteryNotes = (row: Battery) => [
  ...row.notes,
  "Leads and plugs are outside the published size, so they are not drawn.",
  "Label, end cap and terminals are drawn to look right.",
];
