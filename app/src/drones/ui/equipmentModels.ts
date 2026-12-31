import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { drawnSize, type Kind, type Part } from "../model/equipment";
import {
  plateFaces,
  studsOf,
  type GearPair,
} from "../model/landingGear";
import type { Point } from "../model/mesh";
import { engineModel } from "./engineModel";
import { LEGEND } from "./equipmentLegend";
import { propeller } from "./sceneRotor";

const DARK = 0x1d242c;
const SILVER = 0xd5dde3;
const GOLD = 0xe7b84f;

/** Gap drawn between stacked packs, as a share of one pack's height. */
const PACK_GAP = 0.08;

/** Equal models stacked in the height of `size`, so each pack can be seen. */
function stackedModel(kind: Kind, [l, w, h]: Point, count: number) {
  const group = new T.Group();
  const tall = h / count;
  for (let i = 0; i < count; i++) {
    const one = partModel(kind, [l, w, tall * (1 - PACK_GAP)]);
    one.position.z = tall * (i + 0.5) - h / 2;
    group.add(one);
  }
  return group;
}

/**
 * A part filling a box of `size` metres, centred on the origin with its front
 * towards negative X. The main body carries the legend colour.
 */
export function partModel(kind: Kind, size: Point) {
  const group = new T.Group();
  const [l, w, h] = size;
  const main = new T.Color(LEGEND[kind].color);
  function place(
    shape: T.BufferGeometry,
    color: T.ColorRepresentation,
    at: Point
  ) {
    const mesh = new T.Mesh(
      shape,
      new T.MeshStandardMaterial({ color, metalness: 0.08, roughness: 0.5 })
    );
    mesh.position.set(...at);
    group.add(mesh);
    return mesh;
  }
  const outline = (mesh: T.Mesh) => {
    const edges = new T.LineSegments(
      new T.EdgesGeometry(mesh.geometry, 40),
      new T.LineBasicMaterial({ color: 0x0c151d })
    );
    edges.position.copy(mesh.position);
    edges.rotation.copy(mesh.rotation);
    group.add(edges);
  };
  /** Centre and size as shares of the whole part. */
  const block = (color: T.ColorRepresentation, at: Point, share: Point) => {
    const sides = share.map((part, i) => part * size[i]) as Point;
    return place(
      new RoundedBoxGeometry(...sides, 2, Math.min(...sides) * 0.12),
      color,
      at.map((part, i) => part * size[i]) as Point
    );
  };
  const barrel = (
    color: T.ColorRepresentation,
    [from, to]: [number, number],
    radius: number,
    front = radius
  ) => {
    const mesh = place(
      new T.CylinderGeometry(front, radius, (to - from) * l, 36),
      color,
      [((from + to) / 2) * l, 0, 0]
    );
    mesh.rotation.z = Math.PI / 2;
    return mesh;
  };
  const row = (count: number, draw: (at: number) => void) => {
    for (let i = 0; i < count; i++) draw((i + 0.5) / count - 0.5);
  };

  if (kind === "battery") {
    outline(block(main, [-0.01, 0, -0.02], [0.98, 1, 0.96]));
    block(DARK, [-0.02, 0, 0.47], [0.56, 0.74, 0.04]);
    block(main, [-0.2, 0, 0.48], [0.1, 0.5, 0.04]);
    block(SILVER, [0.06, 0, 0.48], [0.3, 0.16, 0.04]);
    block(DARK, [0.46, 0, 0], [0.08, 0.96, 0.92]);
    block(0xe2382c, [0.485, -0.18, 0.1], [0.03, 0.16, 0.3]);
    block(GOLD, [0.485, 0.18, 0.1], [0.03, 0.16, 0.3]);
  } else if (kind === "fuel") {
    outline(block(main, [0, 0, -0.04], [1, 1, 0.92]));
    block(DARK, [-0.3, 0, 0.46], [0.14, 0.28, 0.08]);
  } else if (kind === "motor" || kind === "lift") {
    const r = Math.min(w, h) / 2;
    barrel(SILVER, [0.4, 0.5], r * 0.72);
    barrel(DARK, [0.2, 0.4], r * 0.9);
    row(12, (at) => {
      const turn = at * 2 * Math.PI;
      const coil = block(
        0xc06a32,
        [0.3, 0.4 * Math.sin(turn), 0.4 * Math.cos(turn)],
        [0.14, 0.12, 0.16]
      );
      coil.rotation.x = -turn;
    });
    outline(barrel(main, [-0.2, 0.22], r));
    outline(barrel(main, [-0.32, -0.2], r, r * 0.55));
    barrel(SILVER, [-0.5, -0.32], r * 0.16);
  } else if (kind === "esc") {
    outline(block(main, [0, 0, -0.1], [1, 0.98, 0.78]));
    block(DARK, [-0.43, 0, -0.1], [0.06, 1, 0.8]);
    block(DARK, [0.43, 0, -0.1], [0.06, 1, 0.8]);
    row(7, (at) => block(SILVER, [0, at * 0.84, 0.35], [0.62, 0.055, 0.3]));
  } else if (kind === "computer") {
    outline(block(main, [0, 0, -0.08], [1, 1, 0.84]));
    block(DARK, [0, 0, 0.37], [0.6, 0.7, 0.14]);
    for (const side of [-1, 1])
      row(6, (at) =>
        block(SILVER, [at * 0.86, side * 0.44, 0.38], [0.1, 0.1, 0.2])
      );
    const arrow = new T.Shape([
      new T.Vector2(-0.2 * l, 0),
      new T.Vector2(-0.04 * l, 0.2 * w),
      new T.Vector2(-0.04 * l, 0.07 * w),
      new T.Vector2(0.16 * l, 0.07 * w),
      new T.Vector2(0.16 * l, -0.07 * w),
      new T.Vector2(-0.04 * l, -0.07 * w),
      new T.Vector2(-0.04 * l, -0.2 * w),
    ]);
    place(new T.ShapeGeometry(arrow), 0xffffff, [0, 0, 0.47 * h]);
  } else if (kind === "companion") {
    outline(block(main, [0, 0, -0.36], [1, 1, 0.28]));
    block(DARK, [-0.08, 0, -0.06], [0.42, 0.56, 0.34]);
    row(8, (at) =>
      block(SILVER, [-0.08, at * 0.52, 0.28], [0.42, 0.028, 0.44])
    );
    for (const y of [-0.3, 0, 0.3])
      block(SILVER, [0.4, y, 0.06], [0.18, 0.22, 0.6]);
    row(14, (at) => block(GOLD, [at * 0.76, 0.45, -0.04], [0.02, 0.05, 0.4]));
  } else if (kind === "powerboard") {
    outline(block(main, [0, 0, -0.34], [1, 1, 0.32]));
    block(DARK, [0, 0, 0.16], [0.34, 0.4, 0.68]);
    for (const side of [-1, 1])
      row(4, (at) =>
        block(GOLD, [at * 0.9, side * 0.42, -0.14], [0.12, 0.12, 0.1])
      );
    block(DARK, [-0.4, 0, 0.1], [0.12, 0.34, 0.6]);
    block(SILVER, [0.36, 0, 0.1], [0.14, 0.3, 0.6]);
  } else if (kind === "receiver") {
    outline(block(main, [0, 0, -0.04], [1, 1, 0.92]));
    block(DARK, [-0.1, 0, 0.45], [0.5, 0.6, 0.1]);
    row(8, (at) =>
      block(GOLD, [0.47, at * 0.8, 0.05], [0.06, 0.05, 0.5])
    );
  } else if (kind === "gps") {
    // Holybro M8N: a round case with two light tabs and an arrow to the front.
    const r = Math.min(l, w) / 2;
    const disc = (
      color: T.ColorRepresentation,
      [low, high]: [number, number],
      [under, over]: [number, number]
    ) => {
      const mesh = place(
        new T.CylinderGeometry(over * r, under * r, (high - low) * h, 48),
        color,
        [0, 0, ((low + high) / 2) * h]
      );
      mesh.rotation.x = Math.PI / 2;
      return mesh;
    };
    disc(DARK, [-0.5, -0.28], [0.6, 0.94]);
    outline(disc(main, [-0.28, 0.08], [1, 1]));
    disc(DARK, [0.08, 0.34], [1, 0.86]);
    disc(DARK, [0.34, 0.48], [0.86, 0.6]);
    for (const side of [-1, 1]) {
      const tab = block(
        SILVER,
        [-0.21, side * 0.375, 0.16],
        [0.05, 0.12, 0.3]
      );
      tab.rotation.z = (-side * Math.PI) / 6;
    }
    const arrow = new T.Shape([
      new T.Vector2(-0.24 * l, 0),
      new T.Vector2(-0.02 * l, 0.07 * w),
      new T.Vector2(-0.06 * l, 0),
      new T.Vector2(-0.02 * l, -0.07 * w),
    ]);
    place(new T.ShapeGeometry(arrow), 0xffffff, [0, 0, 0.5 * h]);
  } else if (kind === "servo") {
    outline(block(main, [0, 0.09, 0], [0.8, 0.82, 1]));
    block(main, [0, -0.2, 0], [1, 0.07, 0.96]);
    place(
      new T.CylinderGeometry(h * 0.22, h * 0.22, w * 0.18, 20),
      DARK,
      [-0.2 * l, -0.41 * w, 0]
    );
  } else if (kind === "camera") {
    outline(block(main, [0.12, 0, 0], [0.76, 1, 1]));
    const r = Math.min(w, h) / 2;
    barrel(DARK, [-0.46, -0.26], r * 0.76);
    barrel(SILVER, [-0.48, -0.44], r * 0.8);
    barrel(0x2a8cc9, [-0.5, -0.47], r * 0.55);
  } else if (kind === "cargo") {
    outline(block(main, [0, 0, 0], [0.99, 0.99, 0.99]));
    block(0x1f8f70, [0, 0, 0], [0.1, 1, 1]);
    block(0x1f8f70, [0, 0, 0], [1, 0.1, 1]);
  } else {
    const marker = new T.OctahedronGeometry(Math.min(...size) / 2);
    group.add(
      new T.Mesh(
        marker,
        new T.MeshBasicMaterial({
          color: main,
          transparent: true,
          opacity: 0.15,
          depthWrite: false,
        })
      ),
      new T.LineSegments(
        new T.EdgesGeometry(marker),
        new T.LineBasicMaterial({ color: main })
      )
    );
  }
  return group;
}

