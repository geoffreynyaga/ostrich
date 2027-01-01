import { planes } from "../model/extrusion";
import { useAtomValue } from "jotai";
import type { Geometry } from "../model/designFields";
import { equipment, drawnSize } from "../model/equipment";
import {
  changePart,
  FEATURE_KEY,
  empty,
  fitParameters,
  podSections,
  primitivePart,
  readFeatures,
  type Features,
  type Primitive,
} from "../model/features";
import { writeChoices } from "../model/fields";
import type { Point } from "../model/mesh";
import { roughMasses } from "../model/starts";
import { useStudy } from "../state/StudyProvider";
import { assemblyAtom } from "../state/studySession";
import { Button } from "./controls";
import { PanelSection } from "./StepFrame";

export function FeatureEditor({
  geometry,
  begin,
  selected,
  select,
}: {
  geometry: Geometry;
  begin: (part?: Primitive) => void;
  selected?: string;
  select?: (id: string) => void;
}) {
  const { study, starts, update } = useStudy();
  const result = useAtomValue(assemblyAtom);
  const save = (model: Features) =>
    update((current) => ({
      ...current,
      draft: writeChoices(current.draft, {
        [FEATURE_KEY]: JSON.stringify(model),
      }),
    }));
  let model: Features;
  try {
    model = readFeatures(study.draft);
  } catch {
    return (
      <PanelSection title="Custom parts">
        <p>Cannot read saved CAD features.</p>
        <Button onClick={() => save(empty)}>Reset CAD features</Button>
      </PanelSection>
    );
  }
  const { parts, sections, parameters } = model;
  const dependent = (id: string) =>
    parts.some((p) => p.operation?.target === id);
  const active = parts.find((p) => p.id === selected);
  const flying = starts.preview.choices.layout === "flying-wing";
  const items = equipment(
    study.draft,
    geometry,
    result.status === "ok" ? result : null,
    false,
    starts.preview,
    roughMasses(starts)
  );
  const camera = items.find(
    (p) => p.id === "payload" || p.id === "payloadBelly"
  );
  const battery = items.find((p) => p.id === "battery");
  const centre = (part: typeof camera, fallback: Point) =>
    part
      ? (part.point.map((n) => Math.round(n * 100000) / 100) as Point)
      : fallback;
  const params = fitParameters(
    centre(camera, [165, 0, -62]),
    centre(battery, [135, 0, 40]),
    (camera && drawnSize(camera)) || [150, 110, 100],
    (battery && drawnSize(battery)) || [168, 65, 51]
  );
  const add = (kind: "box" | "cylinder" | "tray") => {
    const created = primitivePart(kind);
    select?.(created.id);
    save({
      ...model,
      parameters: kind === "tray" ? params : parameters,
      parts: [...parts, created],
    });
  };
  const field = (
    label: string,
    value: string,
    onChange: (s: string) => void
  ) => (
    <label key={label} className="block min-w-0 text-small">
      {label}
      <input
        className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 tabular-nums focus:border-blue-600"
        maxLength={label === "Name" ? 60 : 120}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
  return (
    <PanelSection title="Custom parts">
      <div className="flex flex-col gap-3 text-small">
        {(!select || !geometry.features?.bodies.length) && (
          <Button
            primary
            disabled={parts.length >= 100}
            onClick={() => begin()}
          >
            New sketch
          </Button>
        )}
        {select && (
          <div className="order-first">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Feature history</span>
              <span>{geometry.features?.bodies.length ?? 0} solids</span>
            </div>
            <div className="max-h-52 overflow-auto rounded-lg border border-slate-200 p-1">
              {sections.length > 0 && flying && (
                <button
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left ${!active ? "bg-blue-50 text-blue-800" : "hover:bg-slate-50"}`}
                  onClick={() =>
                    select(String(Math.min(2, sections.length - 1)))
                  }
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 20 20"
                    stroke="currentColor"
                    fill="none"
                    strokeWidth="1.6"
                  >
                    <path d="M2 8 7 3h6l5 5v4l-5 5H7l-5-5zM7 3v14m6-14v14" />
                  </svg>
                  Centre pod<span className="ml-auto text-xs">Loft</span>
                </button>
              )}
              {parts.map((p) => (
                <button
                  key={p.id}
                  aria-pressed={selected === p.id}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left ${selected === p.id ? "bg-blue-50 font-medium text-blue-800" : "hover:bg-slate-50"} ${p.suppressed ? "text-slate-400 line-through" : ""}`}
                  onClick={() => select(p.id)}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 20 20"
                    stroke="currentColor"
                    fill="none"
                    strokeWidth="1.5"
                    className="shrink-0"
                  >
                    {p.operation ? (
                      <>
                        <circle cx="10" cy="10" r="7" />
                        <path
                          d={
                            p.operation.mode === "Join"
                              ? "M6 10h8m-4-4v8"
                              : "M6 10h8"
                          }
                        />
                      </>
                    ) : (
                      <path d="m2 6 8-4 8 4v9l-8 4-8-4zM2 6l8 4 8-4m-8 4v9" />
                    )}
                  </svg>
                  <span className="truncate">{p.name || p.kind}</span>
                  <span className="ml-auto text-xs capitalize">
                    {p.operation?.mode ?? p.kind}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        {geometry.features?.error && (
          <p role="alert" className="text-accent-dark">
            {geometry.features.error}
          </p>
        )}
        {flying &&
          (!active || !sections.length) &&
          (!sections.length ? (
            <Button
              onClick={() =>
                save({
                  ...model,
                  parameters: params,
                  sections: podSections(params),
                })
              }
            >
              Add centre pod
            </Button>
          ) : (
            <>
              <strong className="border-t border-slate-200 pt-3">
                Centre pod
              </strong>
              {field("Wall thickness (mm)", model.wall, (wall) =>
                save({ ...model, wall })
              )}
              {sections.map((row, i) => (
                <details
                  key={i}
                  open={select ? selected === String(i) : undefined}
                >
                  <summary
                    onClick={(e) => {
                      if (select) {
                        e.preventDefault();
                        select(String(i));
                      }
                    }}
                    className={`cursor-pointer rounded-md px-2 py-1.5 ${selected === String(i) ? "bg-blue-50 font-semibold text-blue-800" : "hover:bg-slate-50"}`}
                  >
                    Section {i + 1} · X {row.x} · {row.width} × {row.height}
                  </summary>
                  {i > 0 && i < sections.length - 2 && (
                    <label className="block py-2">
                      <input
                        type="checkbox"
                        checked={!!row.openBelow}
                        onChange={(e) =>
                          save({
                            ...model,
                            sections: sections.map((r, j) =>
                              i === j
                                ? { ...r, openBelow: e.target.checked }
                                : r
                            ),
                          })
                        }
                      />{" "}
                      Open belly to section {i + 2}
                    </label>
                  )}
                  <div className="grid grid-cols-2 gap-2 py-2">
                    {(["x", "z", "width", "height"] as const).map((k) =>
                      field(
                        k.length === 1
                          ? k.toUpperCase()
                          : k[0].toUpperCase() + k.slice(1),
                        row[k],
                        (s) =>
                          save({
                            ...model,
                            sections: sections.map((r, j) =>
                              j === i ? { ...r, [k]: s } : r
                            ),
                          })
                      )
                    )}
                  </div>
                  {i + 1 < sections.length && sections.length < 40 && (
                    <Button
                      onClick={() =>
                        save({
                          ...model,
                          sections: [
                            ...sections.slice(0, i + 1),
                            {
                              ...row,
                              x: "(" + row.x + "+" + sections[i + 1].x + ")/2",
                            },
                            ...sections.slice(i + 1),
                          ],
                        })
                      }
                    >
                      Insert after
                    </Button>
                  )}
                  {sections.length > 2 && (
                    <Button
                      onClick={() =>
                        save({
                          ...model,
                          sections: sections.filter((_, j) => j !== i),
                        })
                      }
                    >
                      Remove section
                    </Button>
                  )}
                </details>
              ))}
              <Button
                disabled={dependent("cad.pod")}
                title={
                  dependent("cad.pod")
                    ? "Remove dependent features first"
                    : undefined
                }
                onClick={() => save({ ...model, sections: [] })}
              >
                Remove pod
              </Button>
            </>
          ))}
        <details className="text-ink-muted">
          <summary className="cursor-pointer">Equipment reference</summary>
          <p>
            Presets copy current equipment positions and may use estimates.
            Camera {params.cl} × {params.cw} × {params.ch}. Battery {params.bl}{" "}
            × {params.bw} × {params.bh}.
          </p>
          {Object.keys(parameters).length > 0 && (
            <details>
              <summary className="cursor-pointer">
                Saved equipment dimensions
              </summary>
              <p>
                b = battery, c = camera. l, w, h give size. x, y, z give centre.
              </p>
              <p>
                {Object.entries(parameters)
                  .map(([k, v]) => k + " = " + v)
                  .join(", ")}
              </p>
              <Button onClick={() => save({ ...model, parameters: params })}>
                Refresh dimensions and positions
              </Button>
            </details>
          )}
        </details>
        {parts.map(
          (p, i) =>
            (!select || selected === p.id) && (
              <details
                id={"feature-" + p.id}
                className={
                  selected === p.id
                    ? "order-first rounded-lg border border-blue-200 bg-blue-50/40 p-3"
                    : ""
                }
                key={p.id}
                open={select ? selected === p.id : undefined}
              >
                <summary
                  onClick={(e) => {
                    if (select) {
                      e.preventDefault();
                      select(p.id);
                    }
                  }}
                  className="cursor-pointer"
                >
                  {p.name || p.kind} · {p.operation?.mode ?? p.kind}
                </summary>
                <div className="grid grid-cols-2 gap-2 py-2">
                  {p.sketch && (
                    <button
                      className="col-span-2 rounded-md bg-blue-50 px-3 py-2 font-semibold text-blue-800"
                      onClick={() => begin(p)}
                    >
                      Edit sketch · {p.sketch.plane}
                    </button>
                  )}
                  {p.operation && (
                    <p className="col-span-2 text-ink-muted">
                      {p.operation.mode} ·{" "}
                      {p.operation.target === "cad.pod"
                        ? "Centre pod"
                        : parts.find(
                            (q) => "cad." + q.id === p.operation?.target
                          )?.name}{" "}
                      {p.operation.through ? " · Through all" : ""} ·{" "}
                      {p.operation.columns * p.operation.rows} instances
                    </p>
                  )}
                  {(
                    [
                      "name",
                      "x",
                      "y",
                      "z",
                      "length",
                      "width",
                      "height",
                    ] as const
                  )
                    .filter((k) => {
                      if (p.kind === "cylinder" && k === "length") return false;
                      if (!p.sketch) return true;
                      const [, v, n] = planes[p.sketch.plane];
                      if (
                        p.sketch.tool === "Circle" &&
                        k === ["length", "width", "height"][v]
                      )
                        return false;
                      return (
                        !p.operation?.through ||
                        ![
                          ["x", "y", "z"][n],
                          ["length", "width", "height"][n],
                        ].includes(k)
                      );
                    })
                    .map((k) =>
                      field(
                        (k === "width" && p.kind === "cylinder") ||
                          (p.sketch?.tool === "Circle" &&
                            k ===
                              ["length", "width", "height"][
                                planes[p.sketch.plane][0]
                              ])
                          ? "Diameter"
                          : k === "name"
                            ? "Name"
                            : k.length === 1
                              ? k.toUpperCase()
                              : k[0].toUpperCase() + k.slice(1),
                        p[k],
                        (s) =>
                          save({
                            ...model,
                            parts: parts.map((r, j) =>
                              i === j ? changePart(r, k, s) : r
                            ),
                          })
                      )
                    )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={dependent("cad." + p.id)}
                    onClick={() =>
                      save({
                        ...model,
                        parts: parts.map((q) =>
                          q.id === p.id
                            ? { ...q, suppressed: !q.suppressed }
                            : q
                        ),
                      })
                    }
                  >
                    {p.suppressed ? "Restore" : "Suppress"}
                  </Button>
                  {parts.length < 100 && !p.operation && (
                    <Button
                      onClick={() => {
                        const copy = {
                          ...p,
                          id: crypto.randomUUID(),
                          name: p.name.slice(0, 54) + " copy",
                          y: "(" + p.y + ")+" + p.width + "+5",
                        };
                        if (copy.y.length > 120) return;
                        save({ ...model, parts: [...parts, copy] });
                        select?.(copy.id);
                      }}
                    >
                      Duplicate
                    </Button>
                  )}
                  <Button
                    disabled={dependent("cad." + p.id)}
                    onClick={() => {
                      const rest = parts.filter((r) => r.id !== p.id);
                      save({ ...model, parts: rest });
                      select?.(rest[0]?.id ?? "0");
                    }}
                  >
                    Remove
                  </Button>
                </div>
                {dependent("cad." + p.id) && (
                  <p className="mt-2 text-xs">
                    Remove dependent operations before deleting this solid.
                  </p>
                )}
              </details>
            )
        )}
        {parts.length < 100 && (
          <>
            <Button onClick={() => add("tray")}>Add battery tray</Button>
            <div className="flex gap-2">
              <Button onClick={() => add("box")}>Add box</Button>
              <Button onClick={() => add("cylinder")}>Add cylinder</Button>
            </div>
          </>
        )}
        <details className="text-ink-muted">
          <summary className="cursor-pointer">Dimensions and fit</summary>
          <p>
            Use millimetres from the wing root leading edge. X aft, Y right, Z
            up. Formulas can use rootChord/2 + 5. Pod ends are open.
          </p>
          <p>
            Check wing clearance, camera sight lines and mounting by hand.
            Custom parts do not add mass or drag. The tray is a flat plate.
          </p>
        </details>
      </div>
    </PanelSection>
  );
}
