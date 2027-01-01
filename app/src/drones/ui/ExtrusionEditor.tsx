import { loadSolidKernel, kernelReady } from "../model/solidOperations";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  bounds,
  planes,
  roundedRectangle,
  type UV,
  type Plane,
} from "../model/extrusion";
import {
  featureAssembly,
  dimension,
  FEATURE_KEY,
  primitivePart,
  readFeatures,
  type Primitive,
} from "../model/features";
import { SolidPreview } from "./SolidPreview";
import type { Geometry } from "../model/designFields";
import { writeChoices } from "../model/fields";
import { useStudy } from "../state/StudyProvider";
import { Button } from "./controls";
import { PanelSection, StepFrame } from "./StepFrame";
import { ViewChoice } from "./ViewBar";

const axes = ["X", "Y", "Z"];
const sizes = ["length", "width", "height"] as const;
const positions = ["x", "y", "z"] as const;
const round = (n: number) => Math.round(n * 1000) / 1000;
const tools = ["Rectangle", "Circle", "Polygon"] as const;
type Tool = (typeof tools)[number];
function shape(tool: Tool, a: UV, b: UV): UV[] {
  if (tool === "Circle") {
    const r = Math.hypot(a[0] - b[0], a[1] - b[1]);
    return Array.from({ length: 48 }, (_, i) => [
      a[0] + r * Math.cos((i * Math.PI) / 24),
      a[1] + r * Math.sin((i * Math.PI) / 24),
    ]);
  }
  return [a, [b[0], a[1]], b, [a[0], b[1]]];
}
export function ExtrusionEditor({
  geometry,
  existing,
  hole,
  selected,
  close,
}: {
  geometry: Geometry;
  existing?: Primitive;
  hole?: boolean;
  selected: string;
  close: (id?: string) => void;
}) {
  const { study, starts, update } = useStudy();
  const model = readFeatures(study.draft);
  const vars = {
    ...model.parameters,
    rootChord: Number(starts.preview.choices.rootChord) * 1000,
  };
  const mm = (s: string) => dimension(s, vars);
  const [base] = useState(() => existing ?? primitivePart("box"));
  const [ready, setReady] = useState(kernelReady);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void loadSolidKernel().then(
      () => setReady(true),
      () => setFailed(true)
    );
  }, []);
  const previous = existing
    ? model.parts.slice(
        0,
        model.parts.findIndex((p) => p.id === existing.id)
      )
    : model.parts;
  const targets = [
    ...previous
      .filter((p) => !p.operation && !p.suppressed)
      .map((p) => ({ id: "cad." + p.id, name: p.name })),
    ...(model.sections.length && starts.preview.choices.layout === "flying-wing"
      ? [{ id: "cad.pod", name: "Centre pod" }]
      : []),
  ];
  const [mode, setMode] = useState<"New" | "Join" | "Cut" | "Intersect">(
    existing?.operation?.mode ?? (hole ? "Cut" : "New")
  );
  const [target, setTarget] = useState(
    existing?.operation?.target ??
      targets.find((t) => t.id === "cad." + selected)?.id ??
      targets[0]?.id ??
      ""
  );
  const [through, setThrough] = useState(existing?.operation?.through ?? true);
  const [radius, setRadius] = useState(existing?.radius ?? "0");
  const [columns, setColumns] = useState(existing?.operation?.columns ?? 1);
  const [rows, setRows] = useState(existing?.operation?.rows ?? 1);
  const [pitchU, setPitchU] = useState(existing?.operation?.pitchU ?? "20");
  const [pitchV, setPitchV] = useState(existing?.operation?.pitchV ?? "20");
  const [diameter, setDiameter] = useState(
    hole
      ? "5"
      : existing?.sketch?.tool === "Circle"
        ? existing[sizes[planes[existing.sketch.plane][0]]]
        : ""
  );
  const [plane, setPlane] = useState<Plane>(existing?.sketch?.plane ?? "Top");
  const [u, v, n] = planes[plane];
  const [name, setName] = useState(
    existing?.name ?? (hole ? "Hole " : "Extrusion ") + (model.parts.length + 1)
  );
  const [depth, setDepth] = useState(existing?.[sizes[n]] ?? "8");
  const [centre, setCentre] = useState(existing?.[positions[n]] ?? "0");
  const [tool, setTool] = useState<Tool>(
    existing?.sketch?.tool ??
      (existing ? "Polygon" : hole ? "Circle" : "Rectangle")
  );
  const [snap, setSnap] = useState(5);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<UV>([0, 0]);
  const panning = useRef<UV | null>(null);
  const [dragView, setDragView] = useState(false);
  const [straight, setStraight] = useState(false);
  const [points, setPoints] = useState<UV[]>(() => {
    if (!existing?.sketch) return [];
    const { x, y, w, h } = bounds(existing.sketch.points);
    return existing.sketch.points.map(([a, b]) => [
      mm(existing[positions[u]]) + ((a - x) / w - 0.5) * mm(existing[sizes[u]]),
      mm(existing[positions[v]]) + ((b - y) / h - 0.5) * mm(existing[sizes[v]]),
    ]);
  });
  const [closed, setClosed] = useState(!!existing);
  const [cursor, setCursor] = useState<UV>();
  const [anchor, setAnchor] = useState<UV>();
  const held = useRef<{ index: number; original: UV[] } | undefined>(undefined);
  const [context, setContext] = useState(true);
  const before = useMemo(
    () =>
      existing
        ? featureAssembly(
            writeChoices(starts.preview, {
              [FEATURE_KEY]: JSON.stringify({ ...model, parts: previous }),
            })
          )
        : geometry.features,
    [existing, geometry, starts.preview]
  );
  const targetBody = before?.bodies.find((b) => b.id === target);
  const targetBox = bounds(
    targetBody?.faces.flatMap((face) =>
      face.map(
        (p) => [p[u] + targetBody.origin[u], p[v] + targetBody.origin[v]] as UV
      )
    ) ?? []
  );
  const placeHoles = (corners: boolean) => {
    const { x, y, w, h } = targetBox;
    const inset = Math.min(10, w / 4, h / 4);
    const at: UV = corners ? [x + inset, y + inset] : [x + w / 2, y + h / 2];
    setPoints(shape("Circle", at, [at[0] + 2.5, at[1]]));
    setClosed(true);
    setDiameter(diameter || "5");
    setColumns(corners ? 2 : 1);
    setRows(corners ? 2 : 1);
    setPitchU(String(round(w - 2 * inset)));
    setPitchV(String(round(h - 2 * inset)));
    setName(corners ? "Mounting holes" : "Centre hole");
  };
  const reference =
    before?.bodies
      .filter((b) => b.id !== "cad." + existing?.id)
      .flatMap((body) =>
        body.faces.map((face) =>
          face.map((p) => [p[u] + body.origin[u], p[v] + body.origin[v]] as UV)
        )
      ) ?? [];
  const [initial] = useState(points);
  const area = bounds([
    ...reference.flat(),
    ...initial,
    [0, 0],
    [u === 0 ? 250 : 100, 100],
    [u === 0 ? -50 : -100, -100],
  ]);
  const scale = zoom * Math.min(690 / area.w, 390 / area.h);
  const ox = 400 + pan[0] - (area.x + area.w / 2) * scale,
    oy = 245 + pan[1] + (area.y + area.h / 2) * scale;
  const screen = ([x, y]: UV) => [ox + x * scale, oy - y * scale];
  const path = (ps: UV[]) => ps.map((p) => screen(p).join(",")).join(" ");
  const coord = (e: PointerEvent<SVGSVGElement>): UV => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      e.currentTarget.getScreenCTM()!.inverse()
    );
    const next: UV = [
      Math.round((p.x - ox) / scale / snap) * snap,
      Math.round((oy - p.y) / scale / snap) * snap,
    ];
    if (
      !closed &&
      tool === "Polygon" &&
      points.length &&
      (straight || e.shiftKey)
    ) {
      const last = points[points.length - 1];
      const axis =
        Math.abs(last[0] - next[0]) > Math.abs(last[1] - next[1]) ? 1 : 0;
      next[axis] = last[axis];
    }
    return next;
  };
  const clear = () => {
    setPoints([]);
    setClosed(false);
    setAnchor(undefined);
    setCursor(undefined);
  };
  let drawing = anchor && cursor ? shape(tool, anchor, cursor) : points;
  if (tool === "Circle" && closed && diameter) {
    const box = bounds(points),
      origin: UV = [box.x + box.w / 2, box.y + box.h / 2];
    try {
      const r = mm(diameter) / 2;
      if (r > 0) drawing = shape("Circle", origin, [origin[0] + r, origin[1]]);
    } catch {
      /* Show errors on the preview. */
    }
  }
  const { x, y, w, h } = bounds(drawing);
  const middle: UV = [x + w / 2, y + h / 2];
  const grips: UV[] =
    tool === "Circle" && drawing.length
      ? [middle, [x + w, y + h / 2]]
      : drawing;
  let outline = drawing;
  if (tool === "Rectangle" && drawing.length && radius) {
    try {
      const r = mm(radius);
      if (r > 0)
        outline = roundedRectangle(w, h, r).map(([a, b]) => [x + a, y + b]);
    } catch {
      /* Preview reports invalid radii. */
    }
  }
  const repeats: UV[] = [];
  if (mode !== "New" && closed) {
    try {
      for (let i = 0; i < columns; i++)
        for (let j = 0; j < rows; j++)
          if (i || j) repeats.push([i * mm(pitchU), j * mm(pitchV)]);
    } catch {
      /* Preview reports invalid pitch. */
    }
  }
  const throughCut = mode === "Cut" && through;
  const makePart = () => {
    const part: Primitive = {
      ...base,
      kind: "extrusion",
      name: name.trim(),
      sketch: { points: drawing, plane, tool },
      suppressed: false,
      radius: tool === "Rectangle" ? radius : undefined,
      operation:
        mode === "New"
          ? undefined
          : {
              mode,
              target,
              through: throughCut,
              columns,
              rows,
              pitchU,
              pitchV,
            },
    };
    const assign = (
      key: (typeof sizes)[number] | (typeof positions)[number],
      value: number
    ) => {
      part[key] =
        existing && Math.abs(mm(existing[key]) - value) < 1e-7
          ? existing[key]
          : String(round(value));
    };
    assign(sizes[u], w);
    assign(sizes[v], h);
    assign(positions[u], x + w / 2);
    assign(positions[v], y + h / 2);
    part[sizes[n]] = throughCut ? "1" : depth;
    part[positions[n]] = throughCut ? "0" : centre;
    if (tool === "Circle" && diameter)
      part[sizes[u]] = part[sizes[v]] = diameter;
    return part;
  };
  const preview = useMemo(() => {
    if (!closed && !anchor) {
      if (tool === "Circle" && diameter) {
        try {
          if (mm(diameter) <= 0) throw Error();
        } catch {
          return { error: "Enter a positive diameter." };
        }
      }
      return {};
    }
    if (mode !== "New" && !ready)
      return {
        error: failed
          ? "Cannot load solid modelling. Reload to retry."
          : "Loading solid modelling…",
      };
    try {
      if (drawing.some((p) => p.some((c) => Math.abs(c) > 100000)))
        return { error: "Keep coordinates within 100,000 mm." };
      const part = makePart();
      const result = featureAssembly(
        writeChoices(starts.preview, {
          [FEATURE_KEY]: JSON.stringify({
            ...model,
            parts: [...previous, part],
          }),
        })
      );
      if (result.error) return { error: result.error };
      if (existing && previous.length + 1 < model.parts.length) {
        const rebuilt = featureAssembly(
          writeChoices(starts.preview, {
            [FEATURE_KEY]: JSON.stringify({
              ...model,
              parts: model.parts.map((p) => (p.id === part.id ? part : p)),
            }),
          })
        );
        if (rebuilt.error)
          return { error: "A later feature needs attention. " + rebuilt.error };
      }
      const body = result.bodies.find(
        (b) => b.id === (part.operation?.target ?? "cad." + part.id)
      );
      return { faces: body?.faces, part };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [
    drawing,
    closed,
    anchor,
    mode,
    ready,
    failed,
    plane,
    name,
    tool,
    radius,
    target,
    throughCut,
    columns,
    rows,
    pitchU,
    pitchV,
    depth,
    centre,
    diameter,
    starts.preview,
  ]);
  const { faces = [], error } = preview;
  const commit = () => {
    const part = preview.part;
    if (!part || !closed || !faces.length || !name.trim()) return;
    const parts = existing
      ? model.parts.map((p) => (p.id === part.id ? part : p))
      : [...model.parts, part];
    update((current) => ({
      ...current,
      draft: writeChoices(current.draft, {
        [FEATURE_KEY]: JSON.stringify({ ...model, parts }),
      }),
    }));
    close(part.id);
  };
  const field = (label: string, value: string, set: (s: string) => void) => (
    <label className="block text-small text-ink-body">
      {label}
      <input
        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-ink focus:border-blue-600"
        value={value}
        maxLength={label === "Feature name" ? 60 : 120}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
  const grid = scale * 10;
  const hint = closed
    ? tool === "Circle"
      ? "Drag the centre to move or the rim to resize."
      : "Drag a corner to refine the outline."
    : tool === "Polygon"
      ? "Click each corner, then click the first point to close."
      : tool === "Circle"
        ? diameter
          ? "Click the grid to place the centre or choose a preset."
          : "Drag from the centre to set the radius."
        : "Drag between opposite corners.";
  return (
    <StepFrame
      step="fuselage"
      title={existing ? "Edit sketch" : "New sketch"}
      rail={
        <PanelSection title="Extrude">
          <div className="flex flex-col gap-3 text-small">
            <ViewChoice
              compact
              label="Operation"
              options={(["New", "Join", "Cut", "Intersect"] as const).map(
                (id) => ({
                  id,
                  label: id,
                  disabled:
                    id !== "New" &&
                    (!targets.length ||
                      model.parts.some(
                        (p) => p.operation?.target === "cad." + base.id
                      )),
                })
              )}
              value={mode}
              onChange={setMode}
            />
            {mode !== "New" && (
              <label>
                Target solid
                <select
                  className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {field("Feature name", name, setName)}
            <div>
              <p className="mb-1">Sketch plane</p>
              <ViewChoice
                compact
                label="Sketch plane"
                options={Object.keys(planes).map((p) => ({
                  id: p as Plane,
                  label: p,
                  disabled: !!points.length || !!anchor,
                }))}
                value={plane}
                onChange={setPlane}
              />
            </div>
            {faces.length ? (
              <SolidPreview faces={faces} />
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-ink-muted">
                Draw a closed profile to preview the solid.
              </div>
            )}
            {mode === "Cut" && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={through}
                  onChange={(e) => setThrough(e.target.checked)}
                />
                Through all
              </label>
            )}
            {!throughCut && (
              <div className="grid grid-cols-2 gap-3">
                {field("Depth (mm)", depth, setDepth)}
                {field(axes[n] + " centre (mm)", centre, setCentre)}
              </div>
            )}
            {tool === "Rectangle" &&
              field("Corner radius (mm)", radius, setRadius)}
            {tool === "Circle" &&
              field(
                "Diameter (mm)",
                diameter || String(round(w) || ""),
                setDiameter
              )}
            {mode !== "New" && (
              <details>
                <summary className="cursor-pointer font-medium">
                  Rectangular pattern · {columns} × {rows}
                </summary>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  {[columns, rows].map((count, i) => (
                    <label key={i}>
                      {axes[i ? v : u]} count
                      <select
                        className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2"
                        value={count}
                        onChange={(e) =>
                          (i ? setRows : setColumns)(Number(e.target.value))
                        }
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                  {columns > 1 &&
                    field(axes[u] + " spacing", pitchU, setPitchU)}
                  {rows > 1 && field(axes[v] + " spacing", pitchV, setPitchV)}
                </div>
              </details>
            )}
            {error && !anchor && (
              <p role="alert" className="text-red-700">
                {error}
              </p>
            )}
            {points.length > 0 && (
              <p className="tabular-nums">
                {tool === "Circle"
                  ? "Ø " + round(w)
                  : round(w) + " × " + round(h)}{" "}
                mm · {axes[u]} {round(middle[0])} · {axes[v]} {round(middle[1])}
              </p>
            )}
            <Button
              primary
              disabled={!closed || !faces.length || !name.trim()}
              onClick={commit}
            >
              {existing
                ? "Apply changes"
                : mode === "New"
                  ? "Extrude"
                  : mode + " solid"}
            </Button>
            <Button onClick={() => close()}>Cancel</Button>
          </div>
        </PanelSection>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {tools.map((t, i) => (
            <button
              key={t}
              disabled={!!points.length && tool !== t}
              aria-pressed={tool === t}
              onClick={() => {
                if (t !== tool) {
                  setTool(t);
                  setDiameter("");
                }
              }}
              className={`flex items-center gap-2 rounded-md border px-3 py-2 text-small disabled:opacity-50 ${tool === t ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 bg-white"}`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
              >
                {i === 0 ? (
                  <rect x="2" y="4" width="16" height="12" />
                ) : i === 1 ? (
                  <circle cx="10" cy="10" r="8" />
                ) : (
                  <path d="M2 8 10 2 18 8 15 17 5 17Z" />
                )}
              </svg>
              {t}
            </button>
          ))}
          {mode === "Cut" && tool === "Circle" && targetBody && (
            <div className="flex items-center gap-1 border-l border-slate-300 pl-2">
              <button
                className="rounded-md bg-blue-50 px-2.5 py-2 text-small font-medium text-blue-800 hover:bg-blue-100"
                onClick={() => placeHoles(false)}
              >
                Centre hole
              </button>
              <button
                className="rounded-md bg-blue-50 px-2.5 py-2 text-small font-medium text-blue-800 hover:bg-blue-100"
                onClick={() => placeHoles(true)}
              >
                Four corners
              </button>
            </div>
          )}
          <button
            className="ml-auto text-small disabled:opacity-40"
            disabled={!points.length}
            onClick={clear}
          >
            Clear sketch
          </button>
        </div>
        <svg
          viewBox="0 0 800 490"
          className="block max-h-[57dvh] w-full select-none rounded-lg border border-slate-300 bg-white"
          style={{
            touchAction: "none",
            cursor: dragView ? "grab" : closed ? "default" : "crosshair",
          }}
          aria-label="Sketch canvas"
          onPointerDown={(e) => {
            if (dragView || e.button === 1) {
              e.currentTarget.setPointerCapture(e.pointerId);
              const ratio = e.currentTarget.getScreenCTM()!.a;
              panning.current = [
                e.clientX / ratio - pan[0],
                e.clientY / ratio - pan[1],
              ];
              return;
            }
            if (e.button !== 0) return;
            const p = coord(e);
            setCursor(p);
            e.currentTarget.setPointerCapture(e.pointerId);
            const near = grips.findIndex(
              (q) =>
                Math.hypot(q[0] - p[0], q[1] - p[1]) <=
                Math.max(9 / scale, snap * 0.72)
            );
            if (closed) {
              if (near >= 0) held.current = { index: near, original: drawing };
              return;
            }
            if (tool === "Circle" && diameter) {
              try {
                const r = mm(diameter) / 2;
                if (r > 0) {
                  setPoints(shape("Circle", p, [p[0] + r, p[1]]));
                  setClosed(true);
                }
              } catch {
                /* Keep the dimension editable. */
              }
              return;
            }
            if (tool === "Polygon") {
              if (near === 0 && points.length >= 3) setClosed(true);
              else if (near < 0 && points.length < 96)
                setPoints([...points, p]);
            } else setAnchor(p);
          }}
          onPointerMove={(e) => {
            if (panning.current) {
              const ratio = e.currentTarget.getScreenCTM()!.a;
              setPan([
                e.clientX / ratio - panning.current[0],
                e.clientY / ratio - panning.current[1],
              ]);
              return;
            }
            const p = coord(e);
            setCursor(p);
            if (held.current) {
              const { index, original } = held.current;
              if (tool === "Rectangle") {
                const opposite = original[(index + 2) % 4];
                if (p[0] !== opposite[0] && p[1] !== opposite[1])
                  setPoints(shape(tool, opposite, p));
              } else if (tool === "Circle") {
                const box = bounds(original);
                const origin: UV = [box.x + box.w / 2, box.y + box.h / 2];
                if (index !== 0) setDiameter("");
                if (index === 0)
                  setPoints(
                    original.map(([a, b]) => [
                      a - origin[0] + p[0],
                      b - origin[1] + p[1],
                    ])
                  );
                else if (Math.hypot(p[0] - origin[0], p[1] - origin[1]) >= 0.01)
                  setPoints(shape(tool, origin, p));
              } else setPoints(original.map((q, i) => (i === index ? p : q)));
            }
          }}
          onPointerCancel={() => {
            panning.current = null;
            held.current = undefined;
            setAnchor(undefined);
          }}
          onPointerUp={(e) => {
            panning.current = null;
            held.current = undefined;
            if (anchor) {
              const end = coord(e);
              const ps = shape(tool, anchor, end);
              const b = bounds(ps);
              if (b.w && b.h) {
                setPoints(ps);
                setClosed(true);
              }
              setAnchor(undefined);
            }
          }}
        >
          <defs>
            <pattern
              id="draft-grid"
              x={ox}
              y={oy}
              width={grid}
              height={grid}
              patternUnits="userSpaceOnUse"
            >
              <path
                d={`M0 ${grid}V0H${grid}`}
                fill="none"
                stroke="#d9e4ee"
                strokeWidth="1.3"
              />
            </pattern>
          </defs>
          <rect width="800" height="490" fill="url(#draft-grid)" />
          <path
            d={`M0 ${oy}H800 M${ox} 0V490`}
            stroke="#91a5b8"
            strokeDasharray="6 4"
          />
          {context && mode !== "New" && targetBody && (
            <rect
              x={screen([targetBox.x, targetBox.y + targetBox.h])[0]}
              y={screen([targetBox.x, targetBox.y + targetBox.h])[1]}
              width={targetBox.w * scale}
              height={targetBox.h * scale}
              stroke="#1265c4"
              strokeDasharray="6 4"
              fill="#1265c4"
              fillOpacity=".07"
            />
          )}
          {context &&
            reference.map((face, i) => (
              <polygon
                key={i}
                points={path(face)}
                fill="#93acc0"
                fillOpacity=".07"
                stroke="#64819c"
                strokeOpacity=".13"
              />
            ))}
          <text x="16" y="24" fontSize="14" fill="#415a70">
            {plane} · {axes[u]}
            {axes[v]} · 10 mm grid
          </text>
          <polygon
            points={path(outline)}
            fill={closed || anchor ? "#1675d1" : "none"}
            fillOpacity=".16"
            stroke={closed || anchor ? "#1265c4" : "none"}
            strokeWidth="2"
          />
          {repeats.map(([du, dv], i) => (
            <polygon
              key={i}
              points={path(outline.map(([a, b]) => [a + du, b + dv]))}
              fill="#1675d1"
              fillOpacity=".14"
              stroke="#1265c4"
              strokeDasharray="4 3"
            />
          ))}
          {!closed && !anchor && cursor && (
            <polyline
              points={path([...points, cursor])}
              fill="none"
              stroke="#1265c4"
              strokeWidth="2"
            />
          )}
          {tool === "Circle" && grips.length === 2 && (
            <polyline
              points={path(grips)}
              stroke="#1265c4"
              strokeDasharray="4 3"
            />
          )}
          {grips.map((p, i) => {
            const [a, b] = screen(p);
            return (
              <circle
                key={i}
                cx={a}
                cy={b}
                r={i === 0 && !closed ? 7 : grips.length > 20 ? 3 : 5}
                fill="white"
                stroke="#1265c4"
                strokeWidth="2"
                cursor="grab"
              />
            );
          })}
          {drawing.length > 1 && (
            <text
              x={screen([x + w / 2, 0])[0]}
              y={Math.max(20, screen([0, y + h])[1] - 13)}
              textAnchor="middle"
              fill="#124e95"
              stroke="white"
              strokeWidth="4"
              paintOrder="stroke"
            >
              {tool === "Circle"
                ? "Ø " + round(w)
                : round(w) + " × " + round(h)}{" "}
              mm
            </text>
          )}
        </svg>
        <div className="flex flex-wrap items-center gap-4 text-small">
          <label>
            Snap{" "}
            <select
              className="rounded border border-slate-300 bg-white p-1"
              value={snap}
              onChange={(e) => setSnap(Number(e.target.value))}
            >
              {[1, 2, 5, 10].map((n) => (
                <option key={n} value={n}>
                  {n} mm
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={context}
              onChange={(e) => setContext(e.target.checked)}
            />{" "}
            Show parts
          </label>
          <button
            aria-label="Zoom out"
            onClick={() => setZoom(Math.max(0.25, zoom / 1.4))}
          >
            −
          </button>
          <button
            onClick={() => {
              setZoom(1);
              setPan([0, 0]);
            }}
          >
            Fit
          </button>
          <button
            aria-pressed={dragView}
            className={dragView ? "text-blue-700 font-bold" : ""}
            onClick={() => setDragView(!dragView)}
          >
            Pan
          </button>
          {tool === "Polygon" && (
            <label>
              <input
                type="checkbox"
                checked={straight}
                onChange={(e) => setStraight(e.target.checked)}
              />{" "}
              Orthogonal
            </label>
          )}
          <button
            aria-label="Zoom in"
            onClick={() => setZoom(Math.min(5, zoom * 1.4))}
          >
            +
          </button>
          <span className="ml-auto tabular-nums">
            {cursor &&
              axes[u] +
                " " +
                cursor[0] +
                "   " +
                axes[v] +
                " " +
                cursor[1] +
                " mm"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-small">
          <span>{hint}</span>
          {tool === "Polygon" && !closed && points.length > 0 && (
            <>
              <Button onClick={() => setPoints(points.slice(0, -1))}>
                Undo point
              </Button>
              <Button
                disabled={points.length < 3}
                onClick={() => setClosed(true)}
              >
                Close profile
              </Button>
            </>
          )}
        </div>
      </div>
    </StepFrame>
  );
}
