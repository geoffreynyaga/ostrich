import { planes } from "../model/extrusion";
import { useRef, useState, type PointerEvent } from "react";
import {
  changePart,
  dimension,
  featureAssembly,
  FEATURE_KEY,
  readFeatures,
  solid,
  type Features,
  type Primitive,
} from "../model/features";
import type { Point } from "../model/mesh";
import { writeChoices } from "../model/fields";
import { useStudy } from "../state/StudyProvider";
import { ViewChoice } from "./ViewBar";

type Key = "x" | "y" | "z" | "height" | "width" | "length";
type Mode = "3D" | "Side" | "Top" | "Front";
type Drag = { move: (dx: number, dy: number) => void; next?: Features };
const blue = "#1265c4";
const orange = "#b45309";
const round = (n: number) => Math.round(n * 10) / 10;

// Keep the original constraint when moving a formula-driven face.
function offset(source: string, from: number, to: number) {
  if (Number.isFinite(Number(source))) return String(round(to));
  const delta = round(to - from);
  return delta === 0
    ? source
    : "(" + source + ")" + (delta > 0 ? "+" : "") + delta;
}

export function PodSketch({
  selected,
  select,
  begin,
}: {
  begin: (part?: Primitive, hole?: boolean) => void;
  selected: string;
  select: (id: string) => void;
}) {
  const { study, starts, update } = useStudy();
  const [mode, setMode] = useState<Mode>("3D");
  const [[yaw, pitch], orbit] = useState([0.52, 0.38]);
  const [preview, setPreview] = useState<Features>();
  const [zoom, setZoom] = useState(1);
  const [show, setShow] = useState(true);
  const drag = useRef<Drag | null>(null);
  const frameRef = useRef<{ scale: number; x: number; y: number } | null>(null);
  const model = preview ?? readFeatures(study.draft);
  const draft = (m: Features) =>
    writeChoices(starts.preview, { [FEATURE_KEY]: JSON.stringify(m) });
  const assembly = featureAssembly(draft(model));
  if (assembly.error)
    return (
      <p role="alert">
        {assembly.error}. Correct the dimension in Custom parts.
      </p>
    );
  const vars = {
    ...model.parameters,
    rootChord: Number(starts.preview.choices.rootChord) * 1000,
  };
  const mm = (s: string) => dimension(s, vars);
  const rows = model.sections.map((s) => ({
    x: mm(s.x),
    z: mm(s.z),
    width: mm(s.width),
    height: mm(s.height),
  }));
  const index = Math.min(Number(selected) || 0, rows.length - 1);
  const part =
    model.parts.find((p) => p.id === selected && !p.suppressed) ??
    (rows.length ? undefined : model.parts.find((p) => !p.suppressed));
  const row = rows[index];
  const centre: Point = part
    ? [mm(part.x), mm(part.y), mm(part.z)]
    : [row.x, 0, row.z];
  const w = part ? mm(part.width) : row.width,
    h = part ? mm(part.height) : row.height;
  const l = part ? (part.kind === "cylinder" ? w : mm(part.length)) : 0;
  const angle = mode === "Front" ? Math.PI / 2 : mode === "3D" ? yaw : 0;
  const elevation = mode === "Top" ? Math.PI / 2 : mode === "3D" ? pitch : 0;
  const c = Math.cos(angle),
    s = Math.sin(angle),
    a = Math.cos(elevation),
    b = Math.sin(elevation);
  const project = ([x, y, z]: Point): Point => [
    x * c + y * s,
    (-x * s + y * c) * b - z * a,
    (-x * s + y * c) * a + z * b,
  ];
  const faces = assembly.bodies.flatMap((body) =>
    body.faces.map((face) => ({
      id: body.id,
      points: face.map((p) =>
        project(p.map((v, i) => v + body.origin[i]) as Point)
      ),
    }))
  );
  const extents = faces.flatMap((f) => f.points);
  const span = (axis: number) => {
    return extents.reduce(
      ([lo, hi], p) => [Math.min(lo, p[axis]), Math.max(hi, p[axis])],
      [Infinity, -Infinity]
    );
  };
  const [left, right] = span(0),
    [top, bottom] = span(1);
  const natural = {
    scale:
      zoom *
      Math.min(
        680 / Math.max(1, right - left),
        390 / Math.max(1, bottom - top)
      ),
    x: (left + right) / 2,
    y: (top + bottom) / 2,
  };
  const frame = frameRef.current ?? natural;
  const screen = ([x, y]: Point) => [
    400 + (x - frame.x) * frame.scale,
    260 + (y - frame.y) * frame.scale,
  ];
  const point = (p: Point) => screen(project(p));
  const line = (ps: Point[]) => ps.map((p) => screen(p).join(",")).join(" ");
  const start = (e: PointerEvent<SVGElement>, move: Drag["move"]) => {
    e.stopPropagation();
    const svg = e.currentTarget.ownerSVGElement!;
    frameRef.current = frame;
    svg.setPointerCapture(e.pointerId);
    const factor = 1 / (svg.getScreenCTM()?.a || 1);
    const x = e.clientX,
      y = e.clientY;
    drag.current = { move: (u, v) => move((u - x) * factor, (v - y) * factor) };
  };
  const handles = (["x", "y", "z", "height", "width", "length"] as Key[]).map(
    (key) => {
      if (part?.suppressed) return null;
      const axis =
        key === "x" || key === "length"
          ? 0
          : key === "y" || key === "width"
            ? 1
            : 2;
      if (
        part?.operation?.through &&
        part.sketch &&
        planes[part.sketch.plane][2] === axis
      )
        return null;
      const resize = ["height", "width", "length"].includes(key);
      if (!part && (key === "y" || key === "length")) return null;
      if (part?.kind === "cylinder" && key === "length") return null;
      const dir: Point = [0, 0, 0];
      dir[axis] = 1;
      const [u, v] = project(dir),
        norm = Math.hypot(u, v);
      if (norm < 0.19) return null;
      const sign = resize ? 1 : -1;
      const base = resize ? [l, w, h][axis] : centre[axis];
      const [cx, cy] = point(centre);
      const distance = resize ? (base * frame.scale * norm) / 2 : 42;
      const x = cx + (sign * u * distance) / norm,
        y = cy + (sign * v * distance) / norm;
      const color = resize ? blue : orange;
      const label =
        key === "width" && part?.kind === "cylinder"
          ? "Ø"
          : key[0].toUpperCase();
      return (
        <g
          key={key}
          style={{ cursor: "grab" }}
          onPointerDown={(e) =>
            start(e, (dx, dy) => {
              const delta =
                ((dx * u + dy * v) / (norm * norm * frame.scale)) *
                (resize ? 2 : 1);
              let value = Math.round(base + delta);
              if (resize)
                value = Math.max(
                  part ? 1 : Math.ceil(2 * mm(model.wall) + 3),
                  value
                );
              if (!part && key === "x")
                value = Math.max(
                  (rows[index - 1]?.x ?? -Infinity) + 1,
                  Math.min((rows[index + 1]?.x ?? Infinity) - 1, value)
                );
              const source = part ?? model.sections[index];
              const field = source[key as keyof typeof source] as string;
              const nextValue = offset(field, base, value);
              const next = part
                ? {
                    ...model,
                    parts: model.parts.map((p) =>
                      p === part ? changePart(p, key, nextValue) : p
                    ),
                  }
                : {
                    ...model,
                    sections: model.sections.map((r, i) =>
                      i === index ? { ...r, [key]: nextValue } : r
                    ),
                  };
              if (!featureAssembly(draft(next)).error && drag.current) {
                drag.current.next = next;
                setPreview(next);
              }
            })
          }
        >
          <title>Drag to change {key}</title>
          <line
            x1={cx}
            y1={cy}
            x2={x}
            y2={y}
            stroke={color}
            strokeWidth="2"
            strokeDasharray={resize ? "4 3" : undefined}
          />
          <circle
            cx={x}
            cy={y}
            r="13"
            fill={color}
            stroke="white"
            strokeWidth="2"
          />
          <text
            x={x}
            y={y + 4}
            textAnchor="middle"
            fill="white"
            fontSize="12"
            fontWeight="bold"
          >
            {label}
          </text>
          <text
            x={x + (sign * u * 29) / norm}
            y={y + (sign * v * 26) / norm + 5}
            textAnchor="middle"
            fontWeight="600"
            fill={color}
            stroke="white"
            strokeWidth="4"
            paintOrder="stroke"
          >
            {round(base)}
          </text>
        </g>
      );
    }
  );
  const finish = (commit: boolean) => {
    const next = drag.current?.next;
    frameRef.current = null;
    drag.current = null;
    setPreview(undefined);
    if (commit && next)
      update((current) => ({
        ...current,
        draft: writeChoices(current.draft, {
          [FEATURE_KEY]: JSON.stringify(next),
        }),
      }));
  };
  const depth = (f: (typeof faces)[number]) =>
    f.points.reduce((n, p) => n + p[2], 0) / f.points.length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            className="flex items-center gap-2 rounded-md bg-blue-700 px-3 py-2 text-small font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            disabled={model.parts.length >= 100}
            onClick={() => begin()}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 20 20"
              stroke="currentColor"
              strokeWidth="1.6"
              fill="none"
            >
              <path d="M3 13 14 2l4 4L7 17l-5 1zM11 5l4 4M11 18h7" />
            </svg>
            New sketch
          </button>
          <button
            className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-small font-medium hover:bg-slate-50"
            disabled={model.parts.length >= 100}
            onClick={() => begin(undefined, true)}
          >
            <svg
              viewBox="0 0 20 20"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="10" cy="10" r="6" />
              <path d="M10 0v6m0 8v6M0 10h6m8 0h6" />
            </svg>
            Hole
          </button>
          {part?.sketch && (
            <button
              className="text-small font-semibold text-blue-700"
              onClick={() => begin(part)}
            >
              Edit sketch
            </button>
          )}
        </div>
        <ViewChoice
          compact
          label="Sketch orientation"
          options={(["3D", "Side", "Top", "Front"] as const).map((id) => ({
            id,
            label: id,
          }))}
          value={mode}
          onChange={setMode}
        />
        <label className="text-small">
          <input
            type="checkbox"
            checked={show}
            onChange={(e) => setShow(e.target.checked)}
          />{" "}
          Equipment
        </label>
      </div>
      <svg
        className="block max-h-[58dvh] w-full select-none rounded-lg border border-slate-200"
        style={{ touchAction: "none", background: "#f7fafc" }}
        viewBox="0 0 800 520"
        fontSize="15"
        aria-label="Editable pod geometry"
        onPointerMove={(e) => drag.current?.move(e.clientX, e.clientY)}
        onPointerUp={() => finish(true)}
        onPointerCancel={() => finish(false)}
      >
        <defs>
          <pattern
            id="pod-grid"
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="1" cy="1" r="1" fill="#cfdae4" />
          </pattern>
        </defs>
        <rect
          width="800"
          height="520"
          fill="url(#pod-grid)"
          style={{ cursor: mode === "3D" ? "grab" : "default" }}
          onPointerDown={(e) => {
            if (mode === "3D")
              start(e, (dx, dy) =>
                orbit([
                  yaw + dx / 160,
                  Math.max(-1.5, Math.min(1.5, pitch - dy / 160)),
                ])
              );
          }}
        />
        <text x="20" y="29" fill="#334155" fontWeight="600">
          {part?.name ?? "Section " + (index + 1)} · {round(w)} × {round(h)} mm
        </text>
        <g pointerEvents="none">
          {faces
            .filter((f) => f.id === "cad.pod")
            .sort((a, b) => depth(a) - depth(b))
            .map((f, i) => (
              <polygon
                key={i}
                points={line(f.points)}
                fill="#8daec6"
                fillOpacity=".16"
              />
            ))}
        </g>
        {show &&
          ["c", "b"].map((prefix, i) => {
            const p = model.parameters;
            const [x, y, z, l, w, h] = ["x", "y", "z", "l", "w", "h"].map(
              (k) => p[prefix + k]
            );
            if (![x, y, z, l, w, h].every(Number.isFinite)) return null;
            const [tx, ty] = point([x, y, z]);
            return (
              <g
                key={prefix}
                pointerEvents="none"
                fill={i ? "#4761a6" : "#08796d"}
              >
                {solid(w, l, h, false).map((face, j) => (
                  <polygon
                    key={j}
                    points={line(
                      face.map(([u, v, t]) => project([x + u, y + v, z + t]))
                    )}
                    fillOpacity=".09"
                    stroke="currentColor"
                    strokeOpacity=".26"
                  />
                ))}
                <text x={tx} y={ty} textAnchor="middle" fontWeight="600">
                  {i ? "Battery" : "Camera"}
                </text>
              </g>
            );
          })}
        {faces
          .filter((f) => f.id !== "cad.pod")
          .map((f, i) => (
            <polygon
              key={i}
              onPointerDown={() => select(f.id.slice(4))}
              points={line(f.points)}
              fill={
                f.id === (part?.operation?.target ?? "cad." + part?.id)
                  ? "#3289dc"
                  : "#e59c36"
              }
              fillOpacity=".52"
              stroke={
                f.points.length === 3
                  ? "none"
                  : f.id === "cad." + part?.id
                    ? "#1860a1"
                    : "#995509"
              }
              strokeWidth=".7"
              cursor="pointer"
            />
          ))}
        {rows.map((r, i) => {
          const corners = (q: typeof r) => {
            const { x, z } = q,
              y = q.width / 2,
              h = q.height / 2,
              d = Math.min(8, y / 3, h / 3);
            return [
              [x, y - d, z - h],
              [x, y, z - h + d],
              [x, y, z + h - d],
              [x, y - d, z + h],
              [x, -y + d, z + h],
              [x, -y, z + h - d],
              [x, -y, z - h + d],
              [x, -y + d, z - h],
            ] as Point[];
          };
          const ring = corners(r);
          const active = !part && i === index;
          const [x, y] = point([r.x, 0, r.z + r.height / 2]);
          return (
            <g key={i} cursor="pointer" onPointerDown={() => select(String(i))}>
              {i > 0 &&
                ring.map((p, k) => {
                  const [x, y] = point(p),
                    [u, v] = point(corners(rows[i - 1])[k]);
                  return (
                    <line
                      key={k}
                      x1={x}
                      y1={y}
                      x2={u}
                      y2={v}
                      stroke="#526d80"
                      strokeOpacity=".55"
                      pointerEvents="none"
                    />
                  );
                })}
              <polygon
                points={line(ring.map(project))}
                fill="none"
                stroke={active ? blue : "#41596b"}
                strokeWidth={active ? 3 : 1.5}
              />
              <polygon
                points={line(ring.map(project))}
                fill="none"
                stroke="transparent"
                strokeWidth="14"
              />
              {mode !== "Front" && (
                <>
                  <circle
                    cx={x - 39}
                    cy={y - 24}
                    r="12"
                    fill={active ? blue : "white"}
                    stroke="#53738c"
                  />
                  <text
                    x={x - 39}
                    y={y - 19}
                    textAnchor="middle"
                    fill={active ? "white" : "#334155"}
                  >
                    {i + 1}
                  </text>
                </>
              )}
            </g>
          );
        })}
        {handles}
      </svg>
      <div className="flex flex-wrap items-center gap-2 text-small">
        <button
          onClick={() => setZoom(Math.max(0.4, zoom / 1.2))}
          aria-label="Zoom out"
        >
          −
        </button>
        <button
          onClick={() => {
            setZoom(1);
            orbit([0.52, 0.38]);
          }}
        >
          Fit view
        </button>
        <button
          onClick={() => setZoom(Math.min(4, zoom * 1.2))}
          aria-label="Zoom in"
        >
          +
        </button>
        <select
          className="ml-auto max-w-full rounded-md border border-slate-300 bg-white px-3 py-1.5"
          aria-label="Edit feature"
          value={part?.id ?? String(index)}
          onChange={(e) => select(e.target.value)}
        >
          {rows.map((_, i) => (
            <option key={i} value={String(i)}>
              Section {i + 1}
            </option>
          ))}
          {model.parts.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <p className="text-small text-ink-muted">
        Drag <strong style={{ color: blue }}>blue handles</strong> to resize and{" "}
        <strong style={{ color: orange }}>amber handles</strong> to move in 1 mm
        steps. {mode === "3D" ? "Drag the background to rotate." : ""}
      </p>
    </div>
  );
}
