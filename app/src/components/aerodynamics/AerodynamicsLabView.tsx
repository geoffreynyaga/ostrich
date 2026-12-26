import { useMemo, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";

import type {
  AerodynamicsLabResult,
  VlmSpanStrip,
} from "../../api/aerodynamicsLab";
import { ViewChoice, ViewToggles } from "../scene/ViewControls";
import { Panel, TABLE } from "../sheet/Panel";
import { SpanwiseLiftChart } from "./SpanwiseLiftChart";
import {
  type AerodynamicsControlsState,
  type MeshResolutionId,
} from "./useAerodynamicsLab";
import {
  VortexLatticeScene,
  type LatticeCamera,
  type LatticeDisplayOptions,
} from "./VortexLatticeScene";

const fmt = (value: number, digits = 2) =>
  Number.isFinite(value)
    ? value.toLocaleString("en-US", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })
    : "—";

const signedFmt = (value: number, digits = 2, unit = "") => {
  if (!Number.isFinite(value)) return "—";
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${fmt(value, digits)}${unit}`;
};

interface ComparisonRow {
  metric: string;
  baseline: string;
  comparison: string;
  delta: string;
}

const compColumn = createColumnHelper<ComparisonRow>();
const stripColumn = createColumnHelper<VlmSpanStrip>();

function SliderControl({
  id,
  label,
  value,
  min,
  max,
  step,
  unit,
  decimals = 1,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  decimals?: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1 py-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-copy text-ink-body">
          {label}
        </label>
        <span className="text-copy font-semibold text-ink">
          {fmt(value, decimals)} {unit}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1.5 w-full cursor-pointer accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      />
    </div>
  );
}

/** Right-panel interactive controls shared across Drone and Aviation workspaces. */
export function AerodynamicsControlRail({
  controls,
  onPatch,
  onReset,
  hasOverrides,
  cruise,
}: {
  controls: AerodynamicsControlsState;
  onPatch: (patch: Partial<AerodynamicsControlsState>) => void;
  onReset: () => void;
  hasOverrides: boolean;
  /** The sliders reach past the design's own cruise condition. */
  cruise: { airspeedMps: number; altitudeM: number };
}) {
  const maxAirspeedMps = Math.ceil((cruise.airspeedMps * 1.5) / 5) * 5;
  const maxAltitudeM = Math.max(
    1000,
    Math.ceil((cruise.altitudeM * 1.5) / 500) * 500
  );
  const applyPreset = (preset: {
    twist: number;
    sweep: number;
    arScale: number;
    taper: number | null;
  }) => {
    onPatch({
      comparisonEnabled: true,
      comparisonTwistDeltaDeg: preset.twist,
      comparisonSweepDeltaDeg: preset.sweep,
      comparisonAspectRatioScale: preset.arScale,
      comparisonTaperOverride: preset.taper,
    });
  };

  return (
    <div className="divide-y divide-studio-fill">
      <section className="px-5 py-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="m-0 text-[16px] font-semibold text-ink">
            Flight condition
          </h2>
          {hasOverrides ? (
            <button
              type="button"
              onClick={onReset}
              className="min-h-[32px] rounded-md bg-studio-fill px-2.5 text-small font-medium text-ink hover:bg-studio-rule focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
            >
              Reset
            </button>
          ) : null}
        </div>
        <SliderControl
          id="aero-alpha"
          label="Angle of attack"
          value={controls.alphaDeg}
          min={-8}
          max={18}
          step={0.1}
          unit="°"
          onChange={(alphaDeg) => onPatch({ alphaDeg })}
        />
        <SliderControl
          id="aero-airspeed"
          label="Airspeed"
          value={controls.airspeedMps}
          min={Math.max(1, Math.floor(cruise.airspeedMps * 0.4))}
          max={maxAirspeedMps}
          step={1}
          unit="m/s"
          onChange={(airspeedMps) => onPatch({ airspeedMps })}
        />
        <SliderControl
          id="aero-altitude"
          label="Altitude"
          value={controls.altitudeM}
          min={0}
          max={maxAltitudeM}
          step={100}
          unit="m"
          decimals={0}
          onChange={(altitudeM) => onPatch({ altitudeM })}
        />
      </section>

      <section className="px-5 py-4">
        <h2 className="m-0 mb-2 text-[16px] font-semibold text-ink">
          Wing
        </h2>
        <SliderControl
          id="aero-twist"
          label="Twist"
          value={controls.twistDeg}
          min={-10}
          max={6}
          step={0.5}
          unit="°"
          onChange={(twistDeg) => onPatch({ twistDeg })}
        />
        <SliderControl
          id="aero-sweep"
          label="Sweep change"
          value={controls.sweepDeltaDeg}
          min={-15}
          max={30}
          step={1}
          unit="°"
          decimals={0}
          onChange={(sweepDeltaDeg) => onPatch({ sweepDeltaDeg })}
        />
        <SliderControl
          id="aero-dihedral"
          label="Dihedral change"
          value={controls.dihedralDeltaDeg}
          min={-10}
          max={15}
          step={1}
          unit="°"
          decimals={0}
          onChange={(dihedralDeltaDeg) => onPatch({ dihedralDeltaDeg })}
        />
        <SliderControl
          id="aero-zero-lift"
          label="Zero-lift angle"
          value={controls.zeroLiftAlphaDeg}
          min={-8}
          max={4}
          step={0.25}
          unit="°"
          decimals={2}
          onChange={(zeroLiftAlphaDeg) => onPatch({ zeroLiftAlphaDeg })}
        />

        <div className="mt-3">
          <div className="mb-1.5 text-small text-ink-muted">Mesh</div>
          <ViewChoice<MeshResolutionId>
            label="Vortex lattice mesh resolution"
            value={controls.resolution}
            onChange={(resolution) => onPatch({ resolution })}
            options={[
              { id: "coarse", label: "Fast" },
              { id: "standard", label: "Standard" },
              { id: "fine", label: "Fine" },
            ]}
          />
        </div>
      </section>

      <section className="px-5 py-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="m-0 text-[16px] font-semibold text-ink">
            Compare
          </h2>
          <button
            type="button"
            aria-pressed={controls.comparisonEnabled}
            onClick={() =>
              onPatch({ comparisonEnabled: !controls.comparisonEnabled })
            }
            className={`min-h-[32px] rounded-md px-3 text-small font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink ${
              controls.comparisonEnabled
                ? "bg-ink text-white"
                : "bg-studio-fill text-ink hover:bg-studio-rule"
            }`}
          >
            {controls.comparisonEnabled ? "On" : "Off"}
          </button>
        </div>

        <div className="mb-2 flex flex-wrap gap-1.5">
          {[
            {
              short: "−3° twist",
              twist: -3,
              sweep: 0,
              arScale: 1,
              taper: null,
            },
            {
              short: "+15° sweep",
              twist: 0,
              sweep: 15,
              arScale: 1,
              taper: null,
            },
            {
              short: "+25% aspect ratio",
              twist: 0,
              sweep: 0,
              arScale: 1.25,
              taper: null,
            },
            {
              short: "0.45 taper",
              twist: 0,
              sweep: 0,
              arScale: 1,
              taper: 0.45,
            },
          ].map((preset) => (
            <button
              key={preset.short}
              type="button"
              onClick={() => applyPreset(preset)}
              className="min-h-[32px] rounded-md bg-studio-fill px-2.5 text-small font-medium text-ink hover:bg-studio-rule focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
            >
              {preset.short}
            </button>
          ))}
        </div>

        {controls.comparisonEnabled ? (
          <div className="mt-2 border-t border-studio-fill pt-2">
            <SliderControl
              id="aero-comp-twist"
              label="Twist change"
              value={controls.comparisonTwistDeltaDeg}
              min={-10}
              max={6}
              step={0.5}
              unit="°"
              onChange={(comparisonTwistDeltaDeg) =>
                onPatch({ comparisonTwistDeltaDeg })
              }
            />
            <SliderControl
              id="aero-comp-sweep"
              label="Sweep change"
              value={controls.comparisonSweepDeltaDeg}
              min={-15}
              max={30}
              step={1}
              unit="°"
              decimals={0}
              onChange={(comparisonSweepDeltaDeg) =>
                onPatch({ comparisonSweepDeltaDeg })
              }
            />
            <SliderControl
              id="aero-comp-ar"
              label="Aspect ratio"
              value={controls.comparisonAspectRatioScale}
              min={0.7}
              max={1.6}
              step={0.05}
              unit="×"
              decimals={2}
              onChange={(comparisonAspectRatioScale) =>
                onPatch({ comparisonAspectRatioScale })
              }
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}

/** Reusable camera and layer toolbar (mountable inline or in Drone's ViewBar). */
export function AerodynamicsViewportToolbar({
  display,
  onDisplayChange,
  hasComparison,
}: {
  display: LatticeDisplayOptions;
  onDisplayChange: (next: LatticeDisplayOptions) => void;
  hasComparison: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <ViewChoice<LatticeCamera>
        label="Camera preset"
        value={display.camera}
        onChange={(camera) => onDisplayChange({ ...display, camera })}
        options={[
          { id: "3D", label: "3D" },
          { id: "Top", label: "Top" },
          { id: "Side", label: "Side" },
          { id: "Front", label: "Front" },
        ]}
      />
      <ViewToggles<"grid" | "vortices" | "wake" | "comparison">
        label="Vortex lattice layers"
        options={[
          { id: "grid", label: "Mesh", on: display.showGrid },
          { id: "vortices", label: "Vortices", on: display.showVortices },
          { id: "wake", label: "Wake", on: display.showWake },
          ...(hasComparison
            ? [
                {
                  id: "comparison" as const,
                  label: "Comparison",
                  on: display.showComparison,
                },
              ]
            : []),
        ]}
        onChange={(id, on) => {
          if (id === "grid") onDisplayChange({ ...display, showGrid: on });
          if (id === "vortices")
            onDisplayChange({ ...display, showVortices: on });
          if (id === "wake") onDisplayChange({ ...display, showWake: on });
          if (id === "comparison")
            onDisplayChange({ ...display, showComparison: on });
        }}
      />
    </div>
  );
}

/** Main interactive centre canvas: 3D VLM viewport, toolbar, spanwise chart, tables, and notes. */
export function AerodynamicsLabCanvas({
  result,
  cgX,
  display,
  onDisplayChange,
  renderToolbarInPlace = true,
  assumptions,
}: {
  result: AerodynamicsLabResult;
  cgX?: number | null;
  display: LatticeDisplayOptions;
  onDisplayChange: (next: LatticeDisplayOptions) => void;
  /** When false, the parent mounts the toolbar in Drone's ViewBar. */
  renderToolbarInPlace?: boolean;
  /** What the solution leaves out, for the help tip. */
  assumptions: string;
}) {
  const [showStrips, setShowStrips] = useState(false);
  const { baseline, comparison } = result;

  const comparisonRows = useMemo<ComparisonRow[]>(() => {
    if (!comparison) return [];
    const c = comparison.solution;
    const d = comparison.deltas;
    return [
      {
        metric: "Lift coefficient",
        baseline: fmt(baseline.cl, 3),
        comparison: fmt(c.cl, 3),
        delta: signedFmt(d.cl, 3),
      },
      {
        metric: "Induced drag coefficient",
        baseline: fmt(baseline.cdi, 5),
        comparison: fmt(c.cdi, 5),
        delta: signedFmt(d.cdi, 5),
      },
      {
        metric: "Span efficiency",
        baseline: fmt(baseline.spanEfficiency, 3),
        comparison: fmt(c.spanEfficiency, 3),
        delta: signedFmt(d.spanEfficiency, 3),
      },
      {
        metric: "Lift / induced drag",
        baseline: fmt(baseline.liftToInducedDrag, 1),
        comparison: fmt(c.liftToInducedDrag, 1),
        delta: signedFmt(d.liftToInducedDrag, 1),
      },
      {
        metric: "Lift slope, /rad",
        baseline: fmt(baseline.liftSlopePerRad, 2),
        comparison: fmt(c.liftSlopePerRad, 2),
        delta: signedFmt(d.liftSlopePerRad, 2),
      },
      {
        metric: "Neutral point",
        baseline: `${fmt(baseline.neutralX, 3)} m`,
        comparison: `${fmt(c.neutralX, 3)} m`,
        delta: signedFmt(d.neutralX, 3, " m"),
      },
      {
        metric: "Root bending",
        baseline: `${fmt(baseline.rootBendingNm, 1)} N·m`,
        comparison: `${fmt(c.rootBendingNm, 1)} N·m`,
        delta: signedFmt(d.rootBendingNm, 1, " N·m"),
      },
    ];
  }, [baseline, comparison]);

  const compColumns = useMemo(
    () => [
      compColumn.accessor("metric", {
        header: "Quantity",
        cell: (info) => (
          <span className="font-medium text-ink">{info.getValue()}</span>
        ),
      }),
      compColumn.accessor("baseline", {
        header: "Design",
        cell: (info) => <span className="text-ink">{info.getValue()}</span>,
      }),
      compColumn.accessor("comparison", {
        header: comparison?.label ?? "Comparison",
        cell: (info) => (
          <span className="text-ink-body">{info.getValue()}</span>
        ),
      }),
      compColumn.accessor("delta", {
        header: "Change",
        cell: (info) => (
          <span className="font-semibold text-ink">{info.getValue()}</span>
        ),
      }),
    ],
    [comparison?.label]
  );

  const compTable = useReactTable({
    data: comparisonRows,
    columns: compColumns,
    getCoreRowModel: getCoreRowModel(),
  });

  const mainStrips = useMemo(() => {
    const primaryId = baseline.strips[0]?.surfaceId ?? "wing";
    return baseline.strips.filter((s) => s.surfaceId === primaryId);
  }, [baseline.strips]);

  const stripColumns = useMemo(
    () => [
      stripColumn.accessor("y", {
        header: "Station y, m",
        cell: (info) => fmt(info.getValue(), 3),
      }),
      stripColumn.accessor("chord", {
        header: "Chord, m",
        cell: (info) => fmt(info.getValue(), 3),
      }),
      stripColumn.accessor("cl", {
        header: "Lift coefficient",
        cell: (info) => (
          <span className="font-medium text-ink">
            {fmt(info.getValue(), 3)}
          </span>
        ),
      }),
      stripColumn.accessor("clChord", {
        header: "Lift × chord, m",
        cell: (info) => fmt(info.getValue(), 3),
      }),
      stripColumn.accessor("newtonsPerMetre", {
        header: "Lift load, N/m",
        cell: (info) => (
          <span className="font-semibold text-ink">
            {fmt(info.getValue(), 1)}
          </span>
        ),
      }),
      stripColumn.accessor("ellipticalNewtonsPerMetre", {
        header: "Elliptical, N/m",
        cell: (info) => (
          <span className="text-ink-muted">{fmt(info.getValue(), 1)}</span>
        ),
      }),
    ],
    []
  );

  const stripTable = useReactTable({
    data: mainStrips,
    columns: stripColumns,
    getCoreRowModel: getCoreRowModel(),
  });

  const toolbar = (
    <AerodynamicsViewportToolbar
      display={display}
      onDisplayChange={onDisplayChange}
      hasComparison={Boolean(comparison)}
    />
  );

  const { stability } = baseline;

  return (
    <div className="flex flex-col gap-7">
      <section className="flex flex-col gap-3">
        <VortexLatticeScene
          solution={baseline}
          comparison={comparison?.solution ?? null}
          options={display}
          cgX={cgX}
        />
        {renderToolbarInPlace ? toolbar : null}
      </section>

      <SpanwiseLiftChart
        baseline={baseline}
        comparison={comparison?.solution ?? null}
        assumptions={assumptions}
      />

      {comparison ? (
        <Panel
          title="Comparison"
          flush
        >
          <div className="overflow-x-auto">
            <table className={TABLE.table}>
              <thead className={TABLE.head}>
                {compTable.getHeaderGroups().map((group) => (
                  <tr key={group.id}>
                    {group.headers.map((header, idx) => (
                      <th
                        key={header.id}
                        className={idx === 0 ? "text-left" : "text-right"}
                      >
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className={TABLE.body}>
                {compTable.getRowModel().rows.map((row) => (
                  <tr key={row.id}>
                    {row.getVisibleCells().map((cell, idx) => (
                      <td
                        key={cell.id}
                        className={idx === 0 ? "text-left" : "text-right"}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      <Panel
        title="Stability, per radian"
        hint={{
          body: `CLα, Cmα, CLq, Cmq, CYβ, Clβ and Cnβ, in that order. Moments are about a point ${fmt(stability.referenceX, 3)} m aft of the wing root.`,
        }}
      >
        <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-4">
          {[
            { label: "Lift slope", value: fmt(stability.clAlpha, 2) },
            { label: "Pitch stiffness", value: fmt(stability.cmAlpha, 3) },
            { label: "Pitch-rate lift", value: fmt(stability.clq, 2) },
            { label: "Pitch damping", value: fmt(stability.cmq, 2) },
            { label: "Sideforce", value: stability.cyBeta === null ? "Fin not set" : fmt(stability.cyBeta, 3) },
            { label: "Dihedral effect", value: fmt(stability.clBeta, 3) },
            { label: "Weathercock", value: stability.cnBeta === null ? "Fin not set" : fmt(stability.cnBeta, 3) },
          ].map((item) => (
            <div key={item.label} className="flex flex-col">
              <dt className="text-small text-ink-muted">{item.label}</dt>
              <dd className="m-0 text-copy font-semibold text-ink">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>

      <div>
        <button
          type="button"
          aria-expanded={showStrips}
          onClick={() => setShowStrips((open) => !open)}
          className="min-h-[32px] rounded-md bg-studio-fill px-3 text-small font-medium text-ink hover:bg-studio-rule focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
        >
          {showStrips ? "Hide strip values" : "Show strip values"}
        </button>
      </div>
      {showStrips ? (
        <Panel title="Strips" flush>
          <div className="overflow-x-auto">
            <table className={TABLE.table}>
              <thead className={TABLE.head}>
                {stripTable.getHeaderGroups().map((group) => (
                  <tr key={group.id}>
                    {group.headers.map((header, idx) => (
                      <th
                        key={header.id}
                        className={idx === 0 ? "text-left" : "text-right"}
                      >
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className={TABLE.body}>
                {stripTable.getRowModel().rows.map((row) => (
                  <tr key={row.id}>
                    {row.getVisibleCells().map((cell, idx) => (
                      <td
                        key={cell.id}
                        className={idx === 0 ? "text-left" : "text-right"}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