/** The bent plate or the studs of one pair, about its own middle. */
function gearModel(pair: GearPair) {
  const group = new T.Group();
  const skin = new T.MeshStandardMaterial({
    color: LEGEND.gear.color,
    roughness: 0.6,
  });
  const add = (shape: T.BufferGeometry) =>
    group.add(
      new T.Mesh(shape, skin),
      new T.LineSegments(
        new T.EdgesGeometry(shape, 20),
        new T.LineBasicMaterial({ color: 0x0c151d })
      )
    );
  if (pair.plate) {
    const shape = new T.BufferGeometry();
    const corners = plateFaces(pair).flatMap(([a, ...rest]) =>
      rest.slice(1).flatMap((c, i) => [...a, ...rest[i], ...c])
    );
    shape.setAttribute("position", new T.Float32BufferAttribute(corners, 3));
    shape.computeVertexNormals();
    add(shape);
  } else
    for (const { from, to, outerMm } of studsOf(pair)) {
      const radius = outerMm / 2000;
      const shape = new T.CylinderGeometry(
        radius,
        radius,
        from[2] - to[2],
        24
      );
      add(shape.rotateX(Math.PI / 2).translate(0, from[1], 0));
    }
  return group;
}

export const PROPELLER_NAME = "propeller";
export const BODY_NAME = "body";

