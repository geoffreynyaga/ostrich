import * as T from "three";
import { nacaSection } from "../src/domain/naca";
import { Solid } from "./solids";
import type { Finish } from "./finishes";

export interface Propeller {
  id: string;
  manufacturer: string;
  series: string;
  name: string;
  diameterIn: number;
  pitchIn: number;
  bladeCount: number | null;
  weightG: number | null;
  rotation: string[] | null;
  productUrl: string;
}

export const MM_PER_INCH = 25.4;

/** Chord over radius from r/R 0.15 to 1 in steps of 0.05, from UIUC. */
const PLANFORMS = {
  "apce_10x5": [0.13, 0.149, 0.173, 0.189, 0.197, 0.201, 0.2, 0.194, 0.186, 0.174, 0.16, 0.145, 0.128, 0.112, 0.096, 0.081, 0.061, 0.041],
  "apcsf_10x4.7": [0.109, 0.132, 0.156, 0.176, 0.193, 0.206, 0.216, 0.223, 0.226, 0.225, 0.219, 0.21, 0.197, 0.179, 0.157, 0.13, 0.087, 0.042],
  "apcsp_10x6": [0.169, 0.161, 0.157, 0.153, 0.152, 0.154, 0.157, 0.161, 0.164, 0.166, 0.166, 0.162, 0.154, 0.14, 0.121, 0.094, 0.057, 0.019],
  "mae_10x7": [0.15, 0.158, 0.164, 0.168, 0.17, 0.172, 0.175, 0.177, 0.176, 0.172, 0.165, 0.156, 0.144, 0.133, 0.121, 0.11, 0.089, 0.067],
  "ma_11x7": [0.15, 0.145, 0.147, 0.152, 0.157, 0.159, 0.16, 0.159, 0.158, 0.156, 0.152, 0.146, 0.14, 0.133, 0.124, 0.115, 0.102, 0.089],
  "magf_10x6": [0.144, 0.149, 0.159, 0.166, 0.169, 0.17, 0.171, 0.171, 0.169, 0.168, 0.165, 0.16, 0.154, 0.146, 0.138, 0.128, 0.111, 0.093],
} as const;
type Planform = keyof typeof PLANFORMS;

export const planformUrl = (name: Planform) =>
  `https://m-selig.ae.illinois.edu/props/volume-1/data/${name}_geom.txt`;

/** The measured blade nearest in kind, and whether it is the same series. */
export function bladeOf({ manufacturer, series }: Pick<Propeller, "manufacturer" | "series">): {
  planform: Planform;
  finish: Finish;
  measured: boolean;
} {
  if (manufacturer === "APC") {
    if (series === "Slow Flyer")
      return { planform: "apcsf_10x4.7", finish: "nylon", measured: true };
    if (series === "Internal Combustion")
      return { planform: "apcsp_10x6", finish: "nylon", measured: true };
    return {
      planform: "apce_10x5",
      finish: "nylon",
      measured: series === "Thin Electric",
    };
  }
  if (manufacturer === "Master Airscrew") {
    if (series.startsWith("Electric"))
      return { planform: "mae_10x7", finish: "nylon", measured: true };
    if (series.startsWith("GF"))
      return { planform: "magf_10x6", finish: "nylon", measured: true };
    const wood = series.startsWith("Wood");
    return { planform: "ma_11x7", finish: wood ? "wood" : "nylon", measured: false };
  }
  if (manufacturer === "T-Motor")
    return { planform: "apce_10x5", finish: "carbon", measured: false };
  const wood = manufacturer === "Generic" || /^PJ(A|M|N|WW|D)/.test(series);
  return { planform: "magf_10x6", finish: wood ? "wood" : "carbon", measured: false };
}

/** One file serves every propeller of the same blade, size and blade count. */
export function propellerFile(row: Propeller) {
  const { planform, finish } = bladeOf(row);
  const text = (value: number) => String(value).replace(".", "_");
  return `propellers/${planform.split("_")[0]}-${finish}-${text(row.diameterIn)}x${text(row.pitchIn)}-${row.bladeCount ?? 2}.glb`;
}

const SECTION = (() => {
  const { upperX, upperY, lowerX, lowerY } = nacaSection("4412").coordinates;
  const steps = 7;
  /** Closer together at the nose, where the section curves most. */
  const at = Array.from({ length: steps + 1 }, (_, i) => (i / steps) ** 1.7);
  const pick = (xs: number[], ys: number[]) =>
    at.map((x) => {
      const near = xs.reduce(
        (best, value, i) => (Math.abs(value - x) < Math.abs(xs[best] - x) ? i : best),
        0
      );
      return [xs[near], ys[near]];
    });
  const top = pick(upperX, upperY);
  return [...top, ...pick(lowerX, lowerY).slice(1, -1).reverse()];
})();

function blade(radius: number, pitch: number, chords: readonly number[], root: number) {
  const points: number[] = [];
  const faces: number[] = [];
  const stations = [root, ...chords.map((_, i) => 0.15 + i * 0.05)];
  stations.forEach((at, i) => {
    const chord = radius * chords[Math.max(0, i - 1)] * (i ? 1 : 0.8);
    const angle = Math.atan(pitch / (2 * Math.PI * Math.max(at, 0.12) * radius));
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const thick = 1.7 - 0.95 * at;
    for (const [along, out] of SECTION) {
      const [e, t] = [(0.4 - along) * chord, out * thick * chord];
      points.push(-e * sin - t * cos, at * radius, e * cos - t * sin);
    }
  });
  const round = SECTION.length;
  for (let i = 0; i < stations.length - 1; i++)
    for (let j = 0; j < round; j++) {
      const next = (j + 1) % round;
      const [a, b] = [i * round + j, i * round + next];
      faces.push(a, b, b + round, a, b + round, a + round);
    }
  const tip = (stations.length - 1) * round;
  for (let j = 1; j < round - 1; j++) faces.push(tip, tip + j, tip + j + 1);
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

/** A propeller with the back of its hub at the origin, turning about X. */
export function propeller(row: Propeller): Solid {
  const root = new Solid(row.id);
  const radius = (row.diameterIn * MM_PER_INCH) / 2;
  const { planform, finish } = bladeOf(row);
  const count = row.bladeCount ?? 2;
  const [hub, depth, bore] = [radius * 0.075, radius * 0.07, radius * 0.022];
  const middle = -depth / 2;
  for (let i = 0; i < count; i++)
    root.add(
      finish,
      blade(radius, row.pitchIn * MM_PER_INCH, PLANFORMS[planform], 0.05)
        .rotateX((i / count) * 2 * Math.PI)
        .translate(middle, 0, 0)
    );
  root.moving("hub", [0, 0, 0]).turned(finish, [
    [-depth, bore], [-depth, hub * 0.9], [-depth * 0.9, hub],
    [-depth * 0.1, hub], [0, hub * 0.9], [0, bore], [-depth, bore],
  ], 32);
  return root;
}

export function propellerNotes(row: Propeller) {
  const { planform, measured } = bladeOf(row);
  return [
    measured
      ? "Blade outline from a UIUC measurement of one size in this series."
      : "Blade outline borrowed from a UIUC measurement of another propeller.",
    `Outline: ${planformUrl(planform)}`,
    ...(row.bladeCount === null
      ? ["The blade count is not published. Two are drawn."]
      : []),
    "Twist follows the pitch. Section, hub and bore are drawn to look right.",
  ];
}
