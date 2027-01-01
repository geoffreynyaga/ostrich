import { combine } from "./solidOperations";
import { extrude, planes, roundedRectangle } from "./extrusion";
import { z } from "zod";
import type { Face, Point } from "./mesh";
import type { Draft } from "./study";

export const FEATURE_KEY = "cad.features.v1";
const expr = z.string().max(120);
const section = z.object({
  openBelow: z.boolean().optional(),
  x: expr,
  width: expr,
  height: expr,
  z: expr,
});
const primitive = z.object({
  id: z.string().uuid(),
  name: z.string().max(60),
  kind: z.enum(["box", "cylinder", "extrusion"]),
  suppressed: z.boolean().optional(),
  radius: expr.optional(),
  operation: z
    .object({
      mode: z.enum(["Cut", "Join", "Intersect"]),
      target: z.string().max(50),
      through: z.boolean(),
      columns: z.number().int().min(1).max(8),
      rows: z.number().int().min(1).max(8),
      pitchU: expr,
      pitchV: expr,
    })
    .optional(),
  sketch: z
    .object({
      tool: z.enum(["Rectangle", "Circle", "Polygon"]).optional(),
      plane: z.enum(["Top", "Side", "Front"]),
      points: z
        .array(
          z.tuple([
            z.number().finite().min(-100000).max(100000),
            z.number().finite().min(-100000).max(100000),
          ])
        )
        .min(3)
        .max(96),
    })
    .optional(),
  x: expr,
  y: expr,
  z: expr,
  length: expr,
  width: expr,
  height: expr,
});
const schema = z.object({
  sections: z.array(section).max(40),
  wall: expr,
  parts: z.array(primitive).max(100),
  parameters: z.record(z.string(), z.number().finite()),
});
export type Features = z.infer<typeof schema>;
export type Primitive = z.infer<typeof primitive>;
export const empty: Features = {
  sections: [],
  wall: "2",
  parts: [],
  parameters: {},
};
export function readFeatures(draft: Draft): Features {
  const raw = draft.choices[FEATURE_KEY];
  if (!raw) return empty;
  return schema.parse(JSON.parse(raw));
}

// Parse only arithmetic, without evaluating imported JavaScript.
export function dimension(
  source: string,
  vars: Record<string, number>
): number {
  const tokens = source.match(/[a-zA-Z_]\w*|(?:\d+\.?\d*|\.\d+)|\S/g) ?? [];
  let i = 0;
  function atom(): number {
    const t = tokens[i++];
    if (t === "-") return -atom();
    if (t === "(") {
      const n = sum();
      if (tokens[i++] !== ")") throw Error("Missing closing parenthesis");
      return n;
    }
    if (Object.hasOwn(vars, t)) return vars[t];
    if (!Number.isFinite(Number(t)))
      throw Error("Expected a number or known dimension");
    return Number(t);
  }
  function product() {
    let n = atom();
    while (tokens[i] === "*" || tokens[i] === "/")
      n = tokens[i++] === "*" ? n * atom() : n / atom();
    return n;
  }
  function sum() {
    let n = product();
    while (tokens[i] === "+" || tokens[i] === "-")
      n = tokens[i++] === "+" ? n + product() : n - product();
    return n;
  }
  const n = sum();
  if (i !== tokens.length || !Number.isFinite(n) || Math.abs(n) > 100000)
    throw Error("Invalid dimension");
  return n;
}

export interface FeatureBody {
  id: string;
  name: string;
  origin: Point; // translation in mm, no rotation
  faces: Face[]; // local mm
}

// Both rings run counterclockwise looking back towards the start.
function join(a: Face, b: Face): Face[] {
  return a.flatMap((p, i) => {
    const j = (i + 1) % a.length;
    return [
      [p, a[j], b[j]],
      [p, b[j], b[i]],
    ];
  });
}
export function solid(w: number, l: number, h: number, round: boolean): Face[] {
  const end = (z: number): Face =>
    round
      ? Array.from({ length: 48 }, (_, i) => {
          const angle = (i * Math.PI) / 24;
          return [(w * Math.cos(angle)) / 2, (w * Math.sin(angle)) / 2, z];
        })
      : [
          [-l / 2, -w / 2, z],
          [l / 2, -w / 2, z],
          [l / 2, w / 2, z],
          [-l / 2, w / 2, z],
        ];
  const a = end(-h / 2),
    b = end(h / 2);
  return [...join(a, b), a.reverse(), b];
}