/**
 * A part at true scale about its centre. An unsettled size gets a dashed box.
 * Parts that are only a mass point are drawn `pointSize` metres across.
 */
export function measuredModel(part: Part, pointSize: number) {
  const asset = new T.Group();
  const sizeMm = drawnSize(part);
  const size = (sizeMm?.map((side) => side / 1000) ?? [
    pointSize,
    pointSize,
    pointSize,
  ]) as Point;
  // Motors are modelled facing forward, so a lift motor is turned to face up.
  const upright = part.kind === "lift";
  const [length, width, height] = size;
  // Under a boom the whole motor hangs upside down.
  const held = new T.Group();
  // Positive turns a motor on the right wing towards the fuselage.
  const lean =
    (Math.sign(part.point[1]) * (part.cantDeg ?? 0) * Math.PI) / 180;
  held.rotation.x = (part.below ? Math.PI : 0) + lean;
  asset.add(held);
  const model = part.gear
    ? gearModel(part.gear)
    : part.engineId
      ? engineModel(part.engineId, size)
      : (part.modules ?? 1) > 1
        ? stackedModel(part.kind, size, part.modules!)
        : partModel(part.kind, upright ? [height, width, length] : size);
  model.name = BODY_NAME;
  if (part.pusher) model.rotation.z = Math.PI;
  if (upright) model.rotation.y = Math.PI / 2;
  held.add(model);
  const diameterMm = part.propDiameterMm ?? part.estimate?.propDiameterMm;
  if (diameterMm) {
    const blades = propeller(
      diameterMm / 1000,
      (part.propPitchMm ?? diameterMm / 2) / 1000,
      upright
    );
    blades.name = PROPELLER_NAME;
    if (upright) {
      blades.rotation.y = Math.PI / 2;
      blades.position.z = height / 2;
    } else {
      blades.position.x = ((part.pusher ? 1 : -1) * length) / 2;
      blades.position.z = (part.shaftMm ?? 0) / 1000;
    }
    held.add(blades);
  }
  if (!part.sizeMm && sizeMm) {
    const box = new T.LineSegments(
      new T.EdgesGeometry(
        new T.BoxGeometry(...(size.map((side) => side * 1.12) as Point))
      ),
      new T.LineDashedMaterial({
        color: LEGEND[part.kind].color,
        dashSize: Math.max(...size) / 12,
        gapSize: Math.max(...size) / 18,
      })
    );
    box.computeLineDistances();
    asset.add(box);
  }
  // Drawn after the shell, which would otherwise tint every colour.
  asset.traverse((item) => {
    item.renderOrder = 2;
    if (item instanceof T.Mesh || item instanceof T.Line)
      item.material.transparent = true;
  });
  return asset;
}
