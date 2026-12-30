import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as T from "three";

import { writeGlb } from "../../../model-pack/glb";
import { manifestOf, products } from "../../../model-pack/pack";
import { writeZip } from "../../../model-pack/zip";
import { createModelLibrary, decode } from "../library/modelLibrary";
import { openPack } from "../library/packFile";
import { setPackStore, type PackStore } from "../library/packStore";
import { geometryOf } from "../model/designFields";
import { equipment, type Part } from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { selectedHardware } from "../model/hardware";
import { shaftPoint } from "../model/propellerClearance";
import {
  addDetail,
  removeDetail,
  turnDetail,
  type DetailedPart,
  type LoadedModel,
} from "../ui/detailedModel";
import {
  BODY_NAME,
  measuredModel,
  PROPELLER_NAME,
} from "../ui/equipmentModels";
import { wantedModels, type DetailedParts } from "../ui/useDetailedModels";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { renderDrones, testStudy } from "./renderDrones";

vi.mock("../ui/AircraftScene", () => ({
  default: ({ models }: { models?: DetailedParts }) => (
    <output aria-label="Detailed parts">
      {Object.entries(models ?? {})
        .flatMap(([id, { body }]) => (body ? [`${id}=${body.entry.id}`] : []))
        .join(" ")}
    </output>
  ),
}));

const { made } = products();
const productOf = (id: string) => made.find((row) => row.id === id)!;
const bytesOf = (id: string) => writeGlb(productOf(id).make());
const bufferOf = (id: string) => bytesOf(id).slice().buffer as ArrayBuffer;

/** A pack with only the named products. */
function packOf(...ids: string[]) {
  const rows = ids.map(productOf);
  return writeZip([
    {
      name: "manifest.json",
      data: new TextEncoder().encode(JSON.stringify(manifestOf(rows))),
    },
    ...rows.map(({ id, file }) => ({ name: file, data: bytesOf(id) })),
  ]);
}
const fileOf = (data: Uint8Array) =>
  new File([new Uint8Array(data)], "models.zip", { type: "application/zip" });

function memoryPackStore(first: Blob | null = null) {
  let kept = first;
  const store = {
    get: vi.fn(async () => kept),
    save: vi.fn(async (pack: Blob) => void (kept = pack)),
    remove: vi.fn(async () => void (kept = null)),
  } satisfies PackStore;
  setPackStore(store);
  return store;
}

afterEach(() => {
  setPackStore(null);
  setStudyStore(null);
});

const loadedModel = async (id: string): Promise<LoadedModel> => {
  const { make: _, ...entry } = productOf(id);
  return { entry, model: await decode(bufferOf(id)) };
};
const detailOf = async (
  body: string,
  propeller?: string
): Promise<DetailedPart> => ({
  body: await loadedModel(body),
  propeller: propeller ? await loadedModel(propeller) : undefined,
});

const partsOf = (choices: Record<string, string>) => {
  const { draft } = testStudy({ ...FLYING_WING, ...choices });
  const result = evaluate(draft);
  return {
    draft,
    parts: equipment(
      draft,
      geometryOf(draft),
      result.status === "ok" ? result : null
    ),
  };
};
const petrol = (engineMount: string) =>
  partsOf({
    layout: "conventional",
    propulsionType: "reciprocating",
    engineId: "dle55ra",
    engineMount,
  });
const boxOf = (item: T.Object3D) => {
  item.updateWorldMatrix(true, true);
  return new T.Box3().setFromObject(item, true);
};

describe("a pack file", () => {
  it.each([
    ["a file of another kind", new TextEncoder().encode("not a pack".repeat(9)), /not an Ostrich/],
    ["an archive without a list", writeZip([{ name: "a.txt", data: new Uint8Array(4) }]), /not an Ostrich/],
    ["a list of another version", writeZip([{ name: "manifest.json", data: new TextEncoder().encode('{"format":"ostrich-models","version":99,"models":[]}') }]), /another version/],
    ["a list that names a missing file", writeZip([{ name: "manifest.json", data: new TextEncoder().encode(JSON.stringify(manifestOf([productOf("dle55ra")]))) }]), /damaged/],
  ])("is refused when it is %s", async (_, data, message) => {
    await expect(openPack(fileOf(data))).rejects.toThrow(message);
  });

  it("is refused when a model says it is smaller than it is", async () => {
    const zip = packOf("dle55ra");
    const name = Buffer.from(productOf("dle55ra").file);
    // The size sits 22 bytes before the name in the table of files.
    zip.writeUInt32LE(100, zip.lastIndexOf(name) - 22);
    const pack = await openPack(fileOf(zip));
    await expect(pack.read(productOf("dle55ra").file)).rejects.toThrow(/damaged/);
  });

  it("cannot make the app fetch another file", async () => {
    const text = JSON.stringify({
      asset: { version: "2.0" },
      buffers: [{ uri: "https://example.com/a.bin", byteLength: 4 }],
    }).padEnd(200);
    const data = new Uint8Array(20 + text.length);
    const view = new DataView(data.buffer);
    [0x46546c67, 2, data.length, text.length, 0x4e4f534a].forEach((word, i) =>
      view.setUint32(i * 4, word, true)
    );
    data.set(new TextEncoder().encode(text), 20);
    await expect(decode(data.buffer)).rejects.toThrow(/another file/);
  });
});