export function featureAssembly(draft: Draft) {
  const bodies: FeatureBody[] = [];
  let model: Features;
  try {
    model = readFeatures(draft);
  } catch {
    return { bodies, error: "Invalid CAD feature data" };
  }
  const vars = {
    ...model.parameters,
    rootChord: 1000 * Number(draft.choices.rootChord),
  };
  const mm = (s: string) => dimension(s, vars);
  const size = (s: string) => {
    const n = mm(s);
    if (n < 0.01) throw Error("Dimensions must be at least 0.01 mm");
    return n;
  };
  let label = "Centre pod";
  try {
    if (model.sections.length && draft.choices.layout === "flying-wing") {
      const wall = size(model.wall);
      let last = -Infinity;
      const rings = model.sections.map((s, i) => {
        label = "Section " + (i + 1);
        const x = mm(s.x),
          z = mm(s.z),
          w = size(s.width) / 2,
          h = size(s.height) / 2;
        if (x - last < 0.01 || Math.min(w, h) <= wall + 1)
          throw Error("Increase X in order and allow room for the wall");
        last = x;
        const ring = (d: number): Face => {
          const y = w - d,
            r = h - d,
            c = Math.min(8, y / 3, r / 3);
          return [
            [x, y - c, z - r],
            [x, y, z - r + c],
            [x, y, z + r - c],
            [x, y - c, z + r],
            [x, -y + c, z + r],
            [x, -y, z + r - c],
            [x, -y, z - r + c],
            [x, -y + c, z - r],
          ];
        };
        return { outer: ring(0), inner: ring(wall) };
      });
      if (rings.length < 2) throw Error("At least two sections required");
      const first = rings[0],
        end = rings[rings.length - 1];
      const faces = [
        ...join(first.inner, first.outer),
        ...join(end.outer, end.inner),
      ];
      // The final edge of each ring spans the belly. Close the cut
      // through the wall, omitting shared edges of consecutive openings.
      const open = (i: number) =>
        i > 0 && i < rings.length - 2 && model.sections[i].openBelow;
      rings.slice(1).forEach((r, i) => {
        const a = rings[i];
        const outside = join(a.outer, r.outer),
          inside = join(r.inner, a.inner);
        if (open(i)) {
          outside.splice(-2);
          inside.splice(-2);
          const rim = join(
            [a.outer[7], a.outer[0], r.outer[0], r.outer[7]],
            [a.inner[7], a.inner[0], r.inner[0], r.inner[7]]
          );
          if (!open(i - 1)) faces.push(...rim.slice(0, 2));
          if (!open(i + 1)) faces.push(...rim.slice(4, 6));
          faces.push(...rim.slice(2, 4), ...rim.slice(6));
        }
        faces.push(...outside, ...inside);
      });
      bodies.push({
        id: "cad.pod",
        name: "Centre pod",
        origin: [0, 0, 0],
        faces,
      });
    }
    const ids = new Set<string>();
    for (const p of model.parts) {
      label = p.name || p.kind;
      const id = "cad." + p.id;
      if (ids.has(id)) throw Error("Duplicate part ID");
      ids.add(id);
      if (p.suppressed) continue;
      if (p.kind === "extrusion" && !p.sketch) throw Error("Missing profile");
      const op = p.operation;
      const target = op ? bodies.find((b) => b.id === op.target) : undefined;
      if (op && !target) throw Error("Select an earlier solid as the target.");
      const origin: Point = [mm(p.x), mm(p.y), mm(p.z)];
      const dims: Point = [
        p.kind === "cylinder" ? size(p.width) : size(p.length),
        size(p.width),
        size(p.height),
      ];
      const plane = p.sketch?.plane ?? "Top";
      const [u, v, n] = planes[plane];
      if (target && op?.through && op.mode === "Cut") {
        let min = Infinity,
          max = -Infinity;
        for (const face of target.faces)
          for (const point of face) {
            min = Math.min(min, point[n]);
            max = Math.max(max, point[n]);
          }
        origin[n] = target.origin[n] + (min + max) / 2;
        dims[n] = max - min + 2;
      }
      const radius = p.radius ? mm(p.radius) : 0;
      const profile = radius
        ? roundedRectangle(dims[u], dims[v], radius)
        : p.sketch?.points;
      const body: FeatureBody = {
        id,
        name: label,
        origin,
        faces: profile
          ? extrude(profile, plane, dims)
          : solid(dims[1], dims[0], dims[2], p.kind === "cylinder"),
      };
      if (op && target) {
        const copies: Point[] = [];
        for (let i = 0; i < op.columns; i++)
          for (let j = 0; j < op.rows; j++) {
            const offset: Point = [0, 0, 0];
            offset[u] = i ? i * size(op.pitchU) : 0;
            offset[v] = j ? j * size(op.pitchV) : 0;
            copies.push(offset);
          }
        target.faces = combine(target, body, op.mode, copies);
      } else bodies.push(body);
    }
    return { bodies, error: null };
  } catch (e) {
    return { bodies, error: label + " — " + (e as Error).message };
  }
}

