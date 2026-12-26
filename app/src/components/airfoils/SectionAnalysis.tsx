import { useId, useMemo, useState, type ReactNode } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";

import { getCalculationClient } from "../../api/client";
import {
  compareDesignationSchema,
  LOW_CONFIDENCE_THRESHOLD,
  NEURALFOIL_VERSION,
  sectionAnalysisSchema,
  summarizeSectionPolar,
  type SectionPoint,
  type SectionPolarSummary,
} from "../../api/neuralfoil";
import license from "../../../packages/neuralfoil/LICENSE.txt?raw";
import { Hint } from "../sheet/Hint";
import { SectionCurve } from "./SectionCurve";

const source =
  "Peter Sharpe, NeuralFoil 0.4.3, small model. See Valid Range and Accuracy in the NeuralFoil documentation.";

const COMPARE_PRESETS = ["0012", "2412", "4412", "23012", "23112"] as const;

const fields = {
  reynolds: [
    "Reynolds number",
    "Section Reynolds number based on local chord. Most training cases range from 1,000 to 100 million.",
  ],
  mach: [
    "Mach number",
    "Airspeed divided by the local speed of sound. The training data covers Mach numbers up to 0.7.",
  ],
  nCrit: [
    "Ncrit",
    "Critical amplification factor for natural transition. The XFOIL manual suggests 9 for an average wind tunnel and 10 to 12 for a clean one.",
  ],
  alphaDeg: [
    "Angle of attack [°]",
    "Angle between the section chord and the airflow. Training covers approximately −40° to 40°.",
  ],
  endDeg: [
    "End angle [°]",
    "Optional. Enter a higher angle to compare 41 evenly spaced predictions, including both endpoints.",
  ],
} as const;

const outputs = {
  cl: [
    "Lift coefficient",
    "Section lift per unit span divided by dynamic pressure and chord.",
  ],
  cd: [
    "Drag coefficient",
    "Section profile drag per unit span divided by dynamic pressure and chord. Induced drag is excluded.",
  ],
  cm: [
    "Moment coefficient",
    "Moment coefficient about the quarter chord. A positive value pitches the nose up.",
  ],
  upperTransition: [
    "Upper transition",
    "Predicted position where upper surface flow becomes turbulent, as a percentage of chord from the leading edge.",
  ],
  lowerTransition: [
    "Lower transition",
    "Predicted position where lower surface flow becomes turbulent, as a percentage of chord from the leading edge.",
  ],
  confidence: [
    "Model confidence",
    "A score between 0 and 1. Lower scores flag sensitive or unfamiliar inputs. This score does not measure the probability of a correct answer.",
  ],
} as const;

export interface SectionCruise {
  rootRe: number;
  macRe: number;
  tipRe: number;
  mach: number;
  altitudeM: number;
  /** Optional custom description for the active cruise condition. */
  note?: string;
}

interface Props {
  designation: string | null;
  /** Confirmed cruise conditions at root, MAC, and tip. Null means unresolved cruise conditions. */
  cruise?: SectionCruise | null;
  missingCruise?: ReactNode;
}

const formatRe = (re: number) =>
  re >= 1e6 ? `${(re / 1e6).toFixed(2)}M` : `${Math.round(re / 1000)}k`;

const formatDelta = (delta: number | null, digits: number, suffix = "") => {
  if (delta === null || !Number.isFinite(delta)) return "—";
  const rounded = Number(delta.toFixed(digits));
  if (rounded === 0) return `0.${"0".repeat(digits)}${suffix}`;
  const sign = rounded > 0 ? "+" : "−";
  return `${sign}${Math.abs(rounded).toFixed(digits)}${suffix}`;
};

