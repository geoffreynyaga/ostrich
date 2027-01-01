import * as T from "three";

import type { Point } from "../model/mesh";
import { cutLoops, type CutPoint } from "../model/sectionCut";

const INK = 0x14171a;

/** The corners of every triangle in a solid, where it stands. */
function cornersOf(mesh: T.Mesh): Point[] {
  mesh.updateWorldMatrix(true, false);
  const { index } = mesh.geometry;
  const at = mesh.geometry.getAttribute("position");
  const corner = new T.Vector3();
  return Array.from({ length: index?.count ?? at.count }, (_, i) =>
    corner
      .fromBufferAttribute(at, index ? index.getX(i) : i)
      .applyMatrix4(mesh.matrixWorld)
      .toArray()
  );
}

/** Where the solids of a group are cut, by the name of each. */
export const cutsIn = (group: T.Group, cutM: number) =>
  group.children
    .filter((child): child is T.Mesh => child instanceof T.Mesh)
    .map((mesh) => ({
      name: mesh.name,
      color:
        mesh.material instanceof T.MeshStandardMaterial
          ? mesh.material.color.getHex()
          : 0x5a6068,
      loops: cutLoops(cornersOf(mesh), cutM),
    }))
    .filter(({ loops }) => loops.length > 0);

/** One cut face, just in front of what it was cut from. */
export function cutFace(
  loops: CutPoint[][],
  cutM: number,
  { color, opacity }: { color: number; opacity: number }
): T.Object3D[] {
  const flat = (x: number, z: number) => new T.Vector3(x, cutM - 1e-4, z);
  return loops.flatMap((loop) => {
    const edge = new T.LineLoop(
      new T.BufferGeometry().setFromPoints(loop.map(([x, z]) => flat(x, z))),
      new T.LineBasicMaterial({ color: INK, transparent: true })
    );
    edge.renderOrder = 4;
    if (!opacity) return [edge];
    const shape = new T.ShapeGeometry(
      new T.Shape(loop.map(([x, z]) => new T.Vector2(x, z)))
    );
    const at = shape.getAttribute("position");
    for (let i = 0; i < at.count; i++)
      at.setXYZ(i, at.getX(i), cutM - 1e-4, at.getY(i));
    const face = new T.Mesh(
      shape,
      new T.MeshBasicMaterial({
        color,
        opacity,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
      })
    );
    face.renderOrder = 1;
    return [face, edge];
  });
}
