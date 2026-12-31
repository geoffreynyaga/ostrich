import * as T from "three";
import { describe, expect, it } from "vitest";
import { decode } from "../src/drones/library/modelLibrary";
import { openPack } from "../src/drones/library/packFile";
import { chosenProducts } from "./coverage";
import { writeGlb } from "./glb";
import { manifestOf, products, type Product } from "./pack";
import { writeZip } from "./zip";

const { made } = products();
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
  it("has a model for every product the app can choose", () => {
    for (const { name, body, propeller } of chosenProducts()) {
      expect(body ?? propeller, name).toBeTruthy();
      for (const id of [body, propeller]) if (id) expect(byId.has(id), `${name}: ${id}`).toBe(true);
    }
  });

  // One product per drawing function. Each function draws every size in its catalogue.
  it.each(["motor", "autopilot", "battery"] as const)(
    "a %s fills its published size",
    async (category) => {
      const row = made.find((product) => product.category === category)!;
      const { size, middle } = boxOf(await load(row));
      size.forEach((side, i) => {
        expect(Math.abs(side - row.sizeMm![i])).toBeLessThan(row.sizeMm![i] * 0.03 + 0.1);
        expect(side).toBeLessThan(row.sizeMm![i] + 0.05);
        expect(Math.abs(middle[i])).toBeLessThan(1);
      });
    }
  );

  it("an engine keeps to its drawing, with the washer on the shaft", async () => {
    const row = byId.get("dle55ra")!;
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
  });

  it("draws propellers at their diameter with the hub back at the origin", async () => {
    for (const row of made.filter(({ category }) => category === "propeller")) {
      const model = await load(row);
      const { size, box } = boxOf(model);
      expect(Math.max(size[1], size[2]) / row.diameterMm!, row.id).toBeCloseTo(1, 2);
      expect(boxOf(model.getObjectByName("hub")!).box.max.x * 1000).toBeCloseTo(0, 1);
      expect(box.min.x).toBeLessThan(0);
    }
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
