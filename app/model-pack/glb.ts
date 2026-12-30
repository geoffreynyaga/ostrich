import * as T from "three";
import { FINISHES, type Finish } from "./finishes";
import { toGltf, type Solid } from "./solids";

const FLOAT = 5126;
const BYTE = 5120;
const [SHORT, INT] = [5123, 5125];
const [VERTICES, INDICES] = [34962, 34963];

/** Writes a model as binary glTF. The same model always gives the same bytes. */
export function writeGlb(root: Solid): Uint8Array {
  const chunks: Uint8Array[] = [];
  let length = 0;
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  const meshes: object[] = [];
  const nodes: object[] = [];
  const finishes: Finish[] = [];

  const store = (
    data: Uint8Array,
    target: number,
    accessor: object,
    byteStride?: number
  ) => {
    bufferViews.push({
      buffer: 0, byteOffset: length, byteLength: data.length, target, byteStride,
    });
    const padded = new Uint8Array(Math.ceil(data.length / 4) * 4);
    padded.set(data);
    chunks.push(padded);
    length += padded.length;
    accessors.push({ bufferView: bufferViews.length - 1, ...accessor });
    return accessors.length - 1;
  };

  const primitive = (finish: Finish, geometry: T.BufferGeometry) => {
    const place = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const index = geometry.index!;
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const packed = new Int8Array(place.count * 4);
    for (let i = 0; i < place.count; i++)
      packed.set(
        [normal.getX(i), normal.getY(i), normal.getZ(i)].map((n) => Math.round(n * 127)),
        i * 4
      );
    const wide = place.count > 65535;
    const order = wide
      ? Uint32Array.from(index.array)
      : Uint16Array.from(index.array);
    if (!finishes.includes(finish)) finishes.push(finish);
    return {
      attributes: {
        POSITION: store(
          new Uint8Array(Float32Array.from(place.array).buffer), VERTICES,
          { componentType: FLOAT, count: place.count, type: "VEC3", min: min.toArray(), max: max.toArray() }
        ),
        NORMAL: store(
          new Uint8Array(packed.buffer), VERTICES,
          { componentType: BYTE, normalized: true, count: place.count, type: "VEC3" }, 4
        ),
      },
      indices: store(
        new Uint8Array(order.buffer), INDICES,
        { componentType: wide ? INT : SHORT, count: index.count, type: "SCALAR" }
      ),
      material: finishes.indexOf(finish),
    };
  };

  const node = (solid: Solid): number => {
    const primitives = solid
      .pieces()
      .map(({ finish, geometry }) => primitive(finish, geometry));
    if (primitives.length) meshes.push({ name: solid.name, primitives });
    const mesh = primitives.length ? meshes.length - 1 : undefined;
    const children = solid.children.map(node);
    nodes.push({
      name: solid.name,
      mesh,
      translation: solid.at.some(Boolean)
        ? toGltf(solid.at).map((mm) => mm / 1000 + 0)
        : undefined,
      children: children.length ? children : undefined,
    });
    return nodes.length - 1;
  };

  const top = node(root);
  const json = {
    asset: { version: "2.0", generator: "Ostrich model pack" },
    extensionsUsed: ["KHR_mesh_quantization"],
    extensionsRequired: ["KHR_mesh_quantization"],
    scene: 0,
    scenes: [{ nodes: [top] }],
    nodes,
    meshes,
    materials: finishes.map((finish) => {
      const [color, metallicFactor, roughnessFactor] = FINISHES[finish];
      const { r, g, b } = new T.Color(color);
      return {
        name: finish,
        pbrMetallicRoughness: {
          baseColorFactor: [r, g, b, 1].map((part) => Number(part.toFixed(4))),
          metallicFactor,
          roughnessFactor,
        },
      };
    }),
    accessors,
    bufferViews,
    buffers: [{ byteLength: length }],
  };

  const text = new TextEncoder().encode(JSON.stringify(json));
  const textLength = Math.ceil(text.length / 4) * 4;
  const file = new Uint8Array(12 + 8 + textLength + 8 + length);
  const view = new DataView(file.buffer);
  const words = (at: number, ...values: number[]) =>
    values.forEach((value, i) => view.setUint32(at + 4 * i, value, true));
  words(0, 0x46546c67, 2, file.length, textLength, 0x4e4f534a);
  file.fill(0x20, 20, 20 + textLength).set(text, 20);
  words(20 + textLength, length, 0x004e4942);
  let at = 28 + textLength;
  for (const chunk of chunks) {
    file.set(chunk, at);
    at += chunk.length;
  }
  return file;
}
