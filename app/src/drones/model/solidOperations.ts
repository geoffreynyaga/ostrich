import type { ManifoldToplevel, Manifold } from "manifold-3d";
import type { Face, Point } from "./mesh";
import type { FeatureBody } from "./features";

let kernel: ManifoldToplevel | undefined;
let loading: Promise<void> | undefined;
export const kernelReady = () => !!kernel;

/** Load only for a sketch session or a file containing Boolean features. */
export function loadSolidKernel(wasmUrl?: string) {
  return (loading ??= (async () => {
    const { default: init } = await import("manifold-3d");
    const url =
      wasmUrl ?? (await import("manifold-3d/manifold.wasm?url")).default;
    const api = await init({ locateFile: () => url });
    api.setup();
    kernel = api;
  })().catch((error) => {
    loading = undefined;
    throw error;
  }));
}

function ingest(api: ManifoldToplevel, faces: Face[], delta: Point) {
  const vertices: number[] = [],
    indices: number[] = [];
  const ids = new Map<string, number>();
  function vertex(p: Point) {
    const key = p.join(",");
    const previous = ids.get(key);
    if (previous !== undefined) return previous;
    const id = vertices.length / 3;
    ids.set(key, id);
    vertices.push(...p.map((v, i) => v + delta[i]));
    return id;
  }
  for (const face of faces)
    for (let j = 2; j < face.length; j++)
      indices.push(vertex(face[0]), vertex(face[j - 1]), vertex(face[j]));
  return new api.Manifold(
    new api.Mesh64({
      numProp: 3,
      vertProperties: new Float64Array(vertices),
      triVerts: new Uint32Array(indices),
    })
  );
}

/** Work in the target's local mm so its ID and placement survive every edit. */
export function combine(
  target: FeatureBody,
  tool: FeatureBody,
  mode: "Cut" | "Join" | "Intersect",
  copies: Point[]
) {
  if (!kernel) throw Error("Solid modelling is loading.");
  const api = kernel;
  const owned: Manifold[] = [];
  const keep = (m: Manifold) => {
    owned.push(m);
    return m;
  };
  try {
    const first = keep(ingest(api, target.faces, [0, 0, 0]));
    const tools = copies.map((offset) =>
      keep(
        ingest(
          api,
          tool.faces,
          tool.origin.map((v, i) => v - target.origin[i] + offset[i]) as Point
        )
      )
    );
    if (mode === "Cut" && tools.length > 1) {
      for (const [i, copy] of tools.entries()) {
        if (keep(first.intersect(copy)).volume() < 1e-7)
          throw Error(
            "Pattern instance " +
              (i + 1) +
              " misses the target. Reduce spacing or move the profile."
          );
      }
    }
    const cutter =
      tools.length === 1 ? tools[0] : keep(api.Manifold.union(tools));
    const result = keep(
      mode === "Cut"
        ? first.subtract(cutter)
        : mode === "Join"
          ? first.add(cutter)
          : first.intersect(cutter)
    );
    if (result.isEmpty())
      throw Error("The result is empty. Adjust the profile or depth.");
    if (Math.abs(first.volume() - result.volume()) < 1e-7)
      throw Error("No material changed. Check the target and depth.");
    const pieces = result.decompose();
    owned.push(...pieces);
    if (pieces.length !== 1)
      throw Error("Keep the result connected. Adjust the overlap or cut.");
    const mesh = result.getMesh64();
    if (mesh.numTri > 30000)
      throw Error("Reduce the pattern count or simplify the sketch.");
    const at = (i: number): Point => {
      const k = mesh.triVerts[i] * mesh.numProp;
      return [
        mesh.vertProperties[k],
        mesh.vertProperties[k + 1],
        mesh.vertProperties[k + 2],
      ];
    };
    return Array.from({ length: mesh.numTri }, (_, i) => [
      at(i * 3),
      at(i * 3 + 1),
      at(i * 3 + 2),
    ]);
  } finally {
    for (const m of owned.reverse()) m.delete();
  }
}
