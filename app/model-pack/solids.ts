import * as T from "three";
import {
  mergeGeometries,
  mergeVertices,
} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Finish } from "./finishes";

/** Aft, right and up, in millimetres. Parts face negative X, as in the app. */
export type Mm = [number, number, number];

/** How finely positions are kept, so that the pack compresses well. */
const STEP_M = 2 ** -18;

export interface Piece {
  finish: Finish;
  geometry: T.BufferGeometry;
}

/** One node of a model: solids grouped by finish, with any moving parts. */
export class Solid {
  private readonly shapes = new Map<Finish, T.BufferGeometry[]>();
  readonly children: Solid[] = [];

  constructor(
    readonly name: string,
    readonly at: Mm = [0, 0, 0]
  ) {}

  /** A part that turns about its own origin. */
  moving(name: string, at: Mm) {
    const child = new Solid(name, at);
    this.children.push(child);
    return child;
  }

  add(finish: Finish, shape: T.BufferGeometry) {
    const flat = shape.index ? shape.toNonIndexed() : shape.clone();
    flat.deleteAttribute("uv");
    this.shapes.set(finish, [...(this.shapes.get(finish) ?? []), flat]);
    shape.dispose();
  }

  box(finish: Finish, from: Mm, to: Mm) {
    const size = to.map((end, i) => end - from[i]) as Mm;
    const middle = to.map((end, i) => (end + from[i]) / 2) as Mm;
    this.add(finish, new T.BoxGeometry(...size).translate(...middle));
  }

  /** A round part along X, `front` wide where it starts. */
  round(
    finish: Finish,
    [from, to]: [number, number],
    back: number,
    { front = back, y = 0, z = 0, sides = 32 } = {}
  ) {
    this.add(
      finish,
      new T.CylinderGeometry(front, back, to - from, sides)
        .rotateZ(Math.PI / 2)
        .translate((from + to) / 2, y, z)
    );
  }

  /** A round part from `at`, standing along Y or Z. */
  post(finish: Finish, axis: "y" | "z", at: Mm, length: number, radius: number, sides = 24) {
    const shape = new T.CylinderGeometry(radius, radius, Math.abs(length), sides);
    if (axis === "z") shape.rotateX(Math.PI / 2);
    const middle: Mm = [...at];
    middle[axis === "y" ? 1 : 2] += length / 2;
    this.add(finish, shape.translate(...middle));
  }

  /** A profile of [along X, radius] points turned about the X axis. */
  turned(finish: Finish, profile: [number, number][], sides = 48) {
    const points = profile.map(([x, r]) => new T.Vector2(r, -x)).reverse();
    this.add(
      finish,
      new T.LatheGeometry(points, sides).rotateZ(Math.PI / 2).toNonIndexed()
    );
  }

  /** A flat outline in X and Y, from one height to another. */
  slab(
    finish: Finish,
    outline: T.Shape,
    [from, to]: [number, number],
    { bevel = 0, aft = 0 } = {}
  ) {
    this.add(
      finish,
      new T.ExtrudeGeometry(outline, {
        depth: to - from - 2 * bevel,
        bevelEnabled: bevel > 0,
        bevelSize: bevel,
        bevelOffset: -bevel,
        bevelThickness: bevel,
        bevelSegments: 2,
        curveSegments: 6,
      }).translate(aft, 0, from + bevel)
    );
  }

  /** The solids in the glTF frame and in metres, one geometry per finish. */
  pieces(): Piece[] {
    return [...this.shapes].map(([finish, shapes]) => {
      const merged = mergeGeometries(shapes)!;
      const place = merged.getAttribute("position");
      const normal = merged.getAttribute("normal");
      const snap = (mm: number) => Math.round(mm / 1000 / STEP_M) * STEP_M + 0;
      for (let i = 0; i < place.count; i++) {
        const p = toGltf([place.getX(i), place.getY(i), place.getZ(i)]);
        place.setXYZ(i, ...(p.map(snap) as Mm));
        const n = toGltf([normal.getX(i), normal.getY(i), normal.getZ(i)]);
        normal.setXYZ(i, ...(n.map((part) => Math.round(part * 127) / 127 + 0) as Mm));
      }
      return { finish, geometry: mergeVertices(merged, STEP_M / 2) };
    });
  }
}

/** From aft, right, up to the glTF frame, which has Y up and Z forward. */
export const toGltf = ([aft, right, up]: Mm): Mm => [-right, up, -aft];

/** A rectangle with round corners about the origin, along X and Y. */
export function roundedRect(length: number, width: number, corner: number) {
  const [l, w] = [length / 2, width / 2];
  const r = Math.min(corner, l, w);
  const shape = new T.Shape();
  shape.moveTo(-l + r, -w).lineTo(l - r, -w);
  shape.absarc(l - r, -w + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(l, w - r).absarc(l - r, w - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-l + r, w).absarc(-l + r, w - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-l, -w + r).absarc(-l + r, -w + r, r, Math.PI, 1.5 * Math.PI, false);
  return shape;
}

export function drill(shape: T.Shape, x: number, y: number, radius: number) {
  shape.holes.push(new T.Path().absarc(x, y, radius, 0, 2 * Math.PI, true));
}
