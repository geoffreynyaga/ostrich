import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import type { Geometry } from "../model/designFields";
import { bodyLoop, raisedTailX } from "../model/geometry";
import {
  meshOf,
  outlinesOf,
  partFaces,
  SMOOTH,
  type Face,
  type Point,
} from "../model/mesh";
import { boomTubes } from "../model/boom";
import {
  axisKeys,
  drawnSize,
  enteredAxes,
  type Part,
} from "../model/equipment";
import { liftsInHover } from "../model/hover";
import { shaftPoint } from "../model/propellerClearance";
import { toText } from "../model/fields";
import { bodyFrames, jointFittings } from "../model/wingBuild";
import type { Callout } from "../model/callouts";
import type { DragHandle } from "../model/dragHandles";
import { racksOf } from "../model/resting";
import { roomIn, type CutPoint } from "../model/sectionCut";
import {
  addDetail,
  removeDetail,
  turnDetail,
} from "./detailedModel";
import { measuredModel, PROPELLER_NAME } from "./equipmentModels";
import {
  createBalanceOverlay,
  type BalanceMark,
  type MotorMark,
} from "./sceneBalance";
import {
  createCallouts,
  createSectionMarks,
  paintOverlay,
  type PlacedName,
} from "./sceneCallouts";
import { cutFace, cutsIn } from "./sceneCut";
import { createHandles } from "./sceneHandles";
import { BLADES_NAME, BLUR_NAME, wash, WASH_RADII } from "./sceneRotor";
import type { DetailedParts } from "./useDetailedModels";
import { createSky, SUN, SUNLIGHT, type Place } from "./sceneSky";
import {
  createFloor,
  glassSkin,
  smoothNormals,
  patternMetres,
  solidSkin,
  studioLight,
} from "./sceneStudio";

export type SceneView =
  | "3D"
  | "Photo"
  | "Top"
  | "Side"
  | "Front"
  | "Section"
  | "Detail";

/** How the airframe is covered. Open removes the top of the body. */
export type Skin = "solid" | "glass" | "open" | "none";

/** Lift along one surface, as heights to draw above its quarter chord. */
export interface LiftCurve {
  id: string;
  points: { at: Point; heightM: number }[];
}

type Props = {
  geometry: Geometry;
  /** What the airframe is made of, as named in the study. */
  material?: string;
  skin: Skin;
  /** How strongly the clear shell is drawn. One is the usual strength. */
  shellStrength?: number;
  /** Where the section view cuts, in metres right of the centreline. */
  cutM?: number;
  /** Names with lines to what they name. */
  callouts?: Callout[];
  /** Camera positions kept while another page is open. */
  memory?: CameraMemory;
  /** Lift rotors turning, with the air they push down. */
  hover?: boolean;
  lift?: LiftCurve[];
  /** Round tubes inside the airframe, from end to end in metres. */
  tubes?: { from: Point; to: Point; outerMm: number; material: string }[];
  /** Plates across the wing. */
  ribs?: { faces: Face[]; material: string };
  /** Hinge and ends of each control surface, as lines over the skin. */
  hinges?: Point[][];
  /** Pixels at the top that a menu covers. */
  roomTop?: number;
  /** Points named on the drawing. */
  marks?: { at: Point; text: string }[];
  /** Drawn behind as a dashed outline at the same scale. */
  parent?: Geometry;
  parts: Part[];
  /** Imported models, by part. A part without one keeps its light drawing. */
  models?: DetailedParts;
  /** A new object aims the camera again, even at the same view. */
  view: { name: SceneView };
  /** What is around the aircraft in the photo view. */
  place?: Place;
  /** Parts cannot be dragged. */
  fixed?: boolean;
  dimensions: boolean;
  propellers: boolean;
  selected?: string;
  /** Written beside the selected part. */
  tag?: string;
  cg?: Point | null;
  /** Allowed range of that point, and what is wrong with it. */
  balance?: BalanceMark | null;
  /** Lift motors that are short of thrust. */
  shortfalls?: MotorMark[];
  onSelect?: (id: string) => void;
  /** Keeps the battery on its line along the body. */
  rail?: boolean;
  onMove?: (id: string, p: Point) => void;
  /** Points that change the entries when dragged. */
  handles?: DragHandle[];
  onHandle?: (changes: Record<string, string>) => void;
  /** Shown where the browser cannot draw in 3D. */
  fallback: ReactNode;
};

export interface SceneCamera {
  /** The photo without the panels, or null when it cannot be drawn. */
  picture: () => Promise<Blob | null>;
  /** The drawing as it stands between the panels, with its names and lines. */
  drawing: () => Promise<Blob | null>;
}

/** Window width from which panels float over the drawing. */
const WIDE = 1024;
/** Space the floating panels take from each side of the drawing. */
const roomAround = (width: number, { roomTop = 0 }: Props) =>
  width < WIDE
    ? { left: 20, right: 20, top: 24 + roomTop, bottom: 24 }
    : { left: 290, right: 376, top: 48 + roomTop, bottom: 96 };

const DIRECTIONS: Record<SceneView, [number, number, number]> = {
  "3D": [-0.8, -1, 0.8],
  Photo: [-1, -0.75, 0.62],
  Detail: [-0.8, -1, 0.8],
  Top: [0.0001, 0, 1],
  Side: [0, -1, 0],
  Section: [0, -1, 0],
  Front: [-1, 0, 0],
};

/** Length of the line from a named point to its label, in pixels. */
const LEADER = 74;

