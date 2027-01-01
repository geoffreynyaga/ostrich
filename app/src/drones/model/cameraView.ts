import { surfaceName } from "./designFields";
import { isInside } from "./enclosure";
import type { Part } from "./equipment";
import { plateFaces, studsOf } from "./landingGear";
import { partFaces, SMOOTH, type Face, type Point } from "./mesh";
import { discsOf } from "./propellerClearance";
import { isWing } from "./section";
import type { Finding, SpatialContext } from "./spatialContext";
import { isCamera, readCamera, type CameraView } from "./spatialFields";
import { MM_PER_M } from "./tube";

/** Rays across and along the image. Odd, so one runs down the middle. */
const RAYS = [17, 13] as const;
/** Spacing of the places a ray is tested for going back into the skin. */
const STEP_M = 0.004;
/** The lens touches its own skin by less than this. */
const CLEAR_M = 0.001;

type Ray = (at: number) => Point;

export interface ViewCheck {
  camera: Part;
  view: CameraView;
  /** Share of the view with nothing in the way, in percent. */
  clearPct: number;
  /** What is in the way, with the share each one covers in percent. */
  blockers: { id: string; name: string; pct: number }[];
  /** Window the view needs in the skin, as across and along in mm. */
  windowMm: [number, number] | null;
}