export function SectionAnalysis({ designation, cruise, missingCruise }: Props) {
  const id = useId();
  const [station, setStation] = useState<
    "custom" | "rootRe" | "macRe" | "tipRe"
  >("custom");
  const [inputs, setInputs] = useState({
    reynolds: "",
    mach: "",
    nCrit: "",
    alphaDeg: "",
    endDeg: "",
  });
  const [compareInput, setCompareInput] = useState("");
  const [open, setOpen] = useState(false);

  const custom = station === "custom";
  const parsed = sectionAnalysisSchema.safeParse({
    ...inputs,
    designation,
    reynolds: custom ? inputs.reynolds : cruise?.[station],
    mach: custom ? inputs.mach : cruise?.mach,
    endDeg: inputs.endDeg.trim() || undefined,
  });
  const request = parsed.data;

  const compareTrimmed = compareInput.trim();
  const compareParsed = useMemo(() => {
    if (!compareTrimmed) return null;
    return compareDesignationSchema.safeParse(compareTrimmed);
  }, [compareTrimmed]);

  const compareSameAsPrimary =
    !!compareParsed?.success &&
    !!request &&
    compareParsed.data === request.designation;

  let compareError: string | null = null;
  if (compareTrimmed) {
    if (!compareParsed?.success) {
      compareError =
        compareParsed?.error.issues[0]?.message ??
        "Choose a NACA 4- or 5-digit section.";
    } else if (compareSameAsPrimary) {
      compareError = "Choose a different NACA section to compare.";
    }
  }

  const compareDesignation =
    compareParsed?.success && !compareSameAsPrimary
      ? compareParsed.data
      : null;

  const compareRequest =
    request && compareDesignation
      ? { ...request, designation: compareDesignation }
      : undefined;

  const query = useQuery({
    queryKey: ["section-analysis", NEURALFOIL_VERSION, request],
    queryFn: request
      ? () => getCalculationClient().sectionAnalysis(request)
      : skipToken,
    enabled: open && !!request,
    networkMode: "always",
    retry: false,
    staleTime: Infinity,
  });

  const compareQuery = useQuery({
    queryKey: ["section-analysis", NEURALFOIL_VERSION, compareRequest],
    queryFn: compareRequest
      ? () => getCalculationClient().sectionAnalysis(compareRequest)
      : skipToken,
    enabled: open && !!compareRequest,
    networkMode: "always",
    retry: false,
    staleTime: Infinity,
  });

  const activeRe = !custom && cruise ? cruise[station] : null;
  const presetSuggestions = COMPARE_PRESETS.filter(
    (code) => code !== designation?.replace(/^NACA\s*/i, "")
  );

  const fillPolarRange = () => {
    setInputs((current) => ({
      ...current,
      nCrit: current.nCrit.trim() ? current.nCrit : "9",
      alphaDeg: "-4",
      endDeg: "18",
    }));
  };

  return (
    <details
      className="mt-4 text-small text-ink"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer py-2 text-copy font-semibold focus-visible:outline-2">
        NeuralFoil section analysis
      </summary>
      {open && (
        <>
          <p className="m-0 mb-2 text-ink-muted">
            2D estimates with natural transition on both surfaces. These leave
            the wing design and measured stall limits unchanged.
          </p>
          {!designation ? (
            <p className="text-accent-dark">
              Select or enter a NACA section above to run an analysis.
            </p>
          ) : (
            <>
              {cruise !== undefined && (
                <>
                  <label
                    htmlFor={id + "-station"}
                    className="block font-medium"
                  >
                    Flow conditions
                  </label>
                  <select
                    id={id + "-station"}
                    className="mt-1 mb-2 min-h-8 w-full rounded-md bg-studio-fill px-2 focus-visible:outline-2"
                    value={station}
                    onChange={(e) =>
                      setStation(e.target.value as typeof station)
                    }
                  >
                    <option value="custom">Enter Reynolds and Mach</option>
                    <option value="rootRe">Cruise at the root</option>
                    <option value="macRe">Cruise at the mean chord</option>
                    <option value="tipRe">Cruise at the tip</option>
                  </select>
                  {!custom &&
                    (cruise ? (
                      <p className="m-0 mb-2 text-ink-muted">
                        {cruise.note ??
                          `Using the highest cruise leg at ${cruise.altitudeM.toFixed(0)} m above sea level.`}{" "}
                        {activeRe !== null
                          ? `Re ${formatRe(activeRe)}, Mach ${cruise.mach.toFixed(3)}.`
                          : ""}
                      </p>
                    ) : (
                      missingCruise
                    ))}
                </>
              )}

              <div className="grid gap-x-6 gap-y-1 [grid-template-columns:repeat(auto-fit,minmax(min(100%,244px),1fr))]">
                {(Object.keys(fields) as (keyof typeof fields)[]).map((key) => {
                  if (!custom && (key === "reynolds" || key === "mach"))
                    return null;
                  const [label, body] = fields[key];
                  const inputId = id + key;
                  const error = parsed.error?.issues.find(
                    (issue) => issue.path[0] === key
                  );
                  return (
                    <div key={key}>
                      <div className="flex min-h-8 items-center gap-1">
                        <label className="grow" htmlFor={inputId}>
                          {label}
                        </label>
                        <Hint
                          inputId={inputId}
                          spec={{
                            label,
                            body,
                            cite: source,
                          }}
                        />
                        <input
                          id={inputId}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          className={`w-[38%] min-h-8 border-b border-dashed bg-transparent text-right tabular-nums focus-visible:outline-2 ${error ? "border-accent text-accent-dark placeholder:text-accent-dark" : "border-ink-muted"}`}
                          value={inputs[key]}
                          placeholder={
                            key === "endDeg" ? "Optional" : "Not set"
                          }
                          aria-invalid={!!error}
                          aria-describedby={
                            error && inputs[key].trim()
                              ? inputId + "-error"
                              : undefined
                          }
                          onChange={(e) =>
                            setInputs({
                              ...inputs,
                              [key]: e.target.value,
                            })
                          }
                        />
                      </div>
                      {error && inputs[key].trim() && (
                        <p
                          id={inputId + "-error"}
                          className="m-0 text-accent-dark"
                        >
                          {error.message}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={fillPolarRange}
                  className="min-h-8 rounded-md bg-studio-fill px-2.5 text-small font-medium text-ink hover:bg-studio-rule focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
                >
                  Sweep −4° to 18°
                </button>
              </div>

              <div className="mt-3 border-t border-studio-fill pt-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor={id + "-compare"}
                    className="font-medium text-ink"
                  >
                    Compare against another airfoil
                  </label>
                  <div className="flex min-w-[140px] flex-1 items-center gap-1.5">
                    <input
                      id={id + "-compare"}
                      type="text"
                      autoComplete="off"
                      placeholder="e.g. 0012 or 4412"
                      value={compareInput}
                      aria-invalid={!!compareError}
                      aria-describedby={
                        compareError ? id + "-compare-error" : undefined
                      }
                      onChange={(e) => setCompareInput(e.target.value)}
                      className={`min-h-8 min-w-0 flex-1 border-b border-dashed bg-transparent text-right tabular-nums focus-visible:outline-2 ${
                        compareError
                          ? "border-accent text-accent-dark"
                          : "border-ink-muted text-ink"
                      }`}
                    />
                    {compareTrimmed ? (
                      <button
                        type="button"
                        onClick={() => setCompareInput("")}
                        className="min-h-8 rounded-md bg-studio-fill px-2 text-small text-ink hover:bg-studio-rule focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {presetSuggestions.map((code) => {
                    const active = compareDesignation === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setCompareInput(active ? "" : code)
                        }
                        className={`min-h-8 rounded-md px-2 text-small transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink ${
                          active
                            ? "bg-ink font-medium text-white"
                            : "bg-studio-fill text-ink hover:bg-studio-rule"
                        }`}
                      >
                        NACA {code}
                      </button>
                    );
                  })}
                </div>

                {compareError ? (
                  <p
                    id={id + "-compare-error"}
                    className="m-0 mt-1 text-accent-dark"
                  >
                    {compareError}
                  </p>
                ) : null}
              </div>

              {!custom &&
                cruise &&
                parsed.error?.issues
                  .filter(
                    (i) => i.path[0] === "mach" || i.path[0] === "reynolds"
                  )
                  .map((issue) => (
                    <p key={issue.message} className="text-accent-dark">
                      {issue.message}
                    </p>
                  ))}

              {request && (
                <>
                  {(request.reynolds < 1e3 || request.reynolds > 1e8) && (
                    <p className="text-accent-dark">
                      This Reynolds number is outside most training cases. Check
                      these estimates independently.
                    </p>
                  )}
                  {query.isPending && (
                    <p role="status">Calculating section coefficients…</p>
                  )}
                  {query.isError && (
                    <p role="alert" className="text-accent-dark">
                      The section calculation failed. Check the section and flow
                      conditions.{" "}
                      <button
                        type="button"
                        className="underline"
                        onClick={() => void query.refetch()}
                      >
                        Retry
                      </button>
                    </p>
                  )}
                  {compareRequest && compareQuery.isPending && (
                    <p role="status" className="text-ink-muted">
                      Calculating comparison NACA {compareRequest.designation}…
                    </p>
                  )}
                  {compareRequest && compareQuery.isError && (
                    <p role="alert" className="text-accent-dark">
                      Comparison calculation failed for NACA{" "}
                      {compareRequest.designation}.{" "}
                      <button
                        type="button"
                        className="underline"
                        onClick={() => void compareQuery.refetch()}
                      >
                        Retry comparison
                      </button>
                    </p>
                  )}
                  {query.isSuccess && (
                    <Readout
                      key={JSON.stringify(request)}
                      points={query.data}
                      designation={request.designation}
                      comparePoints={
                        compareQuery.isSuccess ? compareQuery.data : null
                      }
                      compareDesignation={
                        compareQuery.isSuccess ? compareDesignation : null
                      }
                      id={id}
                    />
                  )}
                </>
              )}
            </>
          )}
          <details className="mt-2 text-ink-muted">
            <summary className="cursor-pointer py-1">
              NeuralFoil {NEURALFOIL_VERSION} · MIT license
            </summary>
            <p className="whitespace-pre-wrap break-words">{license}</p>
          </details>
        </>
      )}
    </details>
  );
}

interface SummaryRow {
  metric: string;
  primary: string;
  primarySub?: string;
  primaryWarn?: boolean;
  compare?: string;
  compareSub?: string;
  compareWarn?: boolean;
  delta?: string;
}

const summaryColumn = createColumnHelper<SummaryRow>();

function PolarSummaryTable({
  primaryDesignation,
  primary,
  compareDesignation,
  compare,
}: {
  primaryDesignation: string;
  primary: SectionPolarSummary;
  compareDesignation?: string | null;
  compare?: SectionPolarSummary | null;
}) {
  const hasCompare = !!(compare && compareDesignation);

  const rows = useMemo<SummaryRow[]>(() => {
    const formatStall = (summary: SectionPolarSummary) =>
      `${summary.alphaStallDeg.toFixed(1)}°${summary.stallAtBoundary ? " (edge)" : ""}`;
    const formatZeroLift = (summary: SectionPolarSummary) => {
      if (summary.alphaZeroLiftDeg === null) return "—";
      const val =
        Math.abs(summary.alphaZeroLiftDeg) < 0.005
          ? 0
          : summary.alphaZeroLiftDeg;
      return `${val.toFixed(2)}°`;
    };

    let zeroLiftDelta: string | undefined;
    if (compare) {
      zeroLiftDelta =
        primary.alphaZeroLiftDeg !== null && compare.alphaZeroLiftDeg !== null
          ? formatDelta(
              compare.alphaZeroLiftDeg - primary.alphaZeroLiftDeg,
              2,
              "°"
            )
          : "—";
    }

    return [
      {
        metric: "CL max",
        primary: primary.clMax.toFixed(3),
        compare: compare ? compare.clMax.toFixed(3) : undefined,
        delta: compare
          ? formatDelta(compare.clMax - primary.clMax, 3)
          : undefined,
      },
      {
        metric: "Stall angle",
        primary: formatStall(primary),
        compare: compare ? formatStall(compare) : undefined,
        delta: compare
          ? formatDelta(compare.alphaStallDeg - primary.alphaStallDeg, 1, "°")
          : undefined,
      },
      {
        metric: "Zero-lift angle",
        primary: formatZeroLift(primary),
        compare: compare ? formatZeroLift(compare) : undefined,
        delta: zeroLiftDelta,
      },
      {
        metric: "Min CD",
        primary: primary.cdMin.toFixed(5),
        compare: compare ? compare.cdMin.toFixed(5) : undefined,
        delta: compare
          ? formatDelta(compare.cdMin - primary.cdMin, 5)
          : undefined,
      },
      {
        metric: "Max L/D",
        primary: primary.maxLd.toFixed(1),
        primarySub: `at ${primary.alphaMaxLdDeg.toFixed(1)}°`,
        compare: compare ? compare.maxLd.toFixed(1) : undefined,
        compareSub: compare ? `at ${compare.alphaMaxLdDeg.toFixed(1)}°` : undefined,
        delta: compare
          ? formatDelta(compare.maxLd - primary.maxLd, 1)
          : undefined,
      },
      {
        metric: "Min confidence",
        primary: primary.minConfidence.toFixed(3),
        primaryWarn: primary.minConfidence < LOW_CONFIDENCE_THRESHOLD,
        compare: compare ? compare.minConfidence.toFixed(3) : undefined,
        compareWarn: compare
          ? compare.minConfidence < LOW_CONFIDENCE_THRESHOLD
          : false,
        delta: compare
          ? formatDelta(compare.minConfidence - primary.minConfidence, 3)
          : undefined,
      },
    ];
  }, [primary, compare]);

  const columns = useMemo(
    () => [
      summaryColumn.accessor("metric", {
        header: "Metric",
      }),
      summaryColumn.accessor("primary", {
        header: `NACA ${primaryDesignation}`,
        cell: ({ row, getValue }) => (
          <>
            <span
              className={
                row.original.primaryWarn
                  ? "font-medium text-accent-dark"
                  : undefined
              }
            >
              {getValue()}
            </span>
            {row.original.primarySub ? (
              <div className="text-ink-muted">{row.original.primarySub}</div>
            ) : null}
          </>
        ),
      }),
      ...(hasCompare
        ? [
            summaryColumn.accessor("compare", {
              header: `NACA ${compareDesignation}`,
              cell: ({ row, getValue }) => (
                <>
                  <span
                    className={
                      row.original.compareWarn
                        ? "font-medium text-accent-dark"
                        : undefined
                    }
                  >
                    {getValue()}
                  </span>
                  {row.original.compareSub ? (
                    <div className="text-ink-muted">
                      {row.original.compareSub}
                    </div>
                  ) : null}
                </>
              ),
            }),
            summaryColumn.accessor("delta", {
              header: "Delta",
              cell: ({ getValue }) => (
                <span className="text-ink-muted">{getValue()}</span>
              ),
            }),
          ]
        : []),
    ],
    [compareDesignation, hasCompare, primaryDesignation]
  );

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="mt-3 overflow-x-auto rounded-md bg-studio-panel">
      <table
        aria-label={
          hasCompare
            ? `Polar comparison between NACA ${primaryDesignation} and NACA ${compareDesignation}`
            : `Polar summary for NACA ${primaryDesignation}`
        }
        className="w-full border-collapse text-right text-small tabular-nums [&_td:first-child]:text-left [&_th:first-child]:text-left"
      >
        <thead className="text-ink-muted">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th
                  key={header.id}
                  className="px-1.5 py-2 align-bottom font-medium first:pl-1 last:pr-1"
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
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id} className="border-t border-studio-fill">
              {row.getVisibleCells().map((cell) => (
                <td
                  key={cell.id}
                  className="px-1.5 py-1.5 align-top first:pl-1 last:pr-1"
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {hasCompare ? (
        <p className="m-0 border-t border-studio-fill px-1.5 py-1.5 text-small text-ink-muted">
          Delta shows NACA {compareDesignation} minus NACA {primaryDesignation}.
        </p>
      ) : null}
    </div>
  );
}

function Readout({
  points,
  designation,
  comparePoints,
  compareDesignation,
  id,
}: {
  points: SectionPoint[];
  designation: string;
  comparePoints?: SectionPoint[] | null;
  compareDesignation?: string | null;
  id: string;
}) {
  const [index, setIndex] = useState(0);
  const safeIndex = Math.max(0, Math.min(points.length - 1, index));
  const sample = points[safeIndex];
  const summary = useMemo(() => summarizeSectionPolar(points), [points]);
  const compareSummary = useMemo(
    () => (comparePoints ? summarizeSectionPolar(comparePoints) : null),
    [comparePoints]
  );

  const showSummaryTable = summary !== null && (points.length > 1 || !!compareSummary);
  const hasLowConfidence =
    (summary !== null && summary.lowConfidenceCount > 0) ||
    (compareSummary !== null && compareSummary.lowConfidenceCount > 0);

  return (
    <div className="mt-3">
      {points.length > 1 && (
        <SectionCurve
          points={points}
          designation={designation}
          comparePoints={comparePoints}
          compareDesignation={compareDesignation}
          index={safeIndex}
          onChange={setIndex}
        />
      )}

      {hasLowConfidence && summary ? (
        <p
          role="status"
          className="my-2 rounded-md bg-accent-wash px-3 py-2 text-small text-accent-dark"
        >
          Model confidence drops below {LOW_CONFIDENCE_THRESHOLD.toFixed(2)} at{" "}
          {summary.lowConfidenceCount} of {points.length} sampled{" "}
          {points.length === 1 ? "angle" : "angles"} for NACA {designation}
          {compareSummary && compareDesignation && compareSummary.lowConfidenceCount > 0
            ? ` (and ${compareSummary.lowConfidenceCount} for NACA ${compareDesignation})`
            : ""}
          . Confidence is {summary.confidenceAtStall.toFixed(2)} at peak CL and{" "}
          {summary.confidenceAtMaxLd.toFixed(2)} at max L/D; verify stall
          predictions independently.
        </p>
      ) : null}

      {points.length > 1 && summary?.stallAtBoundary ? (
        <p className="my-2 text-small text-ink-muted">
          Peak CL sits at an edge of the sweep ({summary.alphaStallDeg.toFixed(1)}°).
          Widen the angle range to bracket stall.
        </p>
      ) : null}

      {showSummaryTable && summary ? (
        <PolarSummaryTable
          primaryDesignation={designation}
          primary={summary}
          compareDesignation={compareDesignation}
          compare={compareSummary}
        />
      ) : null}

      <dl className="m-0 mt-3 grid gap-x-6 gap-y-1 [grid-template-columns:repeat(auto-fit,minmax(min(100%,244px),1fr))]">
        {(Object.keys(outputs) as (keyof typeof outputs)[]).map((key) => {
          const [label, body] = outputs[key];
          const value =
            key === "upperTransition" || key === "lowerTransition"
              ? (sample[key] * 100).toFixed(1) + "%"
              : sample[key].toFixed(key === "cd" ? 5 : 4);
          const warn =
            key === "confidence" &&
            sample.confidence < LOW_CONFIDENCE_THRESHOLD;
          return (
            <div
              className="flex items-center justify-between gap-2 px-2 py-1 shadow-carried"
              key={key}
            >
              <dt className="flex items-center gap-1">
                {label}
                <Hint inputId={id + key} spec={{ label, body, cite: source }} />
              </dt>
              <dd
                className={`m-0 font-medium tabular-nums ${warn ? "text-accent-dark" : ""}`}
              >
                {value}
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="mb-0 mt-2 text-ink-muted">
        Lower confidence flags sensitive or unfamiliar conditions. Verify
        estimates near stall independently.
      </p>
    </div>
  );
}