/** Lines and labels laid over the drawing, kept at one size on screen. */
function createOverlay(host: HTMLDivElement) {
  const layer = document.createElement("div");
  layer.className = "pointer-events-none absolute inset-0";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "absolute inset-0 h-full w-full text-ink");
  const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  line.setAttribute("stroke", "currentColor");
  line.setAttribute("fill", "none");
  svg.append(line);
  const label = (className: string) => {
    const element = document.createElement("div");
    element.className = `absolute whitespace-nowrap text-copy font-medium text-ink ${className}`;
    layer.append(element);
    return element;
  };
  layer.append(svg);
  const spans = [0, 1].map(() =>
    label("-translate-x-1/2 -translate-y-1/2 bg-studio-canvas px-1.5")
  );
  const names: HTMLElement[] = [];
  const axes = ["Aft", "Right", "Up"].map((name) => {
    const element = label(
      "-translate-x-1/2 -translate-y-1/2 !text-small !text-ink-muted"
    );
    element.textContent = name;
    return element;
  });
  const scale = label("!text-small !text-ink-muted");
  scale.textContent = "Grid 0.1 m and 1 m";
  const tag = label(
    "studio-panel -translate-x-1/2 -translate-y-full px-2.5 py-1"
  );
  host.append(layer);
  const place = (element: HTMLElement, x: number, y: number, text: string) => {
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
    element.textContent = text;
    element.hidden = false;
  };
  return {
    layer,
    draw(
      measures: { from: T.Vector2; to: T.Vector2; text: string }[],
      pinned: { at: T.Vector2; text: string } | null,
      marks: { at: T.Vector2; text: string }[],
      compass: { at: T.Vector2; ends: T.Vector2[] }
    ) {
      let path = "";
      spans.forEach((element, index) => {
        const measure = measures[index];
        // Seen end on, a measure has no length to label.
        if (!measure || measure.from.distanceTo(measure.to) < 60) {
          element.hidden = true;
          return;
        }
        const { from, to, text } = measure;
        place(element, (from.x + to.x) / 2, (from.y + to.y) / 2, text);
      });
      const { at, ends } = compass;
      ends.forEach((end, index) => {
        path += `M${at.x} ${at.y}L${at.x + end.x * 30} ${at.y + end.y * 30}`;
        const seen = end.length() > 0.3;
        axes[index].hidden = !seen;
        axes[index].style.left =
          `${at.x + end.x * 30 + (seen ? (end.x / end.length()) * 16 : 0)}px`;
        axes[index].style.top =
          `${at.y + end.y * 30 + (seen ? (end.y / end.length()) * 11 : 0)}px`;
      });
      scale.style.left = `${at.x - 38}px`;
      scale.style.top = `${at.y + 52}px`;
      while (names.length < marks.length)
        names.push(
          label(
            "-translate-x-1/2 -translate-y-1/2 rounded bg-studio-canvas px-1.5"
          )
        );
      names.forEach((element, index) => {
        const mark = marks[index];
        if (!mark) {
          element.hidden = true;
          return;
        }
        // One above and one below, since the two points are often close.
        const end = mark.at.y + (index % 2 ? LEADER : -LEADER);
        path += `M${mark.at.x - 4} ${mark.at.y}h8m-4 -4v8M${mark.at.x} ${mark.at.y}V${end}`;
        place(element, mark.at.x, end, mark.text);
      });
      line.setAttribute("d", path);
      if (pinned) {
        place(tag, pinned.at.x, pinned.at.y - 10, pinned.text);
        const edge = tag.offsetWidth / 2 + 8;
        const x = T.MathUtils.clamp(
          pinned.at.x,
          edge,
          Math.max(edge, host.clientWidth - edge)
        );
        tag.style.left = `${x}px`;
      } else tag.hidden = true;
    },
  };
}

const SUN_IN_STUDIO: Point = [-0.45, -0.5, 1.5];
const PICTURE = { width: 2560, height: 1440 };
const FIELD_OF_VIEW = 30;
/** So narrow that elevations are parallel to within 0.2%, as on a drawing. */
const FLAT_VIEW = 0.2;
const TURN_MS = 700;
/** Slowed so that the eye can follow the blades. */
const TURNS_PER_SECOND = 1.6;
/** Rotors on one diagonal turn the other way from those on the other. */
const TURN_SIGN = [1, -1, -1, 1];

const fieldOf = (view: SceneView) =>
  ["3D", "Photo", "Detail"].includes(view) ? FIELD_OF_VIEW : FLAT_VIEW;
/** Half the height in view at one metre. */
const slopeOf = (degrees: number) => Math.tan((degrees * Math.PI) / 360);
const SLOPE_IN_3D = slopeOf(FIELD_OF_VIEW);

/** The black and white quartered ball used on drawings for a CG. */
function cgMarker() {
  const ball = new T.SphereGeometry(1, 32, 16).toNonIndexed();
  const at = ball.getAttribute("position");
  const colors: number[] = [];
  for (let i = 0; i < at.count; i += 3) {
    const middle = [0, 1, 2].map(
      (axis) =>
        at.getComponent(i, axis) +
        at.getComponent(i + 1, axis) +
        at.getComponent(i + 2, axis)
    );
    const shade = middle[0] * middle[1] * middle[2] > 0 ? 1 : 0;
    for (let n = 0; n < 9; n++) colors.push(shade);
  }
  ball.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const marker = new T.Mesh(
    ball,
    // Transparent so that it is drawn after the shell.
    new T.MeshBasicMaterial({
      vertexColors: true,
      depthTest: false,
      transparent: true,
    })
  );
  marker.renderOrder = 20;
  return marker;
}

export interface Pose {
  target: T.Vector3;
  /** From the target to the camera. */
  direction: T.Spherical;
  /** Half the height in view at the target. */
  half: number;
  degrees: number;
}

export interface CameraMemory {
  get: (view: SceneView) => Pose | null;
  /** Null puts the view back to fitting the aircraft. */
  set: (view: SceneView, pose: Pose | null) => void;
}

const WING_FACE = { color: 0xfdfcfa, opacity: 0.45 };

