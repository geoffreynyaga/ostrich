import * as T from "three";
import { PackError, type ModelPack } from "./packFile";

export interface ModelLibrary {
  /** The model in the app's frame. Each call needs one `release`. */
  acquire(file: string): Promise<T.Group>;
  release(file: string): void;
}

const JSON_CHUNK = 0x4e4f534a;

/** Rejects a model that points outside itself, which could reach the network. */
function checkSelfContained(data: ArrayBuffer) {
  const head = new DataView(data);
  if (data.byteLength < 20 || head.getUint32(16, true) !== JSON_CHUNK)
    throw new PackError("This model pack is damaged.");
  const text = new TextDecoder().decode(
    new Uint8Array(data, 20, head.getUint32(12, true))
  );
  const { buffers = [], images = [] } = JSON.parse(text);
  if ([...buffers, ...images].some((item) => item.uri !== undefined))
    throw new PackError("A model in this pack points to another file.");
}

export async function decode(data: ArrayBuffer): Promise<T.Group> {
  checkSelfContained(data);
  const { GLTFLoader } = await import(
    "three/examples/jsm/loaders/GLTFLoader.js"
  );
  const { scene } = await new GLTFLoader().parseAsync(data, "");
  const model = new T.Group();
  // glTF has Y up and Z forward. The app has Z up and X aft.
  model.quaternion.setFromRotationMatrix(
    new T.Matrix4().makeBasis(
      new T.Vector3(0, -1, 0),
      new T.Vector3(0, 0, 1),
      new T.Vector3(-1, 0, 0)
    )
  );
  model.add(scene);
  model.traverse((item) => {
    // Drawn after the shell, like the light parts.
    item.renderOrder = 2;
    if (item instanceof T.Mesh) item.material.transparent = true;
  });
  return model;
}

export function disposeModel(model: T.Object3D) {
  model.traverse((item) => {
    if (!(item instanceof T.Mesh)) return;
    item.geometry.dispose();
    item.material.dispose();
  });
}

/** Decodes each model once, shares it, and frees it after its last user. */
export function createModelLibrary(
  pack: Pick<ModelPack, "read">
): ModelLibrary {
  const held = new Map<string, { model: Promise<T.Group>; users: number }>();
  return {
    acquire(file) {
      let entry = held.get(file);
      if (!entry) {
        entry = { model: pack.read(file).then(decode), users: 0 };
        held.set(file, entry);
      }
      entry.users++;
      return entry.model;
    },
    release(file) {
      const entry = held.get(file);
      if (!entry) return;
      entry.users--;
      // A design change releases a model and asks for it again at once.
      queueMicrotask(() => {
        if (entry.users > 0 || held.get(file) !== entry) return;
        held.delete(file);
        entry.model.then(disposeModel, () => {});
      });
    },
  };
}