test("a model is decoded once, shared, and freed after its last user", async () => {
  const read = vi.fn(async () => bufferOf("hitec-hs-85mg"));
  const library = createModelLibrary({ read });
  const [a, b] = await Promise.all([library.acquire("s"), library.acquire("s")]);
  expect(a).toBe(b);
  expect(read).toHaveBeenCalledTimes(1);
  const freed = vi.fn();
  a.traverse((item) => {
    if (item instanceof T.Mesh) item.geometry.addEventListener("dispose", freed);
  });
  library.release("s");
  await act(async () => {});
  expect(freed).not.toHaveBeenCalled();

  // Released and asked for again at once, as when a design changes.
  library.release("s");
  const again = library.acquire("s");
  await act(async () => {});
  expect(await again).toBe(a);
  expect(freed).not.toHaveBeenCalled();

  library.release("s");
  await act(async () => {});
  expect(freed).toHaveBeenCalled();
  await library.acquire("s");
  expect(read).toHaveBeenCalledTimes(2);
});

describe("a detailed model in the scene", () => {
  it.each(["tractor", "pusher"])("puts a %s engine and propeller where the light ones are", async (mount) => {
    const { draft, parts } = petrol(mount);
    const engine = parts.find(({ id }) => id === "engine")!;
    const { body, propeller } = wantedModels(draft, parts).engine;
    const asset = measuredModel(engine, 1);
    const light = boxOf(asset.getObjectByName(BODY_NAME)!);
    addDetail(asset, engine, await detailOf(body!, propeller));
    expect(asset.getObjectByName(BODY_NAME)!.visible).toBe(false);

    const clones: T.Object3D[] = [];
    asset.traverse((item) => {
      if (item.userData.detail) clones.push(item);
    });
    const [blades, heavy] = clones;
    const turning = heavy.getObjectByName("turning")!;
    const washer = boxOf(turning);
    turning.removeFromParent();
    const box = boxOf(heavy);
    for (const end of ["min", "max"] as const)
      box[end].toArray().forEach((at, i) =>
        expect(Math.abs(at - light[end].toArray()[i])).toBeLessThan(0.001)
      );

    // The hub, the washer and the disc that clearance uses share one axis.
    const disc = shaftPoint(engine)[2] - engine.point[2];
    const hub = boxOf(blades.getObjectByName("hub")!);
    for (const item of [hub, washer])
      expect(item.getCenter(new T.Vector3()).z).toBeCloseTo(disc, 4);
    const face = asset.getObjectByName(PROPELLER_NAME)!.position.x;
    if (mount === "pusher") expect(hub.min.x).toBeCloseTo(face, 4);
    else expect(hub.max.x).toBeCloseTo(face, 4);
  });

  it("keeps the light drawing when the size is not the study's", async () => {
    const { parts } = petrol("tractor");
    const engine = parts.find(({ id }) => id === "engine")!;
    const asset = measuredModel(engine, 1);
    addDetail(asset, engine, await detailOf("dle85", "apc-lp11055e"));
    expect(asset.getObjectByName(BODY_NAME)!.visible).toBe(true);
    expect(asset.getObjectByName("hub")).toBeUndefined();
  });

  it("stacks the packs of a battery", async () => {
    const { draft, parts } = partsOf({
      hardwareId: "at4130-12s-230-16-8000-2s1p",
    });
    const battery = parts.find(({ id }) => id === "battery")!;
    const want = wantedModels(draft, parts).battery;
    expect(want).toEqual({ body: "tattu-6s-8000-25c", count: 2 });
    const asset = measuredModel(battery, 1);
    addDetail(asset, battery, { ...(await detailOf(want.body!)), count: 2 });
    const { min, max } = boxOf(asset);
    expect((max.z - min.z) * 1000).toBeCloseTo(battery.sizeMm![2], 0);
    expect(selectedHardware(draft)!.battery.modules).toBe(2);
  });

  it("leaves the shared model whole when the part goes", async () => {
    const { parts } = petrol("tractor");
    const engine = parts.find(({ id }) => id === "engine")!;
    const detail = await detailOf("dle55ra");
    const shared = new Set<T.BufferGeometry>();
    detail.body!.model.traverse((item) => {
      if (item instanceof T.Mesh) shared.add(item.geometry);
    });
    const asset = measuredModel(engine, 1);
    addDetail(asset, engine, detail);
    removeDetail(asset);
    asset.traverse((item) => {
      if (item instanceof T.Mesh) expect(shared.has(item.geometry)).toBe(false);
    });
  });

  it("turns the washer the way the propeller turns", async () => {
    for (const mount of ["tractor", "pusher"]) {
      const { parts } = petrol(mount);
      const engine = parts.find(({ id }) => id === "engine")! as Part;
      const asset = measuredModel(engine, 1);
      addDetail(asset, engine, await detailOf("dle55ra"));
      const turning = asset.getObjectByName("turning")!;
      const mark = new T.Vector3(0, 0.01, 0);
      const place = () => {
        asset.updateMatrixWorld(true);
        return turning.localToWorld(mark.clone()).sub(turning.getWorldPosition(new T.Vector3()));
      };
      const from = place();
      turnDetail(asset, engine, 0.4);
      const expected = from.applyAxisAngle(new T.Vector3(1, 0, 0), 0.4);
      expect(place().distanceTo(expected)).toBeLessThan(1e-6);
    }
  });
});

