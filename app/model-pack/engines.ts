import { ENGINE_SHAPES, type EngineShape } from "../src/drones/model/engineShape";
import { roundedRect, Solid, type Mm } from "./solids";
import * as T from "three";

const FINS = 9;
const BOLTS = 6;

/** Six bolts and the washer that clamps the propeller, ahead of its face. */
function propellerClamp(root: Solid, at: Mm, radius: number) {
  const turning = root.moving("turning", at);
  const reach = radius * 1.7;
  turning.round("aluminium", [-reach + 5, -reach + 9], radius * 0.95);
  turning.round("steel", [-reach - 2, -reach + 5], radius * 0.4, { sides: 6 });
  for (let i = 0; i < BOLTS; i++) {
    const turn = (i / BOLTS) * 2 * Math.PI;
    const [y, z] = [Math.cos(turn), Math.sin(turn)].map((n) => n * radius * 0.65);
    turning.round("steel", [-reach, -reach + 5], 3.6, { y, z, sides: 6 });
    turning.round("steel", [-reach + 9, 0], 2.4, { y, z, sides: 10 });
  }
}

/** An engine from its drawing, about the middle of its box. */
export function engine(id: string): Solid {
  const shape = ENGINE_SHAPES[id];
  const root = new Solid(id);
  // Everything below is measured from the propeller face on the shaft.
  const origin: Mm = [-shape.length / 2, 0, (shape.below - shape.above) / 2];
  const body = root.moving("engine", origin);
  crankcase(body, shape);
  shape.cylinders.forEach((_, i) => cylinder(body, shape, i));
  mounts(body, shape);
  carburettor(body, shape);
  propellerClamp(root, origin, shape.nose.radius);
  return root;
}

function crankcase(body: Solid, { nose, case: crank, length }: EngineShape) {
  body.round("aluminium", [0, nose.to * 0.22], nose.radius);
  body.round("aluminium", [nose.to * 0.22, nose.to * 0.68], nose.radius * 0.58);
  // The ignition sensor and its magnet sit behind the propeller hub.
  body.box(
    "plastic",
    [nose.to * 0.3, -6, -nose.radius],
    [nose.to * 0.68, 6, -nose.radius * 0.5]
  );
  body.round("cast", [nose.to * 0.68, nose.to], nose.radius);
  const shoulder = nose.to + (crank.to - nose.to) * 0.4;
  body.round("cast", [nose.to, shoulder], crank.radius, { front: nose.radius });
  body.round("cast", [shoulder, crank.to - 4], crank.radius);
  const cover = Math.min(crank.to, length);
  body.round("aluminium", [cover - 4, cover], crank.radius * 0.94);
  const seam = (shoulder + crank.to) / 2;
  body.round("cast", [seam - 3, seam + 3], crank.radius * 1.03);
}

function cylinder(body: Solid, shape: EngineShape, index: number) {
  const { aft, fins, from, to, head } = shape.cylinders[index];
  const upright = shape.layout === "single";
  const side = index % 2 ? -1 : 1;
  const [along, across] = fins;
  /** Lays a part drawn upright on its side for an opposed engine. */
  const lay = (geometry: T.BufferGeometry) => {
    if (!upright) geometry.rotateX((-side * Math.PI) / 2);
    return geometry.translate(aft, 0, 0);
  };
  const plate = (low: number, high: number, share: number, hollow = false) => {
    const outline = roundedRect(along * share, across * share, along * 0.12);
    if (hollow)
      outline.holes.push(
        new T.Path().absarc(0, 0, along * 0.3, 0, 2 * Math.PI, true)
      );
    return lay(
      new T.ExtrudeGeometry(outline, {
        depth: high - low,
        bevelEnabled: false,
        curveSegments: 4,
      }).translate(0, 0, low)
    );
  };
  const post = (low: number, high: number, radius: number, sides = 24) =>
    lay(
      new T.CylinderGeometry(radius, radius, high - low, sides)
        .rotateX(Math.PI / 2)
        .translate(0, 0, (low + high) / 2)
    );
  body.add("cast", plate(shape.case.radius * 0.55, from - 3, 0.74));
  body.add("aluminium", plate(from - 3, from, 0.8));
  body.add("cast", post(from, to, along * 0.33));
  const pitch = (to - from) / FINS;
  for (let i = 0; i < FINS; i++) {
    const low = from + (i + 0.35) * pitch;
    body.add("cast", plate(low, low + pitch * 0.32, 1, true));
  }
  body.add("cast", plate(to, to + (head - to) * 0.35, 0.94));
  const crown = to + (head - to) * 0.35;
  const top = shape.plug ?? head;
  if (shape.plug) {
    body.add("cast", plate(crown, head, 0.6));
    body.add("steel", post(head, head + (top - head) * 0.3, 7, 6));
    body.add("plastic", post(head + (top - head) * 0.3, top, 6));
    return;
  }
  body.add("cast", plate(crown, crown + (head - crown) * 0.45, 0.6));
  body.add("steel", post(crown, head, 7, 6));
}

