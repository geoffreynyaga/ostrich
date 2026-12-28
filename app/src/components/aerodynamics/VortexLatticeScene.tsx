import { useEffect, useMemo, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import type {
  AeroPoint,
  VlmPanelOutput,
  VlmSolution,
} from "../../api/aerodynamicsLab";
import { createFloor, studioLight } from "../scene/studio";

export type LatticeCamera = "3D" | "Top" | "Side" | "Front";

export interface LatticeDisplayOptions {
  camera: LatticeCamera;
  showGrid: boolean;
  showVortices: boolean;
  showWake: boolean;
  showComparison: boolean;
}

/** Where the aircraft has moved to, as changes from steady flight. */
export interface AircraftPose {
  /** The point it turns about. */
  about: AeroPoint;
  /** Right wing down. */
  bankDeg: number;
  /** Nose up. */
  pitchDeg: number;
  /** Nose right. */
  headingDeg: number;
  riseM: number;
}

/** Blue for the least loaded panel, through teal and ochre, to red for the most. */
const COLOR_STOPS: readonly [number, [number, number, number]][] = [
  [0.0, [0.19, 0.38, 0.56]],
  [0.35, [0.17, 0.61, 0.66]],
  [0.7, [0.89, 0.63, 0.24]],
  [1.0, [0.81, 0.26, 0.16]],
];

export function loadingColorRgb(t: number): [number, number, number] {
  const u = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  for (let i = 1; i < COLOR_STOPS.length; i++) {
    const [t0, c0] = COLOR_STOPS[i - 1];
    const [t1, c1] = COLOR_STOPS[i];
    if (u <= t1 || i === COLOR_STOPS.length - 1) {
      const f = t1 > t0 ? (u - t0) / (t1 - t0) : 0;
      return [
        c0[0] + f * (c1[0] - c0[0]),
        c0[1] + f * (c1[1] - c0[1]),
        c0[2] + f * (c1[2] - c0[2]),
      ];
    }
  }
  return COLOR_STOPS[0][1];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  const ch = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v * 255)))
      .toString(16)
      .padStart(2, "0");
  return `#${ch(r)}${ch(g)}${ch(b)}`;
}

const CAMERA_DIRECTIONS: Record<LatticeCamera, [number, number, number]> = {
  "3D": [-0.95, -1.25, 0.85],
  Top: [0.0001, 0, 1],
  Side: [0, -1, 0],
  Front: [-1, 0, 0],
};

function disposeObjectTree(root: T.Object3D) {
  root.traverse((obj) => {
    if (
      obj instanceof T.Mesh ||
      obj instanceof T.Line ||
      obj instanceof T.LineSegments
    ) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => m.dispose());
    }
  });
}

/** The allowed range of the balance point, in metres aft of the datum. */
export interface BalanceLimitMark {
  forward: number | null;
  aft: number | null;
  /** What is wrong, in a few words. Null inside the limits. */
  alert: string | null;
}

interface MarkerSpec {
  position: AeroPoint;
  label: string;
  color: number;
  accent?: boolean;
}

const markerBall = (
  { position, color }: MarkerSpec,
  { referenceSpanM }: VlmSolution
) => {
  const ball = new T.Mesh(
    new T.SphereGeometry(Math.max(0.015, referenceSpanM * 0.012), 18, 14),
    new T.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.1 })
  );
  ball.position.set(...position);
  return ball;
};

/** The aircraft's outside in one plain colour, for showing how it moves. */
function buildShellGroup(shell: AeroPoint[][]): T.Group {
  const corners = shell.flatMap((face) =>
    face.slice(2).flatMap((c, i) => [...face[0], ...face[i + 1], ...c])
  );
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(corners, 3));
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      color: 0x747b83,
      roughness: 0.6,
      metalness: 0.05,
      side: T.DoubleSide,
    })
  );
  mesh.castShadow = true;
  return new T.Group().add(mesh);
}