describe("the Detailed models switch", () => {
  const shown = () => screen.getByLabelText("Detailed parts");
  const start = async (choices: Record<string, string> = {}) => {
    const user = userEvent.setup();
    const view = renderDrones("/equipment", testStudy({ ...FLYING_WING, ...choices }));
    // The first render loads the whole step.
    await screen.findByLabelText("Detailed parts", {}, { timeout: 10_000 });
    return { user, ...view };
  };

  it("reads nothing until it is switched on, then imports and removes a pack", async () => {
    const store = memoryPackStore();
    const { user } = await start();
    const toggle = screen.getByRole("button", { name: "Detailed models" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(store.get).not.toHaveBeenCalled();

    await user.click(toggle);
    await screen.findByRole("button", { name: "Import models" });
    expect(shown()).toHaveTextContent("");
    await user.upload(screen.getByLabelText("Model pack"), fileOf(packOf("holybro-pixhawk-6c")));
    await waitFor(() => expect(shown()).toHaveTextContent("computer=holybro-pixhawk-6c"));
    expect(store.save).toHaveBeenCalledTimes(1);

    await user.click(toggle);
    expect(shown()).toHaveTextContent("");
    await user.click(toggle);
    await waitFor(() => expect(shown()).toHaveTextContent("computer="));

    await user.click(screen.getByRole("button", { name: "Remove models" }));
    await waitFor(() => expect(shown()).toHaveTextContent(""));
    expect(store.remove).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Import models" })).toBeVisible();
  });

  it("keeps the light drawings and says why when the file is wrong", async () => {
    const store = memoryPackStore();
    const { user } = await start();
    await user.click(screen.getByRole("button", { name: "Detailed models" }));
    await screen.findByRole("button", { name: "Import models" });
    await user.upload(
      screen.getByLabelText("Model pack"),
      fileOf(new TextEncoder().encode("not a pack"))
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("not an Ostrich model pack");
    expect(store.save).not.toHaveBeenCalled();
    expect(shown()).toHaveTextContent("");
  });

  it("enters the size of a product picked from the pack", async () => {
    memoryPackStore(fileOf(packOf("holybro-pixhawk-6c", "matek-f765-wing")));
    const { user, rows } = await start();
    await user.click(screen.getByRole("button", { name: "Detailed models" }));
    await waitFor(() => expect(shown()).toHaveTextContent("computer="));
    await user.click(screen.getByRole("button", { name: /Flight controller/ }));
    await user.selectOptions(screen.getByLabelText("Product"), "matek-f765-wing");
    await waitFor(() => expect(shown()).toHaveTextContent("computer=matek-f765-wing"));
    await waitFor(() => {
      const [saved] = [...rows.values()] as { draft: { choices: Record<string, string> } }[];
      expect(saved.draft.choices).toMatchObject({
        "equipment.computer.product": "matek-f765-wing",
        "equipment.computer.length": "54",
        "equipment.computer.width": "36",
        "equipment.computer.height": "13",
      });
    });
  });
});
