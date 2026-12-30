import { useMemo, useState } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { getCalculationClient } from "../../api/client";
import {
  compareDesignationSchema,
  NEURALFOIL_VERSION,
  sectionAnalysisSchema,
  type SectionPoint,
} from "../../api/neuralfoil";
import { AirfoilProfileSvg } from "../../components/airfoils/AirfoilProfileSvg";
import { SectionCurve } from "../../components/airfoils/SectionCurve";
import { CHOICE_OPTION, CHOICE_TRACK } from "../../components/choiceOption";
import { airfoilName, airfoilSection, isAirfoil } from "../../domain/airfoil";
import {
  AIRFOIL,
  AIRFOIL_KEY,
  selectedAirfoil,
  UAV_AIRFOIL_PRESETS,
  wingReynolds,
} from "../model/airfoil";
import { geometryOf, THICKNESS } from "../model/designFields";
import { clearChoice, toText, writeChoices } from "../model/fields";
import { useStudy } from "../state/StudyProvider";
import { EstimateNote, useEstimate } from "../ui/Estimate";
import { PanelSection, StepFrame } from "../ui/StepFrame";

const SWEEP_START_DEG = -6;
const SWEEP_END_DEG = 18;
const DEFAULT_NCRIT = "9";
const REFERENCE_RE = 500_000;

type FlowStation = "macRe" | "rootRe" | "tipRe" | "reference" | "custom";

const formatRe = (re: number) =>
  re >= 1e6 ? `${(re / 1e6).toFixed(2)}M` : `${Math.round(re / 1000)}k`;

const formatAngle = (deg: number) => `${Number(deg.toPrecision(4))}°`;