export function worldFaces(part: FeatureBody): Face[] {
  return part.faces.map((face) =>
    face.map((p) => p.map((v, i) => (v + part.origin[i]) / 1000) as Point)
  );
}

export function fitParameters(
  camera: Point,
  battery: Point,
  cameraSize: Point,
  batterySize: Point
) {
  const [cx, cy, cz] = camera,
    [bx, by, bz] = battery;
  const [cl, cw, ch] = cameraSize,
    [bl, bw, bh] = batterySize;
  return { cx, cy, cz, bx, by, bz, cl, cw, ch, bl, bw, bh };
}

export function podSections({
  cx,
  cy,
  cz,
  bx,
  by,
  bz,
  cl,
  cw,
  ch,
  bl,
  bw,
  bh,
}: Record<string, number>) {
  const start = Math.floor(Math.min(cx - cl / 2, bx - bl / 2) - 12);
  const end = Math.ceil(Math.max(cx + cl / 2, bx + bl / 2) + 12);
  const bottom = Math.floor(Math.min(cz - ch / 2, bz - bh / 2 - 3) - 10);
  const top = Math.ceil(Math.max(cz + ch / 2, bz + bh / 2) + 10);
  const width = Math.ceil(
    Math.max(2 * Math.abs(cy) + cw, 2 * Math.abs(by) + bw + 10) + 24
  );
  const row = (x: number, w: number, h: number, z: number) => ({
    x: String(x),
    width: String(w),
    height: String(h),
    z: String(z),
  });
  const middle = (bottom + top) / 2;
  return [
    row(start - 120, 24, 32, 0),
    row(start - 70, width * 0.7, (top - bottom) * 0.75, middle),
    { ...row(start, width, top - bottom, middle), openBelow: true },
    row(end, width, top - bottom, middle),
    row(end + 160, 32, 40, 0),
  ];
}

export function primitivePart(kind: "box" | "cylinder" | "tray"): Primitive {
  const base = {
    id: crypto.randomUUID(),
    x: "rootChord/2",
    y: "0",
    z: "0",
    length: "50",
    width: "20",
    height: "4",
  };
  if (kind === "tray")
    return {
      ...base,
      kind: "box",
      name: "Battery tray",
      x: "bx",
      y: "by",
      z: "bz-bh/2-1.5",
      length: "bl+10",
      width: "bw+10",
      height: "3",
    };
  return { ...base, kind, name: kind === "box" ? "Box" : "Cylinder" };
}

// Both dimensions in the sketch plane describe the same circle diameter.
export function changePart(
  p: Primitive,
  key: string,
  value: string
): Primitive {
  const next = { ...p, [key]: value };
  if (p.sketch?.tool === "Circle") {
    const [u, v] = planes[p.sketch.plane];
    const keys = ["length", "width", "height"] as const;
    if (key === keys[u] || key === keys[v])
      next[keys[u]] = next[keys[v]] = value;
  }
  return next;
}