function buildLatticeGroup(
  solution: VlmSolution,
  comparison: VlmSolution | null,
  options: LatticeDisplayOptions,
  cgX?: number | null,
  alert?: string | null
): { group: T.Group; markers: MarkerSpec[] } {
  const group = new T.Group();
  const { panels } = solution;

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const gridEdges: number[] = [];
  const vortexLines: number[] = [];

  panels.forEach((panel, idx) => {
    const [c0, c1, c2, c3] = panel.corners;
    const baseVertex = idx * 4;
    positions.push(...c0, ...c1, ...c2, ...c3);

    const { r, g, b } = new T.Color().setRGB(
      ...loadingColorRgb(panel.normalizedLoading),
      T.SRGBColorSpace
    );
    for (let k = 0; k < 4; k++) colors.push(r, g, b);

    indices.push(
      baseVertex,
      baseVertex + 1,
      baseVertex + 2,
      baseVertex,
      baseVertex + 2,
      baseVertex + 3
    );

    gridEdges.push(...c0, ...c1, ...c1, ...c2, ...c2, ...c3, ...c3, ...c0);

    const [a, bPt] = panel.boundVortex;
    vortexLines.push(...a, ...bPt);
  });

  const panelGeom = new T.BufferGeometry();
  panelGeom.setAttribute(
    "position",
    new T.Float32BufferAttribute(positions, 3)
  );
  panelGeom.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  panelGeom.setIndex(indices);
  panelGeom.computeVertexNormals();

  // Unlit, so a panel shows the same colour as the scale.
  const panelMat = new T.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const panelMesh = new T.Mesh(panelGeom, panelMat);
  panelMesh.castShadow = true;
  panelMesh.receiveShadow = true;
  group.add(panelMesh);

  if (options.showGrid && gridEdges.length > 0) {
    const gridGeom = new T.BufferGeometry();
    gridGeom.setAttribute(
      "position",
      new T.Float32BufferAttribute(gridEdges, 3)
    );
    const gridMat = new T.LineBasicMaterial({
      color: 0x14171a,
      transparent: true,
      opacity: 0.28,
    });
    group.add(new T.LineSegments(gridGeom, gridMat));
  }

  if (options.showVortices && vortexLines.length > 0) {
    const vortexGeom = new T.BufferGeometry();
    vortexGeom.setAttribute(
      "position",
      new T.Float32BufferAttribute(vortexLines, 3)
    );
    const vortexMat = new T.LineBasicMaterial({
      color: 0x14171a,
      transparent: true,
      opacity: 0.85,
    });
    group.add(new T.LineSegments(vortexGeom, vortexMat));
  }

  if (options.showWake && solution.wakeLines.length > 0) {
    solution.wakeLines.forEach((line) => {
      const pts = line.points.map(([x, y, z]) => new T.Vector3(x, y, z));
      const geom = new T.BufferGeometry().setFromPoints(pts);
      const mat = new T.LineBasicMaterial({
        color: line.isTipVortex ? 0x2b5b84 : 0x5a6068,
        transparent: true,
        opacity: line.isTipVortex ? 0.82 : 0.36,
      });
      const wakeLine = new T.Line(geom, mat);
      wakeLine.userData.isWake = true;
      group.add(wakeLine);
    });
  }

  if (options.showComparison && comparison && comparison.panels.length > 0) {
    const compEdges: number[] = [];
    comparison.panels.forEach((panel) => {
      const [c0, c1, c2, c3] = panel.corners;
      // Lift slightly in z (+0.002 * span) so coplanar panels stay visually crisp.
      const lift = Math.max(0.003, solution.referenceSpanM * 0.002);
      const bump = ([x, y, z]: AeroPoint): AeroPoint => [x, y, z + lift];
      const [p0, p1, p2, p3] = [bump(c0), bump(c1), bump(c2), bump(c3)];
      compEdges.push(...p0, ...p1, ...p1, ...p2, ...p2, ...p3, ...p3, ...p0);
    });
    const compGeom = new T.BufferGeometry();
    compGeom.setAttribute(
      "position",
      new T.Float32BufferAttribute(compEdges, 3)
    );
    const compMat = new T.LineBasicMaterial({
      color: 0x3f454b,
      transparent: true,
      opacity: 0.72,
    });
    group.add(new T.LineSegments(compGeom, compMat));
  }

  const markers: MarkerSpec[] = [
    {
      position: [solution.neutralX, 0, 0],
      label: "Neutral point",
      color: 0x14171a,
    },
  ];
  if (cgX !== undefined && cgX !== null && Number.isFinite(cgX)) {
    const wrong =
      Boolean(alert) ||
      (solution.staticMargin !== null && solution.staticMargin < 0);
    markers.push({
      position: [cgX, 0, 0],
      label: alert ?? "Balance",
      color: wrong ? 0xe8452b : 0x2b5b84,
      accent: wrong,
    });
  }

  group.add(...markers.map((marker) => markerBall(marker, solution)));
  return { group, markers };
}