function mounts(body: Solid, shape: EngineShape) {
  const { mount, standoff, length, width, below, case: crank } = shape;
  if (!standoff) {
    const { aft } = shape.cylinders[0];
    for (const side of [-1, 1]) {
      const outline = roundedRect(38, width / 2 - crank.radius * 0.6, 4);
      // Beam holes at 56 and 81 mm aft, off the DLE20RA drawing.
      const middle = (width / 2 + crank.radius * 0.6) / 2;
      for (const hole of [56, 81])
        outline.holes.push(
          new T.Path().absarc(
            hole - aft, side * (mount.upper - middle), 2.1, 0, 2 * Math.PI, true
          )
        );
      body.add(
        "cast",
        new T.ExtrudeGeometry(outline, { depth: 7, bevelEnabled: false, curveSegments: 6 })
          .translate(aft, side * middle, 0)
      );
    }
    return;
  }
  for (const [out, up, room] of [
    [mount.upper, mount.up, width / 2 - mount.upper],
    [mount.lower, -mount.down, below - mount.down],
  ]) {
    const lug = shape.layout === "single" ? room : below - mount.down;
    for (const y of [-out, out]) {
      body.round("cast", [crank.to - 9, crank.to], lug, { y, z: up });
      body.add(
        "cast",
        new T.BoxGeometry(9, Math.hypot(y, up), lug * 1.2)
          .rotateX(Math.atan2(up, y))
          .translate(crank.to - 4.5, y / 2, up / 2)
      );
      body.round("aluminium", [crank.to, length], lug * 0.75, { y, z: up, sides: 6 });
      body.round("steel", [crank.to - 13, crank.to - 9], lug * 0.6, { y, z: up, sides: 6 });
    }
  }
}

function carburettor(body: Solid, shape: EngineShape) {
  const { case: crank, standoff, length, below, intake, above } = shape;
  if (intake) {
    const { aft } = shape.cylinders[0];
    const split = intake + (above - intake) * 0.45;
    body.box("plastic", [aft - 18, -17, crank.radius * 0.6], [aft + 18, 17, intake]);
    body.box("cast", [aft - 20, -20, intake], [aft + 20, 20, split]);
    body.box("aluminium", [aft - 21, -21, split], [aft + 21, 21, above - 8]);
    body.post("black", "z", [aft, 0, above - 8], 8, 15);
    return;
  }
  const back = standoff ? crank.to + standoff * 0.92 : length;
  const reach = back - crank.to;
  const split = crank.to + reach * 0.42;
  const low = standoff ? -19 : -below;
  body.box("plastic", [crank.to, -16, -16], [split, 16, 16]);
  body.box("aluminium", [split, -18, low], [back - reach * 0.12, 18, 18]);
  body.round("black", [back - reach * 0.12, back], 15);
  body.post("steel", "y", [split + 8, 18, 8], 6, 3, 12);
}
