import * as T from "three";
import { Solid } from "./solids";

export interface Motor {
  id: string;
  name: string;
  maker: string;
  diameterMm: number;
  lengthMm: number;
  bodyLengthMm: number | null;
  massG: number;
  slots: number;
  poles: number;
  shaftMm: { inner: number | null; outer: number | null };
  style: "long-can" | "pancake";
  mountingHoles: null;
  source: string;
  notes: string[];
}

/** Share of the length that the shaft takes where the maker gives only one. */
const SHAFT_SHARE = 0.25;
const SPOKES = 8;

/** An outrunner with its bell and shaft in a part of their own. */
export function motor(row: Motor): Solid {
  const root = new Solid(row.id);
  const [r, half] = [row.diameterMm / 2, row.lengthMm / 2];
  const long = row.style === "long-can";
  const shaft = (row.shaftMm.outer ?? row.shaftMm.inner ?? row.diameterMm * 0.13) / 2;
  const bodyLength =
    row.bodyLengthMm ?? row.lengthMm * (long ? 1 - SHAFT_SHARE : 1);
  const front = half - bodyLength;
  const base = Math.min(6, bodyLength * 0.14);
  const gap = Math.min(2, bodyLength * 0.05);
  const mounting = half - base;

  // The mount, with one screw to each arm.
  root.round("black", [mounting, half], r * 0.42);
  for (let arm = 0; arm < 4; arm++) {
    const turn = (arm / 4) * 2 * Math.PI + Math.PI / 4;
    root.add(
      "black",
      new T.BoxGeometry(base * 0.7, r * 0.92, r * 0.3)
        .translate(half - base * 0.35, r * 0.46, 0)
        .rotateX(turn)
    );
    root.round("steel", [mounting - 0.6, half - 0.2], r * 0.07, {
      y: Math.cos(turn) * r * 0.62,
      z: Math.sin(turn) * r * 0.62,
      sides: 12,
    });
  }
  const crown = Math.min(6, bodyLength * 0.16);
  const [coilFrom, coilTo] = [front + crown + gap, mounting - gap];
  root.round("aluminium", [coilFrom, mounting], r * 0.36);
  for (let slot = 0; slot < row.slots; slot++) {
    const turn = (slot / row.slots) * 2 * Math.PI;
    const wide = ((2 * Math.PI * 0.58) / row.slots) * r * 0.62;
    root.add(
      "copper",
      new T.BoxGeometry(coilTo - coilFrom, r * 0.4, wide)
        .translate((coilFrom + coilTo) / 2, r * 0.56, 0)
        .rotateX(turn)
    );
    root.add(
      "steel",
      new T.BoxGeometry((coilTo - coilFrom) * 0.72, r * 0.06, wide * 1.6)
        .translate((coilFrom + coilTo) / 2, r * 0.79, 0)
        .rotateX(turn)
    );
  }

  const turning = root.moving("turning", [0, 0, 0]);
  const skirt = mounting - gap;
  turning.turned("black", [
    [front + crown * 0.4, r * 0.9],
    [front + crown, r],
    [skirt, r],
    [skirt, r * 0.94],
    [front + crown, r * 0.94],
    [front + crown * 0.4, r * 0.84],
    [front + crown * 0.4, r * 0.9],
  ]);
  for (let pole = 0; pole < row.poles; pole++)
    turning.add(
      "steel",
      new T.BoxGeometry(skirt - front - crown * 1.6, r * 0.07, (4.6 / row.poles) * r)
        .translate((skirt + front + crown * 1.6) / 2, r * 0.885, 0)
        .rotateX((pole / row.poles) * 2 * Math.PI)
    );
  for (let spoke = 0; spoke < SPOKES; spoke++)
    turning.add(
      "black",
      new T.BoxGeometry(crown * 0.7, r * 0.72, r * 0.13)
        .translate(front + crown * 0.65, r * 0.52, 0)
        .rotateX((spoke / SPOKES) * 2 * Math.PI)
    );
  // Set back a little, so that the shaft and screws show on its face.
  turning.round("aluminium", [front + 0.3, front + crown], r * 0.26);
  turning.round("steel", [front, mounting], shaft);
  if (long) {
    turning.round("steel", [-half, front], shaft);
    turning.round("aluminium", [front - (front + half) * 0.45, front], r * 0.26, {
      front: shaft * 1.4,
    });
  } else
    for (let hole = 0; hole < 4; hole++) {
      const turn = (hole / 4) * 2 * Math.PI;
      turning.round("steel", [front, front + crown * 0.4], r * 0.035, {
        y: Math.cos(turn) * r * 0.18,
        z: Math.sin(turn) * r * 0.18,
        sides: 10,
      });
    }
  return root;
}

export const motorNotes = (row: Motor) => [
  ...(row.style === "long-can" && row.bodyLengthMm === null
    ? ["The maker gives one length. The shaft is drawn as a quarter of it."]
    : []),
  ...(row.shaftMm.outer === null
    ? ["The shaft at the propeller is not published. It is drawn to look right."]
    : []),
  "Mount, bell openings and hub are drawn to look right.",
];