function createScene(host: HTMLDivElement, props: Props) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.localClippingEnabled = true;
  const canvas = renderer.domElement;
  host.appendChild(canvas);
  const scene = new T.Scene();
  const light = studioLight(renderer);
  scene.environment = light.texture;
  scene.environmentIntensity = 0.85;
  const camera = new T.PerspectiveCamera(FIELD_OF_VIEW);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.zoomToCursor = true;
  const overlay = createOverlay(host);
  const sectionMarks = createSectionMarks(overlay.layer);
  const balanceOverlay = createBalanceOverlay(overlay.layer);
  const callouts = createCallouts(overlay.layer);
  const sun = new T.DirectionalLight(0xffffff, 1.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.004;
  scene.add(sun, sun.target);
  const { floor, place: placeFloor } = createFloor();
  const shell = new T.Group(),
    gear = new T.Group(),
    tubes = new T.Group(),
    plates = new T.Group(),
    washes = new T.Group(),
    curves = new T.Group(),
    hinges = new T.Group(),
    ruler = new T.Group(),
    faces = new T.Group();
  scene.add(floor, shell, gear, tubes, plates, washes, curves, hinges, ruler);
  scene.add(faces);
  /** Keeps the far side of a section, which is seen from the left. */
  const cutter = new T.Plane(new T.Vector3(0, 1, 0), 0);
  /** Outlines of the skin where it is cut, the body first. */
  let skins: CutPoint[][] = [];
  const halo = new T.Box3Helper(new T.Box3(), 0x14171a);
  const cg = cgMarker();
  scene.add(halo, cg);
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let current = props;
  let span = 1;
  let focus = new T.Vector3();
  let bounds = new T.Box3();
  let outline: T.Vector3[] = [];
  let ground = 0;
  let unit = 1;
  let measures: { from: T.Vector3; to: T.Vector3; text: string }[] = [];
  const inkLine = (extra: object = {}) =>
    new LineMaterial({ color: 0x14171a, linewidth: 1.1, ...extra });
  const front = inkLine();
  const behind = inkLine({
    depthFunc: T.GreaterDepth,
    depthWrite: false,
    transparent: true,
    opacity: 0.16,
  });
  const faint = inkLine({ transparent: true, opacity: 0.28 });
  const strokes = (points: T.Vector3[], ...materials: LineMaterial[]) => {
    const shape = new LineSegmentsGeometry().setPositions(
      points.flatMap((point) => point.toArray())
    );
    return materials.map((material) => {
      const line = new LineSegments2(shape, material);
      line.renderOrder = 6;
      line.raycast = () => {};
      return line;
    });
  };
  /** Lines beside the airframe, level with what they measure in this view. */
  function measure(view: SceneView) {
    const { min, max } = bounds;
    const gap = span * 0.06;
    const tip = current.geometry.wing?.stations.at(-1);
    const tips = tip?.x ?? 0;
    const at = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
    const below = min.z - gap;
    const level = view === "3D" ? ground + 0.001 : 0;
    const across = {
      from:
        view === "Front"
          ? at(tips, min.y, below)
          : at(max.x + gap, min.y, level),
      to:
        view === "Front"
          ? at(tips, max.y, below)
          : at(max.x + gap, max.y, level),
      text: `Span ${toText(max.y - min.y, 3)} m`,
    };
    const along = {
      from:
        view === "Side" ? at(min.x, 0, below) : at(min.x, min.y - gap, level),
      to: view === "Side" ? at(max.x, 0, below) : at(max.x, min.y - gap, level),
      text: `Length ${toText(max.x - min.x, 3)} m`,
    };
    measures = [
      ...(view === "Side" ? [] : [across]),
      ...(view === "Front" ? [] : [along]),
    ];
    ruler.children.forEach((line) =>
      (line as LineSegments2).geometry.dispose()
    );
    ruler.clear();
    if (
      !current.dimensions ||
      view === "Detail" ||
      view === "Photo" ||
      view === "Section"
    ) {
      measures = [];
      return;
    }
    const tick = span * 0.012;
    const ends = measures.flatMap(({ from, to }) => {
      const side = to.clone().sub(from).normalize();
      const lift = new T.Vector3(0, 0, 1);
      const flat = view === "Side" || view === "Front";
      const out = (flat ? lift : side.cross(lift)).multiplyScalar(tick);
      return [
        from,
        to,
        ...[from, to].flatMap((end) => [
          end.clone().add(out),
          end.clone().sub(out),
        ]),
      ];
    });
    ruler.add(...strokes(ends, front, behind));
    if (view === "3D" && tip)
      ruler.add(
        ...strokes(
          [min.y, max.y].flatMap((y) => [
            at(tip.x + tip.chord, y, level),
            at(max.x + gap, y, level),
          ]),
          faint
        )
      );
  }
  const onScreen = (point: T.Vector3) => {
    const { x, y } = point.clone().project(camera);
    return new T.Vector2(
      ((x + 1) / 2) * host.clientWidth,
      ((1 - y) / 2) * host.clientHeight
    );
  };
  const turn = new T.Vector3();
  function render() {
    const distance = camera.position.distanceTo(controls.target);
    camera.near = Math.max(distance * 0.01, distance - span * 8);
    camera.far = distance + span * 12;
    camera.updateProjectionMatrix();
    around?.follow(camera, angle / 40);
    renderer.render(scene, camera);
    spent.splice(0).forEach((material) => material.dispose());
    if (around) return;
    const asset = current.selected && gear.getObjectByName(current.selected);
    let pinned: { at: T.Vector2; text: string } | null = null;
    if (asset && current.tag && !current.callouts) {
      const { min, max } = new T.Box3().setFromObject(asset.children[0]);
      const top = new T.Vector3(
        (min.x + max.x) / 2,
        (min.y + max.y) / 2,
        max.z
      );
      pinned = { at: onScreen(top), text: current.tag };
    }
    const back = camera.quaternion.clone().invert();
    const wide = host.clientWidth >= WIDE;
    overlay.draw(
      measures.map(({ from, to, text }) => ({
        from: onScreen(from),
        to: onScreen(to),
        text,
      })),
      pinned,
      (current.marks ?? []).map(({ at, text }) => ({
        at: onScreen(turn.set(...at)),
        text,
      })),
      {
        at: new T.Vector2(wide ? 62 : 48, host.clientHeight - (wide ? 92 : 80)),
        ends: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ].map(([x, y, z]) => {
          const seen = turn.set(x, y, z).applyQuaternion(back);
          return new T.Vector2(seen.x, -seen.y);
        }),
      }
    );
    balanceOverlay.draw(
      current.cg ?? null,
      current.balance ?? null,
      current.shortfalls ?? [],
      {
        onScreen: (point) => onScreen(turn.set(...point)),
        // A section is drawn larger, so the limits need less of the span.
        spanM: current.view.name === "Section" ? span * 0.4 : span,
        side: ["Side", "Section"].includes(current.view.name),
        top: current.view.name === "Top",
      }
    );
    handles.draw(current.handles ?? []);
    drawNames(drawSection());
  }
  const halfSize = (part: Part) =>
    new T.Vector3(...(drawnSize(part) ?? [0, 0, 0])).multiplyScalar(1 / 2000);
  /** The names, led to where each part is now, even while it is dragged. */
  function drawNames(marks: T.Box2[]) {
    const { clientWidth: width, clientHeight: height } = host;
    const { left, right, top, bottom } = roomAround(width, current);
    const region = new T.Box2(
      new T.Vector2(left, top),
      new T.Vector2(width - right, height - bottom)
    );
    const names = (current.callouts ?? []).map(
      ({ id, text, at, part: isPart }): PlacedName => {
        const part = isPart
          ? current.parts.find((other) => other.id === id)
          : undefined;
        const middle =
          (part && gear.getObjectByName(id)?.position) ?? new T.Vector3(...at);
        const on = onScreen(middle);
        const box = new T.Box2(on.clone(), on.clone());
        if (part) {
          const half = halfSize(part);
          for (const x of [-1, 1])
            for (const y of [-1, 1])
              for (const z of [-1, 1])
                box.expandByPoint(
                  onScreen(turn.set(x, y, z).multiply(half).add(middle))
                );
        }
        const selected = Boolean(part) && id === current.selected;
        return {
          id,
          text: (selected && current.tag) || text,
          at: on,
          box,
          selected,
          onSelect: part && current.onSelect && (() => current.onSelect?.(id)),
        };
      }
    );
    if (current.cg) {
      const at = onScreen(turn.set(...current.cg));
      marks.push(new T.Box2(at.clone(), at.clone()).expandByScalar(14));
    }
    const figure = (x: number, y: number) =>
      new T.Box2(new T.Vector2(x - 60, y - 14), new T.Vector2(x + 60, y + 14));
    for (const { at } of current.shortfalls ?? []) {
      const { x, y } = onScreen(turn.set(...at));
      marks.push(figure(x, y - 28));
    }
    for (const { from, to } of measures) {
      const middle = onScreen(from).add(onScreen(to)).multiplyScalar(0.5);
      marks.push(figure(middle.x, middle.y));
    }
    callouts.draw(names, region, marks);
  }
  /** The datum, and the space above and below the selected part. */
  function drawSection(): T.Box2[] {
    if (current.view.name !== "Section") {
      sectionMarks.draw(null, []);
      return [];
    }
    const cut = current.cutM ?? 0;
    const heights = [...skins.flat().map(([, z]) => z), bounds.min.z, bounds.max.z];
    const reach = span * 0.05;
    const at = (x: number, z: number) => onScreen(turn.set(x, cut, z));
    const part = current.parts.find(({ id }) => id === current.selected);
    const position = part && gear.getObjectByName(part.id)?.position;
    const gaps: Parameters<typeof sectionMarks.draw>[1] = [];
    if (part && position && drawnSize(part)) {
      const { x, y, z } = halfSize(part);
      const { x: px, y: py, z: pz } = position;
      const room =
        Math.abs(py - cut) <= y
          ? roomIn(skins, { from: [px - x, pz - z], to: [px + x, pz + z] })
          : null;
      const gap = (from: number, space: number, up: 1 | -1) =>
        gaps.push({
          from: at(px, from),
          to: at(px, from + up * space),
          text:
            space < 0
              ? `${toText(-space * 1000, 1)} mm outside`
              : `${toText(space * 1000, 1)} mm`,
          bad: space < 0,
        });
      if (room) {
        gap(pz + z, room.above, 1);
        gap(pz - z, room.below, -1);
      }
    }
    sectionMarks.draw(
      [
        at(0, Math.max(...heights) + reach),
        at(0, Math.min(...heights) - reach),
      ],
      gaps
    );
    // The figure stands to the right of its line.
    return gaps.map(({ from, to }) => {
      const middle = (from.y + to.y) / 2;
      return new T.Box2(
        new T.Vector2(from.x - 6, middle - 14),
        new T.Vector2(from.x + 130, middle + 14)
      );
    });
  }
  /** Cuts the aircraft at the section and closes what was cut. */
  function laySection() {
    dispose(faces);
    skins = [];
    const on = current.view.name === "Section";
    const cut = current.cutM ?? 0;
    cutter.constant = -cut;
    for (const group of [washes, curves, hinges, floor]) group.visible = !on;
    for (const child of gear.children) {
      const part = current.parts.find(({ id }) => id === child.name)!;
      child.visible =
        !on ||
        part.id === current.selected ||
        (drawnSize(part) !== null &&
          part.point[1] + halfSize(part).y >= cut - 1e-6);
    }
    if (!on) return;
    for (const group of [shell, tubes, plates])
      group.traverse((item) => {
        if (item instanceof T.Mesh || item instanceof T.Line) {
          item.material.clippingPlanes = [cutter];
          if (item instanceof T.Mesh) item.material.side = T.DoubleSide;
        }
      });
    const skinCuts = cutsIn(shell, cut);
    const body = skinCuts.find(({ name }) => name === "body");
    skins = body ? body.loops : skinCuts.flatMap(({ loops }) => loops);
    for (const { name, loops } of skinCuts)
      faces.add(
        ...cutFace(loops, cut, {
          ...WING_FACE,
          opacity: name === "body" ? 0 : WING_FACE.opacity,
        })
      );
    for (const { loops, color } of [
      ...cutsIn(plates, cut),
      ...cutsIn(tubes, cut),
    ])
      faces.add(...cutFace(loops, cut, { color, opacity: 1 }));
  }
  /** Let go after the next frame, so that new skins reuse their shaders. */
  const spent: T.Material[] = [];
  let frame = 0;
  let last = 0;
  let angle = 0;
  let motion: { from: Pose; to: Pose; start: number } | null = null;
  /** Whether a person has turned the camera away from where it was aimed. */
  let turned = false;
  /** The ground and sky, in the photo view only. */
  let around: ReturnType<typeof createSky> | null = null;
  const spinning = (part: Part) =>
    current.propellers &&
    (around ? part.kind === "motor" : Boolean(current.hover) && liftsInHover(part));
  function turnBlades() {
    let lifts = 0;
    for (const part of current.parts) {
      const order = liftsInHover(part) ? lifts++ : 0;
      const asset = gear.getObjectByName(part.id);
      const turning = asset?.getObjectByName(BLADES_NAME);
      if (!asset || !turning) continue;
      const on = spinning(part);
      const sign = TURN_SIGN[order % TURN_SIGN.length];
      turning.scale.z = sign;
      turning.getObjectByName(BLUR_NAME)!.visible = on;
      // Stopped lift blades lie along the boom, where they drag the least.
      const rest = part.kind === "lift" ? Math.PI / 2 : 0;
      turning.rotation.x = on ? sign * angle + order * 0.6 : rest;
      turnDetail(asset, part, turning.rotation.x);
    }
    washes.children.forEach((column) => {
      ((column as T.Mesh).material as T.ShaderMaterial).uniforms.time.value =
        angle / 5;
    });
  }
  function tick(now: number) {
    frame = 0;
    const step = Math.min(50, now - last) / 1000;
    last = now;
    if (motion) {
      const share = Math.min(1, (now - motion.start) / TURN_MS);
      const eased = 1 - (1 - share) ** 3;
      stand(between(motion.from, motion.to, eased));
      if (share === 1) motion = null;
    } else {
      controls.update();
      if (turned) current.memory?.set(current.view.name, poseNow());
    }
    const turning = !calm && current.parts.some(spinning);
    if (turning) {
      angle += step * TURNS_PER_SECOND * 2 * Math.PI;
      turnBlades();
    }
    render();
    if (turning || motion) draw();
  }
  function draw() {
    if (frame) return;
    frame = requestAnimationFrame(tick);
  }
  controls.addEventListener("change", draw);
  controls.addEventListener("start", () => {
    motion = null;
    turned = true;
  });
  function resize() {
    const width = host.clientWidth,
      height = host.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    const { left, right, top, bottom } = roomAround(width, current);
    camera.setViewOffset(
      width,
      height,
      (right - left) / 2,
      (bottom - top) / 2,
      width,
      height
    );
    const kept = current.memory?.get(current.view.name);
    if (!kept) {
      aim(current.view.name, false);
      return;
    }
    turned = true;
    motion = null;
    measure(current.view.name);
    stand(kept);
    draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  const UPRIGHT = new T.Quaternion().setFromUnitVectors(
    new T.Vector3(0, 0, 1),
    new T.Vector3(0, 1, 0)
  );
  const LEVEL = UPRIGHT.clone().invert();
  /** Puts the camera at a pose. */
  function stand({ target, direction, half, degrees }: Pose) {
    camera.fov = degrees;
    controls.target.copy(target);
    camera.position
      .setFromSpherical(direction)
      .applyQuaternion(LEVEL)
      .multiplyScalar(half / slopeOf(degrees))
      .add(target);
    const reach = SLOPE_IN_3D / slopeOf(degrees);
    controls.minDistance = span * 0.02 * reach;
    controls.maxDistance = span * 8 * reach;
    camera.updateProjectionMatrix();
    controls.update();
  }
  const between = (from: Pose, to: Pose, share: number): Pose => {
    let sweep = to.direction.theta - from.direction.theta;
    sweep -= 2 * Math.PI * Math.round(sweep / (2 * Math.PI));
    const mix = (a: number, b: number) => a * (b / a) ** share;
    return {
      target: from.target.clone().lerp(to.target, share),
      direction: new T.Spherical(
        1,
        T.MathUtils.lerp(from.direction.phi, to.direction.phi, share),
        from.direction.theta + sweep * share
      ),
      half: mix(from.half, to.half),
      degrees: mix(from.degrees, to.degrees),
    };
  };
  const poseNow = (): Pose => {
    const away = camera.position.clone().sub(controls.target);
    const distance = away.length();
    return {
      target: controls.target.clone(),
      direction: new T.Spherical().setFromVector3(
        away.normalize().applyQuaternion(UPRIGHT)
      ),
      half: distance * slopeOf(camera.fov),
      degrees: camera.fov,
    };
  };
  /** Fits the aircraft, or the selected part, between the panels. */
  function aim(view: SceneView, smooth = !calm) {
    turned = false;
    current.memory?.set(view, null);
    measure(view);
    const chosen =
      view === "Detail" && current.selected
        ? gear.getObjectByName(current.selected)
        : undefined;
    const target = (chosen?.position ?? focus).clone();
    const direction = new T.Vector3(...DIRECTIONS[view]).normalize();
    const corners: T.Vector3[] = [];
    if (chosen) {
      const { min, max } = new T.Box3().setFromObject(chosen.children[0]);
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z]) corners.push(new T.Vector3(x, y, z));
    } else if (view === "Section" && skins.length) {
      const cut = current.cutM ?? 0;
      corners.push(
        ...skins.flat().map(([x, z]) => new T.Vector3(x, cut, z)),
        new T.Vector3(0, cut, 0)
      );
      for (const part of current.parts) {
        const half = halfSize(part);
        if (Math.abs(part.point[1] - cut) > half.y) continue;
        const middle = new T.Vector3(...part.point);
        corners.push(middle.clone().add(half), middle.sub(half));
      }
    } else {
      corners.push(...outline);
      // Include the full rotor sweep when fitting a VTOL, including estimates.
      for (const part of current.parts) {
        if (!liftsInHover(part)) continue;
        const radius =
          (part.propDiameterMm ?? part.estimate?.propDiameterMm ?? 0) / 2000;
        const [x, y, z] = part.point;
        const height = (drawnSize(part)?.[part.tilts ? 0 : 2] ?? 0) / 2000;
        for (const dx of [-radius, radius])
          for (const dy of [-radius, radius])
            corners.push(new T.Vector3(x + dx, y + dy, z + height));
      }
      corners.push(...measures.flatMap(({ from, to }) => [from, to]));
      if (current.hover)
        for (const { position } of washes.children)
          corners.push(
            position,
            position.clone().setZ(Math.max(ground, position.z - span * 0.3))
          );
    }
    const { clientWidth: width, clientHeight: height } = host;
    const { left, right, top, bottom } = roomAround(width, current);
    let share = chosen ? 0.4 : 1;
    // Names stand around the aircraft, so they need room inside the frame.
    if (!chosen && current.callouts) share = view === "Section" ? 0.66 : 0.86;
    const degrees = fieldOf(view);
    const slope = slopeOf(degrees);
    const high = slope * share * (1 - (top + bottom) / height);
    const wide = slope * share * camera.aspect * (1 - (left + right) / width);
    const looking = new T.Matrix4().lookAt(
      direction,
      new T.Vector3(),
      camera.up
    );
    const facing = new T.Quaternion().setFromRotationMatrix(looking);
    const back = facing.clone().invert();
    let distance = span;
    // Perspective shifts the middle of the outline, so centre it step by step.
    for (let pass = 0; pass < 8; pass++) {
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      const seen = corners.map((corner) =>
        corner.clone().sub(target).applyQuaternion(back)
      );
      distance = Math.max(
        ...seen.map(
          ({ x, y, z }) => z + Math.max(Math.abs(y) / high, Math.abs(x) / wide)
        )
      );
      for (const { x, y, z } of seen) {
        const depth = distance - z;
        x0 = Math.min(x0, x / depth);
        x1 = Math.max(x1, x / depth);
        y0 = Math.min(y0, y / depth);
        y1 = Math.max(y1, y / depth);
      }
      if (pass < 7)
        target.add(
          new T.Vector3((x0 + x1) / 2, (y0 + y1) / 2, 0)
            .multiplyScalar(distance)
            .applyQuaternion(facing)
        );
    }
    const to: Pose = {
      target,
      direction: new T.Spherical().setFromVector3(
        direction.applyQuaternion(UPRIGHT)
      ),
      half: distance * slope,
      degrees,
    };
    if (smooth) motion = { from: poseNow(), to, start: performance.now() };
    else {
      motion = null;
      stand(to);
    }
    draw();
  }
  /** Patterns stay on the graphics card unless the drawing itself closes. */
  function dispose(obj: T.Object3D, patterns = false) {
    obj.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.Line) {
        o.geometry.dispose();
        spent.push(o.material);
        if (patterns && o.material instanceof T.MeshStandardMaterial) {
          o.material.map?.dispose();
          o.material.normalMap?.dispose();
        }
      }
    });
    obj.clear();
  }
  /** The booms under the lift motors, and any tubes inside the airframe. */
  function layTubes() {
    dispose(tubes);
    for (const { from, to, outerMm, material } of current.tubes ?? [])
      layTube(new T.Vector3(...from), new T.Vector3(...to), outerMm, material);
    // A motor being dragged is ahead of its entry, so the drawing is read.
    const placed = current.parts.map((part) => ({
      ...part,
      point: gear.getObjectByName(part.id)!.position.toArray() as Point,
    }));
    for (const { from, to, outerMm, material } of boomTubes(
      placed,
      current.geometry.booms
    ))
      layTube(new T.Vector3(...from), new T.Vector3(...to), outerMm, material);
  }
  /** Ribs, and what holds the parts of the wing to each other and the body. */
  function layPlates() {
    dispose(plates);
    const { geometry, parts, ribs } = current;
    const fittings = [
      ...jointFittings(geometry, parts),
      ...bodyFrames(geometry),
    ];
    for (const { faces, material } of [...(ribs ? [ribs] : []), ...fittings]) {
      const skin = solidSkin(material);
      // A joint piece shares its surface with the wing, so it is drawn on top.
      skin.polygonOffset = true;
      skin.polygonOffsetFactor = -1;
      const solid = new T.Mesh(
        surfaceOf("wing", faces, patternMetres(material)),
        skin
      );
      solid.castShadow = true;
      solid.receiveShadow = true;
      plates.add(solid);
    }
    for (const { shelves, posts } of racksOf(geometry.body, parts))
      for (const { point, sizeMm } of [...shelves, ...posts]) {
        const solid = new T.Mesh(
          new T.BoxGeometry(...(sizeMm!.map((mm) => mm / 1000) as Point)),
          solidSkin("nylon")
        );
        solid.position.set(...point);
        solid.castShadow = true;
        solid.receiveShadow = true;
        plates.add(solid);
      }
  }
  function layHinges() {
    // The ink is shared, so only the shapes are let go.
    hinges.children.forEach((line) =>
      (line as LineSegments2).geometry.dispose()
    );
    hinges.clear();
    for (const path of current.hinges ?? []) {
      const line = path.map((point) => new T.Vector3(...point));
      hinges.add(
        ...strokes(
          line.slice(1).flatMap((point, i) => [line[i], point]),
          front
        )
      );
    }
  }
  function layTube(
    from: T.Vector3,
    to: T.Vector3,
    outerMm: number,
    material?: string
  ) {
    const along = to.clone().sub(from);
    const radius = outerMm / 2000;
    const surface = new T.CylinderGeometry(radius, radius, along.length(), 20);
    const repeat = patternMetres(material);
    const cloth = surface.getAttribute("uv");
    // Whole repeats around the tube, so that the pattern meets itself.
    const around = Math.max(1, Math.round((2 * Math.PI * radius) / repeat));
    for (let i = 0; i < cloth.count; i++)
      cloth.setXY(
        i,
        cloth.getX(i) * around,
        (cloth.getY(i) * along.length()) / repeat
      );
    const tube = new T.Mesh(surface, solidSkin(material));
    tube.castShadow = true;
    tube.receiveShadow = true;
    tube.position.copy(from).addScaledVector(along, 0.5);
    tube.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      along.normalize()
    );
    tubes.add(tube);
  }
  /** The faces of one part, with its covering laid over it at true size. */
  function surfaceOf(id: string, faces: Face[], repeat: number) {
    const vertices: number[] = [];
    for (const face of faces)
      for (let i = 1; i < face.length - 1; i++)
        vertices.push(...face[0], ...face[i], ...face[i + 1]);
    const surface = new T.BufferGeometry();
    surface.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    surface.setAttribute("normal", smoothNormals(vertices));
    const at = surface.getAttribute("position");
    const normal = surface.getAttribute("normal");
    const cloth: number[] = [];
    for (let i = 0; i < at.count; i += 3) {
      const upright =
        id === "fin" || Math.abs(normal.getY(i)) > Math.abs(normal.getZ(i));
      for (let k = i; k < i + 3; k++) {
        const across = upright ? at.getZ(k) : at.getY(k);
        // Grain runs along the body, and along the span of everything else.
        const [u, v] =
          id === "body" ? [at.getX(k), across] : [across, at.getX(k)];
        cloth.push(u / repeat, v / repeat);
      }
    }
    surface.setAttribute("uv", new T.Float32BufferAttribute(cloth, 2));
    return surface;
  }
  /** Cuts that take the top off the body. */
  function openings(id: string, { body }: Geometry) {
    if (!body || id !== "body") return {};
    const top = new T.Plane(new T.Vector3(0, 0, -1), 0);
    const tail = raisedTailX(body);
    if (tail === null) return { clippingPlanes: [top] };
    // A raised tail stays whole, since the tail surfaces stand on it.
    return {
      clipIntersection: true,
      clippingPlanes: [top, new T.Plane(new T.Vector3(1, 0, 0), -tail)],
    };
  }
  function layShell(next: Props) {
    dispose(shell);
    const thickness = next.geometry.thickness!;
    const sectioned = next.view.name === "Section";
    const solid = next.skin === "solid" || next.skin === "open";
    const vertices = new Map<string, T.Vector3>();
    for (const at of meshOf(next.geometry, thickness).flat())
      vertices.set(at.map((n) => n.toFixed(4)).join(), new T.Vector3(...at));
    outline = [...vertices.values()];
    bounds = new T.Box3().setFromPoints(outline);
    focus = bounds.getCenter(new T.Vector3());
    span = Math.max(...bounds.getSize(new T.Vector3()).toArray());
    unit = span * 0.018;
    if (next.skin !== "none")
      for (const { id, faces } of partFaces(next.geometry, thickness, SMOOTH)) {
        const surface = surfaceOf(id, faces, patternMetres(next.material));
        const material = solid
          ? solidSkin(next.material)
          : glassSkin(next.shellStrength);
        const cut =
          next.skin === "open" && !sectioned
            ? openings(id, next.geometry)
            : {};
        Object.assign(material, cut);
        const skin = new T.Mesh(surface, material);
        skin.name = id;
        skin.castShadow = true;
        skin.receiveShadow = solid;
        skin.add(
          new T.LineSegments(
            new T.EdgesGeometry(surface, 32),
            new T.LineBasicMaterial({
              color: solid ? 0x14171a : 0x3d5560,
              transparent: true,
              opacity: solid ? 0.35 : 0.55,
              ...cut,
            })
          )
        );
        shell.add(skin);
      }
    const { body } = next.geometry;
    if (!sectioned && next.skin === "open" && body && raisedTailX(body) === null)
      shell.add(
        new T.LineLoop(
          new T.BufferGeometry().setFromPoints(
            bodyLoop(body).map(([x, y]) => new T.Vector3(x, y, 0))
          ),
          new T.LineBasicMaterial({ color: 0x14171a })
        )
      );
    if (next.parent?.wing)
      for (const path of outlinesOf(next.parent)) {
        const ghost = new T.LineLoop(
          new T.BufferGeometry().setFromPoints(
            path.map((p) => new T.Vector3(...p))
          ),
          new T.LineDashedMaterial({
            color: 0x5a6068,
            dashSize: span / 90,
            gapSize: span / 130,
          })
        );
        ghost.computeLineDistances();
        shell.add(ghost);
      }
  }
  /** The moving air under each lift rotor. */
  function layWashes() {
    dispose(washes);
    if (!current.hover || !current.propellers) return;
    for (const part of current.parts) {
      const diameter = part.propDiameterMm ?? part.estimate?.propDiameterMm;
      if (!liftsInHover(part) || !diameter) continue;
      const column = wash(diameter / 2000);
      const height = drawnSize(part)?.[part.tilts ? 0 : 2] ?? 0;
      column.position
        .set(...part.point)
        .setZ(part.point[2] + ((part.below ? -1 : 1) * height) / 2000);
      washes.add(column);
    }
  }
  /** Lift as a sheet standing on each surface. */
  function layCurves() {
    dispose(curves);
    for (const { points } of current.lift ?? []) {
      const both = [
        ...points
          .map(({ at: [x, y, z], heightM }) => ({ x, y: -y, z, heightM }))
          .reverse(),
        ...points.map(({ at: [x, y, z], heightM }) => ({ x, y, z, heightM })),
      ];
      const sheet = new T.BufferGeometry();
      sheet.setAttribute(
        "position",
        new T.Float32BufferAttribute(
          both.flatMap(({ x, y, z, heightM }) => [x, y, z, x, y, z + heightM]),
          3
        )
      );
      sheet.setIndex(
        both.slice(1).flatMap((_, i) => {
          const a = 2 * i;
          return [a, a + 1, a + 2, a + 1, a + 3, a + 2];
        })
      );
      const fill = new T.Mesh(
        sheet,
        new T.MeshBasicMaterial({
          color: 0x1c4fa1,
          transparent: true,
          opacity: 0.16,
          side: T.DoubleSide,
          depthWrite: false,
        })
      );
      fill.renderOrder = 5;
      const blue = { color: 0x1c4fa1 };
      const tops = both.map(
        ({ x, y, z, heightM }) => new T.Vector3(x, y, z + heightM)
      );
      const stems = both.flatMap(({ x, y, z }, i) => [
        new T.Vector3(x, y, z),
        tops[i],
      ]);
      curves.add(
        fill,
        ...strokes(
          tops.slice(1).flatMap((top, i) => [tops[i], top]),
          inkLine({ ...blue, linewidth: 2 })
        ),
        ...strokes(
          stems,
          inkLine({ ...blue, transparent: true, opacity: 0.35 })
        )
      );
    }
  }
  function laySky() {
    const place = current.view.name === "Photo" ? current.place : undefined;
    if (place !== around?.place) {
      if (around) {
        scene.remove(around.sky);
        around.dispose();
      }
      around = place ? createSky(renderer, place) : null;
      if (around) scene.add(around.sky);
      scene.environment = around?.light ?? light.texture;
    }
    floor.visible = !around;
    overlay.layer.style.display = around ? "none" : "";
    const { color, power } = place
      ? SUNLIGHT[place]
      : { color: 0xffffff, power: 1.7 };
    sun.color.set(color);
    sun.intensity = power;
    // A low sun grazes the skin, which would otherwise shade itself in spots.
    sun.shadow.normalBias = around ? 0.014 : 0.004;
  }
  /** The photo without the panels, as a file. */
  async function picture() {
    const canvasSize = renderer.getSize(new T.Vector2());
    const ratio = renderer.getPixelRatio();
    const { aspect } = camera;
    const view = { ...camera.view! };
    renderer.setPixelRatio(1);
    renderer.setSize(PICTURE.width, PICTURE.height, false);
    camera.aspect = PICTURE.width / PICTURE.height;
    camera.clearViewOffset();
    const { left, right } = roomAround(canvasSize.x, current);
    camera.zoom = canvasSize.x / (canvasSize.x - left - right);
    render();
    // Read in the same task as the drawing, while the canvas still holds it.
    const file = new Promise<Blob | null>((done) => canvas.toBlob(done));
    renderer.setPixelRatio(ratio);
    renderer.setSize(canvasSize.x, canvasSize.y);
    camera.aspect = aspect;
    camera.zoom = 1;
    Object.assign(camera, { view });
    render();
    return file;
  }
  /** What is between the panels, as a file, with the names and lines on it. */
  async function drawing() {
    render();
    const { clientWidth: width, clientHeight: height } = host;
    const { left, right, top, bottom } = roomAround(width, current);
    const ratio = Math.max(2, renderer.getPixelRatio());
    const sheet = document.createElement("canvas");
    sheet.width = (width - left - right) * ratio;
    sheet.height = (height - top - bottom) * ratio;
    const pen = sheet.getContext("2d");
    if (!pen) return null;
    pen.fillStyle = "#F1F0EC";
    pen.fillRect(0, 0, sheet.width, sheet.height);
    pen.scale(ratio, ratio);
    pen.translate(-left, -top);
    pen.drawImage(canvas, 0, 0, width, height);
    paintOverlay(overlay.layer, pen);
    return new Promise<Blob | null>((done) => sheet.toBlob(done));
  }
  /** Clear of the lowest blade, and well below an aircraft in the air. */
  function layGround() {
    const lowest = Math.min(
      bounds.min.z,
      ...current.parts.map((part) =>
        part.kind === "motor"
          ? shaftPoint(part)[2] - (part.propDiameterMm ?? 0) / 2000
          : bounds.min.z
      )
    );
    const radii = current.parts.map((part) =>
      liftsInHover(part) ? (part.propDiameterMm ?? 0) / 2000 : 0
    );
    const gear = current.parts.find((part) => part.gear)?.gear;
    if (current.hover)
      ground =
        lowest -
        Math.max(span * 0.02, ...radii.map((radius) => WASH_RADII * radius));
    else ground = gear ? gear.gear.groundZ : lowest - span * 0.02;
    placeFloor(focus, ground, span);
    sun.position
      .copy(focus)
      .add(
        turn
          .set(...(around ? SUN[around.place] : SUN_IN_STUDIO))
          .setLength(span * 3.2)
      );
    sun.target.position.copy(focus);
    const { camera: eye } = sun.shadow;
    eye.left = eye.bottom = -span * 0.95;
    eye.right = eye.top = span * 0.95;
    eye.near = span * 0.5;
    eye.far = span * 7;
    eye.updateProjectionMatrix();
  }
  function update(next: Props, initial = false) {
    const aimed = current.view !== next.view || current.hover !== next.hover;
    if (
      initial ||
      current.geometry !== next.geometry ||
      current.parent !== next.parent ||
      current.material !== next.material ||
      current.skin !== next.skin ||
      (current.view !== next.view &&
        [current, next].some(({ view }) => view.name === "Section"))
    )
      layShell(next);
    current = next;
    const shapeOf = (part: Part) =>
      JSON.stringify([
        part.kind,
        part.sizeMm,
        part.estimate,
        part.propDiameterMm,
        part.propPitchMm,
        part.engineId,
        part.pusher,
        part.below,
        part.cantDeg,
        Math.sign(part.point[1]),
        unit,
      ]);
    for (const child of [...gear.children]) {
      const part = next.parts.find((p) => p.id === child.name);
      if (
        !part ||
        child.userData.shape !== shapeOf(part) ||
        child.userData.detail !== next.models?.[part.id]
      ) {
        gear.remove(child);
        removeDetail(child);
        dispose(child);
      }
    }
    for (const part of next.parts) {
      let asset = gear.getObjectByName(part.id);
      if (!asset) {
        asset = measuredModel(part, unit);
        asset.name = part.id;
        asset.userData.shape = shapeOf(part);
        const detail = next.models?.[part.id];
        asset.userData.detail = detail;
        if (detail) addDetail(asset, part, detail);
        gear.add(asset);
      }
      asset.traverse((item) => {
        if (item instanceof T.Mesh && !item.material.depthWrite) return;
        item.castShadow = true;
        // A clear shell would otherwise darken what is inside it.
        item.receiveShadow = next.skin !== "glass";
      });
      asset.position.set(...part.point);
      // A tilting motor faces up in a hover and forward in cruise.
      asset.rotation.y = part.tilts && next.hover ? Math.PI / 2 : 0;
      asset.updateMatrixWorld(true);
      const blades = asset.getObjectByName(PROPELLER_NAME);
      if (blades) blades.visible = next.propellers;
      if (part.id === next.selected)
        halo.box.setFromObject(asset.children[0]).expandByScalar(unit * 0.12);
    }
    for (const child of shell.children)
      if (child instanceof T.Mesh && child.material.uniforms?.strength)
        child.material.uniforms.strength.value = next.shellStrength ?? 1;
    layTubes();
    layPlates();
    layHinges();
    layWashes();
    layCurves();
    laySky();
    layGround();
    laySection();
    turnBlades();
    halo.visible = !!next.selected;
    cg.visible = !!next.cg;
    if (next.cg) {
      cg.position.set(...next.cg);
      cg.scale.setScalar(unit * 0.55);
      cg.material.color.set(next.balance?.alert ? 0xe8452b : 0xffffff);
    }
    if (initial) resize();
    else if (aimed) aim(next.view.name);
    else {
      measure(next.view.name);
      draw();
    }
  }
  update(props, true);
  const ray = new T.Raycaster(),
    plane = new T.Plane(),
    offset = new T.Vector3();
  // Lines otherwise catch the pointer from a metre away.
  ray.params.Line.threshold = 0;
  let drag: T.Object3D | undefined;
  let moved = false;
  const cast = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height
      ),
      camera
    );
  };
  const handles = createHandles(overlay.layer, {
    onScreen,
    distanceAlong: (e, at, along) => {
      cast(e);
      const { origin, direction } = ray.ray;
      const apart = at.clone().sub(origin);
      const across = along.dot(direction);
      return (
        (across * direction.dot(apart) - along.dot(apart)) /
        (1 - across ** 2)
      );
    },
    nearSide: () => (camera.position.y > controls.target.y + 0.01 ? 1 : -1),
    spanM: () => span,
    redraw: draw,
    onDrag: (changes) => {
      motion = null;
      current.onHandle?.(changes);
    },
  });
  function down(e: PointerEvent) {
    if (e.button !== 0 || (current.fixed && !current.onSelect)) return;
    cast(e);
    const whole = (item: T.Object3D): T.Object3D =>
      item.parent && item.parent !== gear ? whole(item.parent) : item;
    // A section hides the parts in front of it, which a ray still meets.
    const hit = ray
      .intersectObject(gear, true)
      .map(({ object }) => whole(object))
      .find(({ visible }) => visible);
    if (!hit) return;
    if (current.fixed) {
      current.onSelect?.(hit.name);
      return;
    }
    // The plane must face the camera, or a small drag moves the part metres.
    const facing = camera.getWorldDirection(new T.Vector3());
    const normal = new T.Vector3(0, 0, 1);
    if (Math.abs(facing.z) < 0.15)
      if (Math.abs(facing.x) > Math.abs(facing.y)) normal.set(1, 0, 0);
      else normal.set(0, 1, 0);
    plane.setFromNormalAndCoplanarPoint(normal, hit.position);
    if (!ray.ray.intersectPlane(plane, offset)) return;
    offset.sub(hit.position);
    e.stopImmediatePropagation();
    canvas.setPointerCapture(e.pointerId);
    moved = false;
    drag = hit;
    motion = null;
    current.onSelect?.(hit.name);
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    cast(e);
    const point = ray.ray.intersectPlane(plane, new T.Vector3());
    if (point) {
      moved = true;
      point.sub(offset);
      const part = current.parts.find(({ id }) => id === drag!.name);
      const free = part ? enteredAxes(part) : axisKeys;
      axisKeys.forEach((axis) => {
        if (!free.includes(axis)) point[axis] = drag!.position[axis];
      });
      if (current.rail && drag.name === "battery") drag.position.x = point.x;
      else drag.position.copy(point);
      drag.updateMatrixWorld(true);
      layTubes();
      if (current.view.name === "Section") laySection();
      halo.box.setFromObject(drag.children[0]).expandByScalar(unit * 0.12);
      draw();
    }
  }
  function up(e: PointerEvent) {
    if (!drag) return;
    const asset = drag;
    drag = undefined;
    if (moved && e.type === "pointerup")
      current.onMove?.(asset.name, asset.position.toArray() as Point);
    else update(current);
  }
  canvas.addEventListener("pointerdown", down, true);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  return {
    update,
    picture,
    drawing,
    close: () => {
      around?.dispose();
      observer.disconnect();
      cancelAnimationFrame(frame);
      controls.dispose();
      removeDetail(gear);
      dispose(scene, true);
      spent.forEach((material) => material.dispose());
      light.dispose();
      renderer.dispose();
      canvas.remove();
      overlay.layer.remove();
    },
  };
}

/** The aircraft at true scale, filling the window behind the panels. */
export default function AircraftScene({
  ref,
  ...props
}: Props & { ref?: Ref<SceneCamera> }) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof createScene> | null>(null);
  const [failed, fail] = useState(false);
  useImperativeHandle(ref, () => ({
    picture: async () => instance.current?.picture() ?? null,
    drawing: async () => instance.current?.drawing() ?? null,
  }));
  useEffect(() => {
    if (!host.current || failed) return;
    if (instance.current) {
      instance.current.update(props);
      return;
    }
    try {
      instance.current = createScene(host.current, props);
    } catch {
      queueMicrotask(() => fail(true));
    }
  }, [failed, props]);
  useEffect(
    () => () => {
      instance.current?.close();
      instance.current = null;
    },
    []
  );
  if (failed) return props.fallback;
  return (
    <div
      ref={host}
      className="absolute inset-0 cursor-grab touch-none overflow-hidden active:cursor-grabbing"
    />
  );
}