export function AirfoilStep() {
  const { study, starts, update } = useStudy();
  const { draft } = study;
  const geometry = useMemo(() => geometryOf(draft), [draft]);
  const drawn = useMemo(() => geometryOf(starts.preview), [starts]);
  const current = selectedAirfoil(draft);
  const { start, confirm } = useEstimate(AIRFOIL);
  const reynolds = wingReynolds(draft, geometry);

  const [selectedStation, setStation] = useState<FlowStation | null>(null);
  const station = selectedStation ?? (reynolds ? "macRe" : "reference");
  const [manualRe, setManualRe] = useState("");
  const [manualMach, setManualMach] = useState("0");
  const [nCrit, setNCrit] = useState(DEFAULT_NCRIT);
  const [compareInput, setCompareInput] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(14);

  const write = (changes: Record<string, string>) =>
    update((prev) => ({ ...prev, draft: writeChoices(prev.draft, changes) }));

  const { section } = current;
  const wingThickness = geometry.thickness ?? drawn.thickness;
  const thicknessPct = wingThickness !== null ? wingThickness * 100 : null;
  const sectionTcPct = section
    ? Math.round(section.thicknessToChord * 1000) / 10
    : null;
  const thicknessDiffers =
    sectionTcPct !== null &&
    thicknessPct !== null &&
    Math.abs(sectionTcPct - thicknessPct) > 0.2;

  const compareTrimmed = compareInput.trim();
  const compareParsed = compareTrimmed
    ? compareDesignationSchema.safeParse(compareTrimmed)
    : null;
  const compareDesignation =
    compareParsed?.success && compareParsed.data !== section?.designation
      ? compareParsed.data
      : null;
  const compareSection = useMemo(
    () =>
      compareDesignation && isAirfoil(compareDesignation)
        ? airfoilSection(compareDesignation)
        : null,
    [compareDesignation]
  );
  const compareError =
    compareTrimmed && !compareParsed?.success
      ? (compareParsed?.error.issues[0]?.message ??
        "Choose Clark Y or a NACA 4- or 5-digit section.")
      : compareParsed?.success && compareParsed.data === section?.designation
        ? "Choose a different section to compare."
        : null;

  const customFlow = station === "custom";
  const referenceFlow = station === "reference";
  const parsedRequest = useMemo(() => {
    if (!current.isConfirmed || !section) return null;
    let flowRe: number | string | undefined;
    let flowMach: number | string | undefined;
    if (station === "custom") {
      flowRe = manualRe;
      flowMach = manualMach;
    } else if (station === "reference") {
      flowRe = REFERENCE_RE;
      flowMach = 0;
    } else {
      flowRe = reynolds?.[station];
      flowMach = reynolds?.mach;
    }
    const result = sectionAnalysisSchema.safeParse({
      designation: section.designation,
      reynolds: flowRe,
      mach: flowMach,
      nCrit,
      thickness: geometry.thickness ?? undefined,
      alphaDeg: SWEEP_START_DEG,
      endDeg: SWEEP_END_DEG,
    });
    return result.success ? result.data : null;
  }, [
    current.isConfirmed,
    section,
    manualRe,
    manualMach,
    reynolds,
    station,
    nCrit,
    geometry.thickness,
  ]);

  const compareRequest = useMemo(
    () =>
      parsedRequest && compareDesignation
        ? {
            ...parsedRequest,
            designation: compareDesignation,
            thickness: undefined,
          }
        : null,
    [parsedRequest, compareDesignation]
  );

  const primaryQuery = useQuery({
    queryKey: ["section-analysis", NEURALFOIL_VERSION, parsedRequest],
    queryFn: parsedRequest
      ? () => getCalculationClient().sectionAnalysis(parsedRequest)
      : skipToken,
    networkMode: "always",
    retry: false,
    staleTime: Infinity,
  });

  const compareQuery = useQuery({
    queryKey: ["section-analysis", NEURALFOIL_VERSION, compareRequest],
    queryFn: compareRequest
      ? () => getCalculationClient().sectionAnalysis(compareRequest)
      : skipToken,
    networkMode: "always",
    retry: false,
    staleTime: Infinity,
  });

  const points: SectionPoint[] | null = primaryQuery.data ?? null;
  const comparePoints: SectionPoint[] | null = compareQuery.data ?? null;
  const safeIndex = points
    ? Math.max(0, Math.min(points.length - 1, selectedIndex))
    : 0;
  const sample = points ? points[safeIndex] : null;
  const compareSample =
    comparePoints && comparePoints.length > 0
      ? comparePoints[Math.min(safeIndex, comparePoints.length - 1)]
      : null;

  const title = section
    ? `${section.name}${current.isConfirmed ? "" : " (not confirmed)"}`
    : "Airfoil";

  return (
    <StepFrame
      step="airfoil"
      title={title}
      summary={[
        {
          label: "Wing section",
          value: section ? (current.isConfirmed ? section.name : null) : null,
        },
        {
          label: "Own thickness",
          value: section
            ? `${toText(section.thicknessToChord * 100, 1)}% at ${toText(section.maxThicknessPosition * 100, 0)}% c`
            : null,
        },
        {
          label: "Zero-lift angle",
          value: section
            ? `${toText(section.theory.zeroLiftAlphaDeg, 2)}°`
            : null,
        },
        {
          label: "Pitching moment Cm,c/4",
          value: section
            ? toText(section.theory.momentCoefficientQuarterChord, 3)
            : null,
        },
      ]}
      rail={
        <>
          <PanelSection
            title="Wing airfoil"
            hint={{
              label: "Wing airfoil",
              body: "Choose Clark Y or enter any NACA 4- or 5-digit designation. When the wing thickness entry differs from the section's own thickness, thickness is scaled while keeping the camber line.",
              cite: "UIUC Airfoil Coordinates Database; NACA Reports 460 and 610; Gudmundsson Ch. 8",
              estimate: start?.basis,
            }}
          >
            <div className="flex flex-wrap gap-1.5">
              {UAV_AIRFOIL_PRESETS.map((preset) => {
                const active =
                  current.isConfirmed &&
                  current.designation === preset.designation;
                const suggested =
                  !current.isConfirmed &&
                  (start?.value === preset.designation ||
                    current.designation === preset.designation);
                const plain = suggested
                  ? "bg-attention-wash text-ink hover:bg-studio-rule"
                  : "bg-studio-fill text-ink hover:bg-studio-rule";
                return (
                  <button
                    key={preset.designation}
                    type="button"
                    title={preset.note}
                    aria-pressed={active}
                    onClick={() => write({ [AIRFOIL_KEY]: preset.designation })}
                    className={`rounded-md px-2 py-1 text-small transition-colors ${
                      active ? "bg-ink font-medium text-white" : plain
                    }`}
                  >
                    {airfoilName(preset.designation).replace(/^NACA /, "")}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center gap-2">
              <label
                htmlFor="airfoil-step-input"
                className="text-small text-ink-muted"
              >
                Name or NACA number
              </label>
              <input
                id="airfoil-step-input"
                value={draft.choices[AIRFOIL_KEY] ?? ""}
                placeholder={start ? airfoilName(start.value) : "Clark Y"}
                onChange={(event) => {
                  const next = event.target.value;
                  if (next.trim()) write({ [AIRFOIL_KEY]: next });
                  else
                    update((prev) => ({
                      ...prev,
                      draft: clearChoice(prev.draft, AIRFOIL_KEY),
                    }));
                }}
                className="min-w-0 flex-1 border-b border-dashed border-ink-faint bg-transparent pb-0.5 text-copy text-ink outline-none focus:border-ink"
              />
            </div>

            {start || draft.provisional.includes(AIRFOIL_KEY) ? (
              <EstimateNote
                label={AIRFOIL.label}
                onConfirm={confirm}
              />
            ) : null}

            {current.error ? (
              <p className="mb-0 mt-1.5 text-small text-accent-dark">
                {current.error}
              </p>
            ) : null}

            {thicknessDiffers && sectionTcPct !== null ? (
              <button
                type="button"
                onClick={() =>
                  write({ [THICKNESS.id]: toText(sectionTcPct, 1) })
                }
                className="mt-2.5 w-full rounded-md bg-studio-fill px-2.5 py-1.5 text-small font-medium text-ink hover:bg-studio-rule"
              >
                Set wing thickness to {toText(sectionTcPct, 1)}%
              </button>
            ) : null}
          </PanelSection>

          <PanelSection title="Compare airfoil">
            <div className="flex flex-wrap gap-1.5">
              {UAV_AIRFOIL_PRESETS.filter(
                (preset) => preset.designation !== section?.designation
              ).map((preset) => {
                const selected = compareDesignation === preset.designation;
                return (
                  <button
                    key={preset.designation}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      setCompareInput(selected ? "" : preset.designation)
                    }
                    className={`rounded-md px-2 py-1 text-small transition-colors ${
                      selected
                        ? "bg-ink font-medium text-white"
                        : "bg-studio-fill text-ink hover:bg-studio-rule"
                    }`}
                  >
                    {airfoilName(preset.designation).replace(/^NACA /, "")}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <label
                htmlFor="airfoil-compare-input"
                className="text-small text-ink-muted"
              >
                Compare
              </label>
              <input
                id="airfoil-compare-input"
                value={compareInput}
                placeholder="e.g. 23012 or 4412"
                onChange={(event) => setCompareInput(event.target.value)}
                className="min-w-0 flex-1 border-b border-dashed border-ink-faint bg-transparent pb-0.5 text-copy text-ink outline-none focus:border-ink"
              />
              {compareInput ? (
                <button
                  type="button"
                  onClick={() => setCompareInput("")}
                  className="text-small text-ink-muted underline"
                >
                  Clear
                </button>
              ) : null}
            </div>
            {compareError ? (
              <p className="mb-0 mt-1 text-small text-accent-dark">
                {compareError}
              </p>
            ) : null}
          </PanelSection>

          <PanelSection
            title="Flow conditions"
            hint={{
              label: "Flow conditions",
              body: "Choose cruise flow at a wing station, a reference case at Re 500,000 and Mach 0, or manual flow. Reference flow is for comparing sections and does not change your study.",
              cite: `Peter Sharpe, NeuralFoil ${NEURALFOIL_VERSION}`,
            }}
          >
            <div
              role="group"
              aria-label="Flow station"
              className={`flex flex-wrap gap-1 rounded-md p-1 ${CHOICE_TRACK}`}
            >
              {(
                [
                  ["rootRe", "Root"],
                  ["macRe", "MAC"],
                  ["tipRe", "Tip"],
                  ["reference", "Reference"],
                  ["custom", "Manual"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={station === key}
                  onClick={() => setStation(key)}
                  className={`min-h-8 flex-1 rounded-md px-2 text-small transition-colors ${CHOICE_OPTION}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {customFlow ? (
              <div className="mt-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="airfoil-manual-re"
                    className="text-small text-ink-muted"
                  >
                    Reynolds number
                  </label>
                  <input
                    id="airfoil-manual-re"
                    value={manualRe}
                    placeholder="e.g. 500000"
                    onChange={(event) => setManualRe(event.target.value)}
                    className="w-28 border-b border-dashed border-ink-faint bg-transparent pb-0.5 text-right text-copy text-ink tabular-nums outline-none focus:border-ink"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="airfoil-manual-mach"
                    className="text-small text-ink-muted"
                  >
                    Mach number
                  </label>
                  <input
                    id="airfoil-manual-mach"
                    value={manualMach}
                    onChange={(event) => setManualMach(event.target.value)}
                    className="w-28 border-b border-dashed border-ink-faint bg-transparent pb-0.5 text-right text-copy text-ink tabular-nums outline-none focus:border-ink"
                  />
                </div>
              </div>
            ) : referenceFlow ? null : reynolds ? (
              <dl className="m-0 mt-2.5 flex flex-col gap-1 text-small">
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Root / MAC / Tip</dt>
                  <dd className="m-0 text-ink tabular-nums">
                    {formatRe(reynolds.rootRe)} / {formatRe(reynolds.macRe)} /{" "}
                    {formatRe(reynolds.tipRe)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Cruise Mach</dt>
                  <dd className="m-0 text-ink tabular-nums">
                    {reynolds.mach.toFixed(3)}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="mb-0 mt-2 text-small text-accent-dark">
                Confirm wing dimensions in{" "}
                <Link className="underline" to={`/drones/${study.id}/design`}>
                  Design
                </Link>
                , cruise speed in{" "}
                <Link className="underline" to={`/drones/${study.id}/sizing`}>
                  Sizing
                </Link>
                , and altitude in{" "}
                <Link className="underline" to={`/drones/${study.id}/altitude`}>
                  Altitude
                </Link>
                , or switch to Manual.
              </p>
            )}

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <label
                htmlFor="airfoil-ncrit"
                className="text-small text-ink-muted"
              >
                Transition Ncrit
              </label>
              <input
                id="airfoil-ncrit"
                value={nCrit}
                onChange={(event) => setNCrit(event.target.value)}
                className="w-20 border-b border-dashed border-ink-faint bg-transparent pb-0.5 text-right text-copy text-ink tabular-nums outline-none focus:border-ink"
              />
            </div>

            {reynolds?.lowReWarning && !customFlow ? (
              <p className="mb-0 mt-2 text-small text-ink-muted">
                Tip Reynolds number is below 200k; laminar separation bubbles
                can reduce section CL max compared with full-scale wind-tunnel
                data.
              </p>
            ) : null}
          </PanelSection>
        </>
      }
    >
      {section ? (
        <>
          {/* 1. Airfoil shape */}
          <section
            aria-label="Airfoil shape"
            className="rounded-md bg-white p-5"
          >
            <AirfoilProfileSvg
              section={section}
              wingThickness={wingThickness}
              compareSection={compareSection}
            />
          </section>

          <section
            aria-label="Lift, drag, and pitching moment graphs"
            className="flex flex-col gap-4 rounded-md bg-white p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="m-0 text-lead font-semibold text-ink">
                Lift, drag, and pitching moment
              </h2>
              {parsedRequest ? (
                <span className="text-small text-ink-muted tabular-nums">
                  {referenceFlow ? "Reference flow · " : ""}
                  Re {formatRe(parsedRequest.reynolds)}, Mach{" "}
                  {parsedRequest.mach.toFixed(3)}, Ncrit {parsedRequest.nCrit} ·
                  NeuralFoil {NEURALFOIL_VERSION} ·{" "}
                  {toText(
                    (parsedRequest.thickness ?? section.thicknessToChord) * 100,
                    1
                  )}
                  % thick
                </span>
              ) : null}
            </div>

            {!current.isConfirmed ? (
              <p className="m-0 text-copy text-ink-body">
                Confirm the airfoil in the panel on the right before computing
                lift, drag, and pitching moment curves.
              </p>
            ) : !parsedRequest ? (
              <p className="m-0 text-copy text-ink-body">
                {customFlow
                  ? "Enter a positive Reynolds number, Mach number, and Ncrit in Flow conditions to draw the three graphs."
                  : "Confirm wing dimensions, cruise speed, and cruise altitude, or choose Reference under Flow conditions."}
              </p>
            ) : primaryQuery.isPending ? (
              <p role="status" className="m-0 text-copy text-ink-muted">
                Computing lift, drag, and pitching moment curves for{" "}
                {section.name}…
              </p>
            ) : primaryQuery.isError ? (
              <p role="alert" className="m-0 text-copy text-accent-dark">
                Could not evaluate {section.name} at these flow conditions.
              </p>
            ) : points && sample ? (
              <>
                <div className="grid gap-5 xl:grid-cols-3">
                  <SectionCurve
                    points={points}
                    designation={section.designation}
                    comparePoints={comparePoints}
                    compareDesignation={compareDesignation}
                    index={safeIndex}
                    onChange={setSelectedIndex}
                    fixedMode="lift"
                    hideSlider
                  />
                  <SectionCurve
                    points={points}
                    designation={section.designation}
                    comparePoints={comparePoints}
                    compareDesignation={compareDesignation}
                    index={safeIndex}
                    onChange={setSelectedIndex}
                    fixedMode="drag-angle"
                    hideSlider
                  />
                  <SectionCurve
                    points={points}
                    designation={section.designation}
                    comparePoints={comparePoints}
                    compareDesignation={compareDesignation}
                    index={safeIndex}
                    onChange={setSelectedIndex}
                    fixedMode="moment"
                    hideSlider
                  />
                </div>

                {/* Shared angle-of-attack scrubber and synchronized readout */}
                <div className="border-t border-studio-fill pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-small font-medium text-ink tabular-nums">
                      Angle of attack {formatAngle(sample.alphaDeg)}
                    </span>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-small tabular-nums">
                      <span>
                        <span className="text-ink-muted">CL </span>
                        <strong className="text-ink">
                          {sample.cl.toFixed(3)}
                        </strong>
                        {compareSample ? (
                          <span className="text-ink-muted">
                            {" "}
                            / {compareSample.cl.toFixed(3)}
                          </span>
                        ) : null}
                      </span>
                      <span>
                        <span className="text-ink-muted">CD </span>
                        <strong className="text-ink">
                          {sample.cd.toFixed(4)}
                        </strong>
                        {compareSample ? (
                          <span className="text-ink-muted">
                            {" "}
                            / {compareSample.cd.toFixed(4)}
                          </span>
                        ) : null}
                      </span>
                      <span>
                        <span className="text-ink-muted">L/D </span>
                        <strong className="text-ink">
                          {(sample.cl / sample.cd).toFixed(1)}
                        </strong>
                        {compareSample ? (
                          <span className="text-ink-muted">
                            {" "}
                            / {(compareSample.cl / compareSample.cd).toFixed(1)}
                          </span>
                        ) : null}
                      </span>
                      <span>
                        <span className="text-ink-muted">Cm </span>
                        <strong className="text-ink">
                          {sample.cm.toFixed(4)}
                        </strong>
                        {compareSample ? (
                          <span className="text-ink-muted">
                            {" "}
                            / {compareSample.cm.toFixed(4)}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </div>

                  <div className="mt-1.5 flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Previous angle"
                      disabled={safeIndex <= 0}
                      onClick={() =>
                        setSelectedIndex(Math.max(0, safeIndex - 1))
                      }
                      className="min-h-8 rounded-md bg-studio-fill px-2.5 text-small font-medium text-ink hover:bg-studio-rule disabled:opacity-40"
                    >
                      ←
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={points.length - 1}
                      value={safeIndex}
                      aria-label="Inspect angle of attack across all three graphs"
                      aria-valuetext={formatAngle(sample.alphaDeg)}
                      className="block min-h-8 flex-1 accent-ink"
                      onChange={(event) =>
                        setSelectedIndex(Number(event.target.value))
                      }
                    />
                    <button
                      type="button"
                      aria-label="Next angle"
                      disabled={safeIndex >= points.length - 1}
                      onClick={() =>
                        setSelectedIndex(
                          Math.min(points.length - 1, safeIndex + 1)
                        )
                      }
                      className="min-h-8 rounded-md bg-studio-fill px-2.5 text-small font-medium text-ink hover:bg-studio-rule disabled:opacity-40"
                    >
                      →
                    </button>
                  </div>

                  <p className="m-0 mt-2 text-small text-ink-muted">
                    Negative Cm means nose-down pitching moment.
                  </p>
                </div>
              </>
            ) : null}
          </section>
        </>
      ) : (
        <div className="rounded-md bg-white p-5">
          <p className="m-0 text-copy text-ink-body">
            Enter Clark Y or a valid NACA 4- or 5-digit designation in the panel
            on the right to inspect its shape, code meaning, and aerodynamic
            curves.
          </p>
        </div>
      )}
    </StepFrame>
  );
}