/** Distance along a ray to a box, or null when it misses. */
function meetsBox(lens: Point, way: Point, low: Point, high: Point) {
  let [near, far] = [0, Infinity];
  for (let i = 0; i < 3; i++) {
    if (way[i] === 0) {
      if (lens[i] <= low[i] || lens[i] >= high[i]) return null;
      continue;
    }
    const [a, b] = [low[i], high[i]].map((at) => (at - lens[i]) / way[i]);
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near < far ? near : null;
}

const minus = (a: Point, b: Point) => a.map((n, i) => n - b[i]) as Point;
const cross = (a: Point, b: Point): Point => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const times = (a: Point, b: Point) =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Whether a ray passes through a triangle. Möller and Trumbore, 1997. */
function meetsTriangle(lens: Point, way: Point, [a, b, c]: Face) {
  const [ab, ac] = [minus(b, a), minus(c, a)];
  const p = cross(way, ac);
  const det = times(ab, p);
  if (Math.abs(det) < 1e-12) return false;
  const from = minus(lens, a);
  const u = times(from, p) / det;
  if (u < 0 || u > 1) return false;
  const q = cross(from, ab);
  const v = times(way, q) / det;
  return v >= 0 && u + v <= 1 && times(ac, q) / det > CLEAR_M;
}

const meetsFaces = (lens: Point, way: Point, faces: Face[]) =>
  faces.some((face) =>
    face
      .slice(2)
      .some((_, i) => meetsTriangle(lens, way, [face[0], face[i + 1], face[i + 2]]))
  );

interface Obstacle {
  id: string;
  name: string;
  blocks: (lens: Point, way: Point) => boolean;
}

const boxed = (id: string, name: string, point: Point, sizeM: Point) => {
  const low = point.map((n, i) => n - sizeM[i] / 2) as Point;
  const high = point.map((n, i) => n + sizeM[i] / 2) as Point;
  return {
    id,
    name,
    blocks: (lens: Point, way: Point) =>
      meetsBox(lens, way, low, high) !== null,
  };
};

/** Each landing gear leg, rather than the box around the pair. */
function gearObstacles({ id, name, point, gear }: Part): Obstacle[] {
  if (!gear) return [];
  if (gear.plate) {
    const faces = plateFaces(gear).map((face) =>
      face.map((at) => at.map((n, i) => n + point[i]) as Point)
    );
    return [
      { id, name, blocks: (lens, way) => meetsFaces(lens, way, faces) },
    ];
  }
  return studsOf(gear).map(({ from, to, outerMm }) => {
    const wide = outerMm / MM_PER_M;
    const middle = from.map((n, i) => (n + to[i]) / 2 + point[i]) as Point;
    return boxed(id, name, middle, [wide, wide, Math.abs(to[2] - from[2])]);
  });
}

/** Everything but the skin around the camera that can stand in the view. */
function obstaclesOf(
  context: SpatialContext,
  camera: Part,
  skins: ReturnType<typeof partFaces>
): Obstacle[] {
  const { geometry, known, booms } = context;
  const names = new Map(
    geometry.surfaces.map((on) => [on.id, surfaceName(on)])
  );
  const tails = skins.filter(({ id }) => names.has(id) && !isWing({ id }));
  return [
    ...known
      .filter((part) => part !== camera && part.kind !== "gear")
      .flatMap((part): Obstacle[] => [
        boxed(
          part.id,
          part.name,
          part.point,
          part.sizeMm!.map((mm) => mm / MM_PER_M) as Point
        ),
        ...discsOf(part).map(
          ({ axis, level, centre, radius }): Obstacle => ({
            id: part.id,
            name: `the propeller of ${part.name}`,
            blocks: (lens, way) => {
              const t = (level - lens[axis]) / way[axis];
              if (!(t > 0) || !Number.isFinite(t)) return false;
              return (
                Math.hypot(
                  ...[0, 1, 2]
                    .filter((i) => i !== axis)
                    .map((i) => lens[i] + t * way[i] - centre[i])
                ) < radius
              );
            },
          })
        ),
      ]),
    ...known.filter(({ kind }) => kind === "gear").flatMap(gearObstacles),
    ...tails.map(({ id, faces }) => {
      const at = (axis: number, pick: "min" | "max") =>
        faces
          .flat()
          .reduce(
            (best, corner) => Math[pick](best, corner[axis]),
            pick === "min" ? Infinity : -Infinity
          );
      const [low, high] = (["min", "max"] as const).map(
        (pick) => [0, 1, 2].map((axis) => at(axis, pick)) as Point
      );
      return {
        id,
        name: `the ${names.get(id)}`,
        blocks: (lens: Point, way: Point) =>
          meetsBox(lens, way, low, high) !== null &&
          meetsFaces(lens, way, faces),
      };
    }),
    ...booms.map(({ from, to, outerMm }) => {
      const wide = outerMm / MM_PER_M;
      const middle = from.map((n, i) => (n + to[i]) / 2) as Point;
      return boxed("boom", "a boom", middle, [
        Math.abs(to[0] - from[0]),
        wide,
        Math.abs(to[2] - from[2]) + wide,
      ]);
    }),
  ];
}

/** Where a ray leaves the skin around the lens, and whether it goes back in. */
function throughSkin(
  { enclosures }: SpatialContext,
  ray: Ray,
  farM: number
): { exit: Point | null; blocked: boolean } {
  const inside = (at: number) => isInside(enclosures, ray(at));
  let within = inside(CLEAR_M);
  let exit: Point | null = null;
  for (let at = CLEAR_M + STEP_M; at <= farM; at += STEP_M) {
    const now = inside(at);
    if (now && !within) return { exit, blocked: true };
    if (!now && within) exit = ray(at);
    within = now;
  }
  return { exit, blocked: false };
}

/** What a camera sees past the aircraft, or null until its view is entered. */
export function checkView(context: SpatialContext): ViewCheck[] {
  const view = readCamera(context.draft);
  const cameras = context.known.filter(isCamera);
  if (!view || !cameras.length) return [];
  const { thickness } = context.geometry;
  if (!thickness) return [];
  const skins = partFaces(context.geometry, thickness, SMOOTH);

  return cameras.map((camera) => {
    const down = view.look === "down";
    const [length, , height] = camera.sizeMm!.map((mm) => mm / MM_PER_M);
    const [x, y, z] = camera.point;
    const lens: Point = down ? [x, y, z - height / 2] : [x - length / 2, y, z];
    // Each ray moves one metre this way for every metre of `at`.
    const axis = down ? 2 : 0;
    const end = skins
      .flatMap(({ faces }) => faces.flat())
      .reduce((least, corner) => Math.min(least, corner[axis]), lens[axis]);
    const farM = lens[axis] - end + 2 * STEP_M;
    const obstacles = obstaclesOf(context, camera, skins);
    const slope = (deg: number) => Math.tan((deg * Math.PI) / 360);
    const [wide, tall] = [slope(view.acrossDeg), slope(view.alongDeg)];
    const counts = new Map<string, { id: string; name: string; rays: number }>();
    const exits: Point[] = [];
    let clear = 0;
    const count = (id: string, name: string) => {
      const found = counts.get(name) ?? { id, name, rays: 0 };
      found.rays += 1;
      counts.set(name, found);
    };
    for (let i = 0; i < RAYS[0]; i++)
      for (let j = 0; j < RAYS[1]; j++) {
        const across = ((2 * i) / (RAYS[0] - 1) - 1) * wide;
        const along = ((2 * j) / (RAYS[1] - 1) - 1) * tall;
        const way: Point = down ? [along, across, -1] : [-1, across, along];
        const skin = throughSkin(
          context,
          (at) => lens.map((n, k) => n + at * way[k]) as Point,
          farM
        );
        if (skin.exit) exits.push(skin.exit);
        const hit = obstacles.find(({ blocks }) => blocks(lens, way));
        if (hit) count(hit.id, hit.name);
        else if (skin.blocked) count("airframe", "the wing or body");
        else clear += 1;
      }
    const rays = RAYS[0] * RAYS[1];
    const extent = (k: number) => {
      const places = exits.map((at) => at[k]);
      return (Math.max(...places) - Math.min(...places)) * MM_PER_M;
    };
    return {
      camera,
      view,
      clearPct: (100 * clear) / rays,
      blockers: [...counts.values()]
        .map(({ id, name, rays: hit }) => ({
          id,
          name,
          pct: (100 * hit) / rays,
        }))
        .sort((a, b) => b.pct - a.pct),
      windowMm: exits.length ? [extent(1), extent(down ? 0 : 2)] : null,
    };
  });
}

export const viewFindings = (checks: ViewCheck[]): Finding[] =>
  checks
    .filter(({ blockers }) => blockers.length)
    .map(({ camera, clearPct, blockers }) => ({
      rule: "view",
      severity: "problem",
      ids: [camera.id, ...blockers.map(({ id }) => id)],
      message: `${camera.name} does not have a clear view. In the way: ${blockers
        .map(({ name }) => name)
        .join(", ")}.`,
      measures: [
        {
          label: "Clear view",
          actual: clearPct,
          limit: 100,
          bound: "least",
          unit: "%",
        },
      ],
    }));