/** Half the length of a limit line, as a share of the span. */
const LIMIT_REACH = 0.06;

interface ViewerState {
  solution: VlmSolution;
  comparison: VlmSolution | null;
  options: LatticeDisplayOptions;
  cgX?: number | null;
  shell?: AeroPoint[][];
  balance?: BalanceLimitMark | null;
}

/** The aircraft's outside, with the balance point seen through it when wrong. */
function shellWithAlert({ shell, solution, cgX, balance }: ViewerState): {
  group: T.Group;
  markers: MarkerSpec[];
} {
  const group = buildShellGroup(shell!);
  if (!balance?.alert || typeof cgX !== "number") return { group, markers: [] };
  const marker: MarkerSpec = {
    position: [cgX, 0, 0],
    label: balance.alert,
    color: 0xe8452b,
    accent: true,
  };
  const ball = markerBall(marker, solution);
  ball.material.depthTest = false;
  ball.material.transparent = true;
  ball.renderOrder = 20;
  group.add(ball);
  return { group, markers: [marker] };
}

function createVlmViewer(host: HTMLDivElement, overlay: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  host.prepend(canvas);

  const scene = new T.Scene();
  scene.background = new T.Color(0xf1f0ec);
  const env = studioLight(renderer);
  scene.environment = env.texture;

  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, 500);
  camera.up.set(0, 0, 1);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.minZoom = 0.25;
  controls.maxZoom = 30;

  const key = new T.DirectionalLight(0xfff9eb, 2.0);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.004;

  const floor = createFloor();
  scene.add(
    key,
    key.target,
    new T.HemisphereLight(0xfffefa, 0xbab6ab, 1.15),
    floor.floor
  );

  let model = new T.Group();
  let markers: MarkerSpec[] = [];
  let limitLines: [AeroPoint, AeroPoint][] = [];
  let currentCamera: LatticeCamera | null = null;
  let extent = 1;
  let centre = new T.Vector3();
  let width = Math.max(1, host.clientWidth);
  let height = Math.max(1, host.clientHeight);
  let pending = 0;
  let pose: AircraftPose | null = null;

  function applyPose() {
    if (!pose) return;
    const turn = (deg: number) => (deg * Math.PI) / 180;
    const about = new T.Vector3(...pose.about);
    // Aft, right and up: banking right, pitching up and turning right.
    model.rotation.set(
      -turn(pose.bankDeg),
      turn(pose.pitchDeg),
      -turn(pose.headingDeg),
      "ZYX"
    );
    model.position
      .copy(about)
      .sub(about.clone().applyEuler(model.rotation))
      .add(new T.Vector3(0, 0, pose.riseM));
    model.updateMatrixWorld(true);
  }

  function drawOverlay() {
    const ctx = overlay.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (
      overlay.width !== Math.round(width * dpr) ||
      overlay.height !== Math.round(height * dpr)
    ) {
      overlay.width = Math.round(width * dpr);
      overlay.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const project = ([x, y, z]: AeroPoint) => {
      const v = new T.Vector3(x, y, z)
        .applyMatrix4(model.matrixWorld)
        .project(camera);
      return {
        x: ((1 + v.x) * width) / 2,
        y: ((1 - v.y) * height) / 2,
      };
    };

    ctx.strokeStyle = "#b7361f";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    limitLines.forEach(([from, to]) => {
      const a = project(from);
      const b = project(to);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    markers.forEach((marker, idx) => {
      const pt = project(marker.position);
      if (pt.x < -40 || pt.x > width + 40 || pt.y < -40 || pt.y > height + 40) {
        return;
      }
      const offsetY = idx === 0 ? -36 : 36;
      const offsetX = idx === 0 ? 22 : -22;
      ctx.font = "600 13px Figtree, system-ui, sans-serif";
      const textWidth = ctx.measureText(marker.label).width;
      const room = textWidth / 2 + 20;
      const lx = Math.max(room, Math.min(width - room, pt.x + offsetX));
      const ly = Math.max(24, Math.min(height - 24, pt.y + offsetY));

      ctx.beginPath();
      ctx.strokeStyle = marker.accent ? "#b7361f" : "#14171a";
      ctx.lineWidth = 1.25;
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(lx, ly);
      ctx.stroke();

      const padX = 8;
      const boxW = textWidth + padX * 2;
      const boxH = 22;
      ctx.fillStyle = marker.accent ? "#fdece7" : "#fdfcfa";
      ctx.fillRect(lx - boxW / 2, ly - boxH / 2, boxW, boxH);
      ctx.fillStyle = marker.accent ? "#b7361f" : "#14171a";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(marker.label, lx, ly + 0.5);
    });
  }

  function draw() {
    pending = 0;
    renderer.render(scene, camera);
    drawOverlay();
  }

  const schedule = () => {
    if (!pending) pending = requestAnimationFrame(draw);
  };
  controls.addEventListener("change", schedule);

  function fit(mode: LatticeCamera, resetDirection: boolean) {
    const dir = resetDirection
      ? new T.Vector3().fromArray(CAMERA_DIRECTIONS[mode])
      : camera.position.clone().sub(controls.target);
    if (dir.lengthSq() < 1e-6) {
      dir.fromArray(CAMERA_DIRECTIONS[mode]);
    }
    camera.up.set(0, 0, 1);
    if (mode === "Top") camera.up.set(-1, 0, 0);
    controls.enableRotate = mode === "3D";
    controls.target.copy(centre);
    camera.position
      .copy(centre)
      .addScaledVector(dir.normalize(), Math.max(extent * 3.5, 1));
    camera.far = Math.max(extent * 20, 50);
    camera.lookAt(centre);
    camera.updateMatrixWorld();

    const bounds = new T.Box3();
    const point = new T.Vector3();
    const mat = new T.Matrix4();
    model.traverse((o) => {
      if (!(
        o instanceof T.Mesh ||
        o instanceof T.Line ||
        o instanceof T.LineSegments
      ))
        return;
      if (o.userData.isWake) return;
      mat.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
      const pos = o.geometry.getAttribute("position");
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        bounds.expandByPoint(
          point.fromBufferAttribute(pos, i).applyMatrix4(mat)
        );
      }
    });

    const size = bounds.isEmpty()
      ? new T.Vector3(extent, extent, extent)
      : bounds.getSize(new T.Vector3());
    const aspect = width / Math.max(1, height);
    const half = Math.max(size.y / 1.35, size.x / aspect / 1.45, 0.2);
    camera.left = -half * aspect;
    camera.right = half * aspect;
    camera.top = half;
    camera.bottom = -half;
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.update();
  }

  function resizeToHost() {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    if (currentCamera) {
      fit(currentCamera, false);
      schedule();
    }
  }

  const resize = new ResizeObserver(resizeToHost);
  resize.observe(host);
  renderer.setSize(width, height, false);

  return {
    update(next: ViewerState) {
      scene.remove(model);
      disposeObjectTree(model);

      const { balance, cgX } = next;
      const reach = next.solution.referenceSpanM * LIMIT_REACH;
      limitLines =
        typeof cgX === "number" && balance && (!next.shell || balance.alert)
          ? [balance.forward, balance.aft]
              .filter((x) => x !== null)
              .map((x) => [
                [x, -reach, 0],
                [x, reach, 0],
              ])
          : [];
      const built = next.shell
        ? shellWithAlert(next)
        : buildLatticeGroup(
            next.solution,
            next.comparison,
            next.options,
            next.cgX,
            next.balance?.alert
          );
      model = built.group;
      markers = built.markers;
      scene.add(model);
      model.updateMatrixWorld(true);

      // Compute bounds over solid wing/tail panels so wake length doesn't shrink the wing.
      const wingBounds = new T.Box3();
      model.traverse((obj) => {
        if (obj instanceof T.Mesh) {
          wingBounds.expandByObject(obj);
        }
      });
      const prevExtent = extent;
      extent = wingBounds.isEmpty()
        ? Math.max(next.solution.referenceSpanM, 1)
        : Math.max(0.2, wingBounds.getSize(new T.Vector3()).length());
      centre = wingBounds.isEmpty()
        ? new T.Vector3(next.solution.neutralX, 0, 0)
        : wingBounds.getCenter(new T.Vector3());

      const floorZ = wingBounds.isEmpty()
        ? -extent * 0.25
        : wingBounds.min.z - extent * 0.16;
      floor.place(centre, floorZ, extent * 1.15);
      floor.floor.visible =
        next.options.camera === "3D" || next.options.camera === "Top";

      key.position
        .copy(centre)
        .addScaledVector(new T.Vector3(-0.5, -0.7, 1.3), extent);
      key.target.position.copy(centre);
      Object.assign(key.shadow.camera, {
        left: -extent,
        right: extent,
        top: extent,
        bottom: -extent,
        near: 0.001,
        far: extent * 6,
      });
      key.shadow.camera.updateProjectionMatrix();

      const cameraChanged = currentCamera !== next.options.camera;
      const sizeChanged = Math.abs(extent / prevExtent - 1) > 0.25;
      currentCamera = next.options.camera;
      if (cameraChanged || sizeChanged) {
        fit(currentCamera, cameraChanged);
      }
      applyPose();
      schedule();
    },
    pose(next: AircraftPose) {
      pose = next;
      applyPose();
      schedule();
    },
    destroy() {
      cancelAnimationFrame(pending);
      resize.disconnect();
      controls.dispose();
      disposeObjectTree(scene);
      env.dispose();
      key.shadow.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

/** Crisp 2D planform SVG fallback when WebGL is unavailable (e.g. jsdom/headless). */
function PlanformFallback({
  solution,
  comparison,
  options,
  cgX,
  alert,
}: {
  solution: VlmSolution;
  comparison: VlmSolution | null;
  options: LatticeDisplayOptions;
  cgX?: number | null;
  alert?: string | null;
}) {
  const { viewBox, panels, wakeLines, compPanels } = useMemo(() => {
    const allPts: AeroPoint[] = [];
    solution.panels.forEach((p) => allPts.push(...p.corners));
    if (options.showComparison && comparison) {
      comparison.panels.forEach((p) => allPts.push(...p.corners));
    }
    if (options.showWake) {
      solution.wakeLines.forEach((l) => allPts.push(...l.points));
    }
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    allPts.forEach(([x, y]) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    });
    if (!Number.isFinite(minX)) {
      minX = -1;
      maxX = 1;
      minY = -1;
      maxY = 1;
    }
    const padX = Math.max(0.15, (maxX - minX) * 0.14);
    const padY = Math.max(0.15, (maxY - minY) * 0.14);
    // In SVG planform: y (right) maps to horizontal X, x (aft) maps to vertical Y.
    return {
      viewBox: `${minY - padY} ${minX - padX} ${maxY - minY + 2 * padY} ${
        maxX - minX + 2 * padX
      }`,
      panels: solution.panels,
      wakeLines: options.showWake ? solution.wakeLines : [],
      compPanels: options.showComparison && comparison ? comparison.panels : [],
    };
  }, [comparison, options.showComparison, options.showWake, solution]);

  const strokeW = Math.max(0.004, solution.referenceSpanM * 0.003);

  const polyPoints = (panel: VlmPanelOutput) =>
    panel.corners.map(([x, y]) => `${y},${x}`).join(" ");

  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-studio-canvas p-4">
      <svg
        viewBox={viewBox}
        role="img"
        aria-label={`Vortex lattice planform showing ${solution.panels.length} aerodynamic panels`}
        className="h-full max-h-[380px] w-full"
      >
        {wakeLines.map((line) => (
          <polyline
            key={`w-${line.surfaceId}-${line.side}-${line.points[0]?.join(",") ?? ""}`}
            points={line.points.map(([x, y]) => `${y},${x}`).join(" ")}
            fill="none"
            stroke={line.isTipVortex ? "#2b5b84" : "#5a6068"}
            strokeOpacity={line.isTipVortex ? 0.75 : 0.35}
            strokeWidth={strokeW * (line.isTipVortex ? 1.5 : 0.9)}
          />
        ))}
        {panels.map((panel) => (
          <polygon
            key={panel.id}
            points={polyPoints(panel)}
            fill={rgbToHex(loadingColorRgb(panel.normalizedLoading))}
            stroke={options.showGrid ? "#14171a" : "none"}
            strokeOpacity={0.35}
            strokeWidth={strokeW}
          />
        ))}
        {options.showVortices
          ? panels.map((panel) => (
              <line
                key={`v-${panel.id}`}
                x1={panel.boundVortex[0][1]}
                y1={panel.boundVortex[0][0]}
                x2={panel.boundVortex[1][1]}
                y2={panel.boundVortex[1][0]}
                stroke="#14171a"
                strokeWidth={strokeW * 1.1}
              />
            ))
          : null}
        {compPanels.map((panel) => (
          <polygon
            key={`c-${panel.id}`}
            points={polyPoints(panel)}
            fill="none"
            stroke="#3f454b"
            strokeDasharray={`${strokeW * 4} ${strokeW * 3}`}
            strokeWidth={strokeW}
          />
        ))}
        <circle cx={0} cy={solution.neutralX} r={strokeW * 4} fill="#14171a" />
        {cgX !== undefined && cgX !== null && Number.isFinite(cgX) ? (
          <circle
            cx={0}
            cy={cgX}
            r={strokeW * 4}
            fill={alert ? "#e8452b" : "#2b5b84"}
          />
        ) : null}
      </svg>
      {alert ? (
        <p className="m-0 mt-1 text-copy font-semibold text-accent-dark">
          {alert}
        </p>
      ) : null}
      <p className="m-0 mt-1 text-small text-ink-muted">
        3D is not available in this browser.
      </p>
    </div>
  );
}

/** Interactive 3D Vortex-Lattice viewport with smooth loading colormap legend. */
export function VortexLatticeScene({
  solution,
  comparison = null,
  options,
  cgX,
  balance,
  shell,
  pose,
  heightClass = "h-[420px] lg:h-[480px]",
}: {
  solution: VlmSolution;
  comparison?: VlmSolution | null;
  options: LatticeDisplayOptions;
  cgX?: number | null;
  balance?: BalanceLimitMark | null;
  /** Faces of the aircraft, drawn plain in place of the lattice. */
  shell?: AeroPoint[][];
  pose?: AircraftPose;
  heightClass?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<ReturnType<typeof createVlmViewer> | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    if (!hostRef.current || !overlayRef.current) return;
    try {
      viewerRef.current = createVlmViewer(hostRef.current, overlayRef.current);
    } catch {
      queueMicrotask(() => setWebglFailed(true));
    }
    return () => {
      viewerRef.current?.destroy();
      viewerRef.current = null;
    };
  }, []);

  useEffect(() => {
    viewerRef.current?.update({
      solution,
      comparison,
      options,
      cgX,
      shell,
      balance,
    });
  }, [balance, cgX, comparison, options, shell, solution]);

  useEffect(() => {
    if (pose) viewerRef.current?.pose(pose);
  }, [pose]);

  const gradientCss = useMemo(() => {
    const stops = COLOR_STOPS.map(
      ([t, rgb]) => `${rgbToHex(rgb)} ${Math.round(t * 100)}%`
    ).join(", ");
    return `linear-gradient(90deg, ${stops})`;
  }, []);

  const midCl = (solution.minPanelCl + solution.maxPanelCl) / 2;

  return (
    <div
      className={`relative w-full overflow-hidden rounded-lg bg-studio-canvas ${heightClass}`}
      aria-label={
        shell ? "Aircraft in 3D" : "Interactive 3D vortex lattice viewport"
      }
    >
      {webglFailed ? (
        <PlanformFallback
          solution={solution}
          comparison={comparison}
          options={options}
          cgX={cgX}
          alert={balance?.alert}
        />
      ) : (
        <div ref={hostRef} className="relative h-full w-full">
          <canvas
            ref={overlayRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
        </div>
      )}

      {shell ? null : (
        <div
          aria-label="Panel lift coefficient scale"
          className="studio-panel pointer-events-auto absolute bottom-3 left-3 z-10 w-[216px] px-3 py-2.5"
        >
          <div className="mb-1.5 text-small font-medium text-ink">
            Lift coefficient
          </div>
          <div
            className="h-2.5 w-full rounded-sm"
            style={{ background: gradientCss }}
          />
          <div className="mt-1 flex justify-between text-small text-ink-muted">
            <span>{solution.minPanelCl.toFixed(2)}</span>
            <span>{midCl.toFixed(2)}</span>
            <span>{solution.maxPanelCl.toFixed(2)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
