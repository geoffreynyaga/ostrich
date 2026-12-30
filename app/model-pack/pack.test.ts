import * as T from "three";
import { describe, expect, it } from "vitest";
import { manifestSchema } from "../src/drones/library/manifest";
import { decode } from "../src/drones/library/modelLibrary";
import { openPack } from "../src/drones/library/packFile";
import { ENGINES } from "../src/drones/model/engine";
import { chosenProducts } from "./coverage";
import { writeGlb } from "./glb";
import { manifestOf, products, type Product } from "./pack";
import { writeZip } from "./zip";

const { made, missing } = products();
const byId = new Map(made.map((row) => [row.id, row]));
const load = async (row: Product) => {
  const model = await decode(writeGlb(row.make()).slice().buffer as ArrayBuffer);
  model.updateMatrixWorld(true);
  return model;
};
/** Length, width and height in millimetres, and the middle. */
const boxOf = (item: T.Object3D) => {
  const box = new T.Box3().setFromObject(item, true);
  const mm = (v: T.Vector3) => v.multiplyScalar(1000).toArray();
  return { size: mm(box.getSize(new T.Vector3())), middle: mm(box.getCenter(new T.Vector3())), box };
};

describe("model pack", () => {
  it("has a valid manifest with one entry per ID", () => {
    expect(manifestSchema.parse(manifestOf(made)).models).toHaveLength(made.length);
    expect(byId.size).toBe(made.length);
    for (const row of made) expect(row.sources[0], row.id).toMatch(/^https:/);
  });

  it("has a model for every product the app can choose", () => {
    for (const { name, body, propeller } of chosenProducts()) {
      expect(body ?? propeller, name).toBeTruthy();
      for (const id of [body, propeller]) if (id) expect(byId.has(id), `${name}: ${id}`).toBe(true);
    }
  });

  it("writes the same bytes for the same model", () => {
    const row = byId.get("dle55ra")!;
    const pack = () => writeZip([{ name: row.file, data: writeGlb(row.make()) }]);
    expect(pack().equals(pack())).toBe(true);
  });

  it("lists products without an overall size instead of guessing one", () => {
    expect(missing.map(({ id }) => id)).toContain("matek-f405-se");
    expect(byId.has("matek-f405-se")).toBe(false);
  });

  const boxed = made.filter(
    ({ category }) => !["engine", "servo", "propeller"].includes(category)
  );
  it.each(boxed.map((row) => [row.id, row] as const))(
    "%s fills its published size",
    async (_, row) => {
      const { size, middle } = boxOf(await load(row));
      size.forEach((side, i) => {
        expect(Math.abs(side - row.sizeMm![i])).toBeLessThan(row.sizeMm![i] * 0.03 + 0.1);
        expect(side).toBeLessThan(row.sizeMm![i] + 0.05);
        expect(Math.abs(middle[i])).toBeLessThan(1);
      });
    }
  );

  it.each(ENGINES.map(({ id }) => id))(
    "%s keeps to its drawing, with the washer on the shaft",
    async (id) => {
      const row = byId.get(id)!;
      const model = await load(row);
      const turning = model.getObjectByName("turning")!;
      const { middle } = boxOf(turning);
      const { shaftToTopMm, shaftToBottomMm } = row.specs as Record<string, number>;
      expect(middle[1]).toBeCloseTo(0, 1);
      expect(middle[2]).toBeCloseTo((shaftToBottomMm - shaftToTopMm) / 2, 1);
      turning.removeFromParent();
      const { size, box } = boxOf(model);
      size.forEach((side, i) => expect(Math.abs(side - row.sizeMm![i])).toBeLessThan(1));
      expect(box.min.x * 1000).toBeCloseTo(-row.sizeMm![0] / 2, 1);
    }
  );

  it("draws propellers at their diameter with the hub back at the origin", async () => {
    for (const row of made.filter(({ category }) => category === "propeller")) {
      const model = await load(row);
      const { size, box } = boxOf(model);
      expect(Math.max(size[1], size[2]) / row.diameterMm!, row.id).toBeCloseTo(1, 2);
      expect(boxOf(model.getObjectByName("hub")!).box.max.x * 1000).toBeCloseTo(0, 1);
      expect(box.min.x).toBeLessThan(0);
    }
  });

  it("turns the servo horn about the output shaft without moving the case", async () => {
    const model = await load(byId.get("hitec-hs-85mg")!);
    const horn = model.getObjectByName("horn")!;
    // 14.5 mm half case less 5.4 mm to the shaft, and 35.3 mm less half of 30.
    const { middle, box } = boxOf(horn);
    expect(middle[0]).toBeCloseTo(-9.1, 1);
    expect(middle[2]).toBeCloseTo(0, 1);
    expect(box.min.y * 1000).toBeCloseTo(-20.3, 1);
    const before = boxOf(horn).size;
    horn.rotateX(Math.PI / 3);
    model.updateMatrixWorld(true);
    const after = boxOf(horn);
    after.size.forEach((side, i) => expect(side).toBeCloseTo(before[i], 0));
    expect(after.middle[0]).toBeCloseTo(-9.1, 0);
    horn.removeFromParent();
    // The tabs reach 39.8 mm. The case itself is 29 by 13 by 30 mm.
    const { size } = boxOf(model);
    expect(size[0]).toBeCloseTo(39.8, 1);
    expect(size[2]).toBeCloseTo(13, 1);
  });

  it("opens as a pack and reads each model back", async () => {
    const row = byId.get("holybro-pixhawk-6c")!;
    const data = writeGlb(row.make());
    const manifest = new TextEncoder().encode(JSON.stringify(manifestOf([row])));
    const zip = writeZip([{ name: "manifest.json", data: manifest }, { name: row.file, data }]);
    const pack = await openPack(new Blob([new Uint8Array(zip)]));
    expect(pack.models.get(row.id)?.massG).toBe(59.3);
    expect(new Uint8Array(await pack.read(row.file))).toEqual(data);
  });
});
