import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ENGINE_SHAPES, type EngineShape } from "../model/engineShape";
import type { Point } from "../model/mesh";
import { LEGEND } from "./equipmentLegend";

const DARK = 0x1d242c;
const SILVER = 0xd5dde3;
/** Keeps rounded vertices from landing just outside the box. */
const INSIDE = 1 - 1e-6;
const FIN_COUNT = 5;

type Tone = "main" | "dark" | "silver";

/** The solids of an engine in millimetres: aft, right and up from the shaft. */
function solidsOf(shape: EngineShape) {
  const solids: Record<Tone, T.BufferGeometry[]> = {
    main: [],
    dark: [],
    silver: [],
  };
  const block = (tone: Tone, from: Point, to: Point) => {
    const box = new T.BoxGeometry(
      ...(to.map((end, i) => end - from[i]) as Point)
    );
    box.translate(...(to.map((end, i) => (end + from[i]) / 2) as Point));
    solids[tone].push(box);
  };
  /** A round part along the shaft, `front` wide where it starts. */
  const round = (
    tone: Tone,
    [from, to]: [number, number],
    back: number,
    { front = back, y = 0, z = 0 } = {}
  ) =>
    solids[tone].push(
      new T.CylinderGeometry(front, back, to - from, 32)
        .rotateZ(Math.PI / 2)
        .translate((from + to) / 2, y, z)
    );

  const { length, width, above, below, nose, mount, standoff } = shape;
  const { case: crank } = shape;
  round("silver", [0, nose.to * 0.25], nose.radius);
  round("silver", [nose.to * 0.25, nose.to * 0.7], nose.radius * 0.55);
  round("main", [nose.to * 0.7, nose.to], nose.radius);
  const shoulder = nose.to + (crank.to - nose.to) * 0.45;
  round("main", [nose.to, shoulder], crank.radius, { front: nose.radius });
  round("main", [shoulder, crank.to], crank.radius);

  const plate = Math.min(10, crank.to * 0.08);
  for (const [out, up, reach] of [
    [mount.upper, mount.up, width / 2 - mount.upper],
    [mount.lower, -mount.down, below - mount.down],
  ])
    for (const y of [-out, out]) {
      if (!standoff) {
        const [aft] = shape.cylinders;
        const edge = Math.sign(y) * (width / 2);
        block(
          "main",
          [aft.aft - 19, Math.min(0, edge), 0],
          [aft.aft + 19, Math.max(0, edge), 7]
        );
        continue;
      }
      const lug = shape.layout === "single" ? reach : below - mount.down;
      round("main", [crank.to - plate, crank.to], lug, { y, z: up });
      const web = new T.BoxGeometry(plate, Math.hypot(y, up), lug);
      web.rotateX(Math.atan2(up, y));
      web.translate(crank.to - plate / 2, y / 2, up / 2);
      solids.main.push(web);
      round("silver", [crank.to, length], lug * 0.7, { y, z: up });
      round("silver", [length - 4, length], lug, { y, z: up });
    }

  shape.cylinders.forEach(({ aft, fins, from, to, head }, i) => {
    const upright = shape.layout === "single";
    const side = i % 2 ? -1 : 1;
    /** A slab between two distances out along the cylinder. */
    const slab = (tone: Tone, inner: number, outer: number, share: number) => {
      const [along, across] = fins.map((size) => (size * share) / 2);
      const ends = [side * inner, side * outer].sort((a, b) => a - b);
      if (upright)
        block(tone, [aft - along, -across, inner], [aft + along, across, outer]);
      else
        block(
          tone,
          [aft - along, ends[0], -across],
          [aft + along, ends[1], across]
        );
    };
    slab("main", crank.radius * 0.6, from, 0.72);
    slab("dark", from, to, 0.7);
    const pitch = (to - from) / FIN_COUNT;
    for (let fin = 0; fin <= FIN_COUNT; fin++)
      slab("silver", from + fin * pitch - 1, from + fin * pitch + 1, 1);
    slab("dark", to, head, 0.86);
    if (!shape.plug) return;
    const cap = new T.CylinderGeometry(5, 5, shape.plug - head, 16);
    solids.silver.push(
      cap.translate(aft, side * (head + (shape.plug - head) / 2), 0)
    );
  });

  if (shape.intake) {
    const [aft] = [shape.cylinders[0].aft];
    block("main", [aft - 20, -19, crank.radius * 0.6], [aft + 20, 19, shape.intake]);
    block("dark", [aft - 21, -21, shape.intake], [aft + 21, 21, above]);
  } else {
    const back = standoff ? crank.to + standoff * 0.92 : length;
    const split = crank.to + (back - crank.to) * 0.45;
    block("main", [crank.to, -18, -18], [split, 18, 18]);
    block("dark", [split, -19, standoff ? -19 : -below], [back, 19, 19]);
  }
  return solids;
}

/**
 * An engine as its maker draws it, filling a box of `size` metres about the
 * middle of that box. It faces negative X, with its propeller face on the box.
 */
export function engineModel(id: string, size: Point) {
  const shape = ENGINE_SHAPES[id];
  const { length, width, above, below } = shape;
  const group = new T.Group();
  const colors = { main: LEGEND.motor.color, dark: DARK, silver: SILVER };
  for (const [tone, solids] of Object.entries(solidsOf(shape))) {
    const merged = mergeGeometries(solids)!;
    solids.forEach((solid) => solid.dispose());
    merged.translate(-length / 2, 0, (below - above) / 2);
    const material = new T.MeshStandardMaterial({
      color: colors[tone as Tone],
      metalness: 0.08,
      roughness: 0.5,
    });
    group.add(new T.Mesh(merged, material));
  }
  const box = [length, width, above + below];
  group.scale.set(...(box.map((mm, i) => (size[i] / mm) * INSIDE) as Point));
  return group;
}
