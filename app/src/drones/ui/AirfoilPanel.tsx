import { Link } from "react-router-dom";

import { SectionAnalysis } from "../../components/airfoils/SectionAnalysis";
import { airfoilName } from "../../domain/airfoil";

import {
  AIRFOIL,
  AIRFOIL_KEY,
  selectedAirfoil,
  UAV_AIRFOIL_PRESETS,
  wingReynolds,
} from "../model/airfoil";
import { THICKNESS, type Geometry } from "../model/designFields";
import { clearChoice, toText, writeChoices } from "../model/fields";
import { sectionLoop, SMOOTH_SECTION } from "../model/section";
import { useStudy } from "../state/StudyProvider";
import { EstimateNote, useEstimate } from "./Estimate";
import { PanelSection } from "./StepFrame";

const formatRe = (re: number) =>
  re >= 1e6 ? `${(re / 1e6).toFixed(2)}M` : `${Math.round(re / 1000)}k`;

/** Places a section on the drawing, which is 240 units to the chord. */
const pathOf = (points: [number, number][]) =>
  points
    .map(
      ([x, y], i) =>
        `${i === 0 ? "M" : "L"}${(10 + x * 240).toFixed(1)},${(44 - y * 240).toFixed(1)}`
    )
    .join(" ");

/** Airfoil of the wing, with its cruise Reynolds numbers, for Design. */
export function AirfoilPanel({ geometry }: { geometry: Geometry }) {
  const { study, update } = useStudy();
  const { draft } = study;
  const thicknessPct =
    geometry.thickness !== null ? geometry.thickness * 100 : null;
  const current = selectedAirfoil(draft);
  const { start, confirm } = useEstimate(AIRFOIL);
  const reynolds = wingReynolds(draft, geometry);

  const write = (changes: Record<string, string>) =>
    update((prev) => ({ ...prev, draft: writeChoices(prev.draft, changes) }));

  const { section } = current;
  const outlinePath = section
    ? `${pathOf(
        sectionLoop(
          section.designation,
          geometry.thickness ?? section.thicknessToChord,
          SMOOTH_SECTION
        )
      )} Z`
    : "";
  const camberPath = section
    ? pathOf(
        section.coordinates.camberX.map((x, i) => [
          x,
          section.coordinates.camberY[i],
        ])
      )
    : "";

  const sectionTcPct = section
    ? Math.round(section.thicknessToChord * 1000) / 10
    : null;
  const thicknessDiffers =
    sectionTcPct !== null &&
    thicknessPct !== null &&
    Math.abs(sectionTcPct - thicknessPct) > 0.2;

  return (
    <PanelSection
      title="Airfoil section"
      hint={{
        label: "Airfoil section",
        body: "The Clark Y, or any NACA 4- or 5-digit section by its number. The drawing is at the section thickness of the wing: a thicker or thinner entry changes the thickness and keeps the camber line. The zero-lift angle and pitching moment come from thin-airfoil theory, measured from the line between the leading and trailing edges. Reflexed sections such as 23112 suit tailless flying wings. The tailplane, foreplane and fin use a symmetric NACA 0012 section (12% thickness).",
        cite: "UIUC Airfoil Coordinates Database, CLARK Y AIRFOIL; NACA Reports 460 and 610; Abbott and von Doenhoff, Theory of Wing Sections",
      }}
    >
      <div className="flex flex-wrap gap-1.5">
        {UAV_AIRFOIL_PRESETS.map((preset) => {
          const active =
            current.isConfirmed && current.designation === preset.designation;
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
        <label htmlFor={AIRFOIL_KEY} className="text-small text-ink-muted">
          Name or NACA number
        </label>
        <input
          id={AIRFOIL_KEY}
          value={draft.choices[AIRFOIL_KEY] ?? ""}
          placeholder={start ? airfoilName(start.value) : "Not set"}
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
          basis={start?.basis}
          onConfirm={confirm}
        />
      ) : null}

      {current.error ? (
        <p className="mb-0 mt-1.5 text-small text-accent-dark">
          {current.error}
        </p>
      ) : null}

      {section ? (
        <>
          <svg
            viewBox="0 0 260 88"
            role="img"
            aria-label={`${section.name} airfoil profile`}
            className="mt-3 block w-full"
          >
            <line
              x1={10}
              x2={250}
              y1={44}
              y2={44}
              stroke="currentColor"
              strokeOpacity={0.15}
              strokeDasharray="3 3"
            />
            <path
              d={outlinePath}
              fill="#14171a"
              fillOpacity={0.08}
              stroke="#14171a"
              strokeWidth={1.5}
            />
            <path
              d={camberPath}
              fill="none"
              stroke="#5a6068"
              strokeWidth={1}
              strokeDasharray="3 2"
            />
          </svg>

          <dl className="m-0 mt-2 flex flex-col gap-1 text-small">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Section</dt>
              <dd className="m-0 font-semibold text-ink">
                {section.name}
                {current.isConfirmed ? "" : ", not confirmed"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Own thickness / position</dt>
              <dd className="m-0 text-ink">
                {toText(section.thicknessToChord * 100, 1)}% at{" "}
                {toText(section.maxThicknessPosition * 100, 0)}% c
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Zero-lift angle</dt>
              <dd className="m-0 text-ink">
                {toText(section.theory.zeroLiftAlphaDeg, 2)}°
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Pitching moment Cm,c/4</dt>
              <dd className="m-0 text-ink">
                {toText(section.theory.momentCoefficientQuarterChord, 3)}
              </dd>
            </div>
          </dl>

          {thicknessDiffers && sectionTcPct !== null ? (
            <button
              type="button"
              onClick={() => write({ [THICKNESS.id]: toText(sectionTcPct, 1) })}
              className="mt-2.5 w-full rounded-md bg-studio-fill px-2.5 py-1.5 text-small font-medium text-ink hover:bg-studio-rule"
            >
              Set wing thickness to {toText(sectionTcPct, 1)}%
            </button>
          ) : null}

          <Link
            to={`/drones/${study.id}/airfoil`}
            className="mt-2 inline-block text-small text-ink underline underline-offset-4"
          >
            Open full airfoil view and graphs
          </Link>
        </>
      ) : null}

      {reynolds ? (
        <div className="mt-3 border-t border-studio-fill pt-2.5">
          <div className="mb-1 text-small font-medium text-ink">
            Cruise Reynolds numbers
          </div>
          <dl className="m-0 flex flex-col gap-1 text-small">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Root / MAC / Tip</dt>
              <dd className="m-0 text-ink">
                {formatRe(reynolds.rootRe)} / {formatRe(reynolds.macRe)} /{" "}
                {formatRe(reynolds.tipRe)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Cruise Mach</dt>
              <dd className="m-0 text-ink">{reynolds.mach.toFixed(3)}</dd>
            </div>
          </dl>
          {reynolds.lowReWarning ? (
            <p className="mb-0 mt-1.5 text-small text-ink-muted">
              Tip Reynolds number is below 200k; thin laminar-bubble effects can
              reduce section CL max compared with full-scale tunnel data.
            </p>
          ) : null}
        </div>
      ) : null}
      <SectionAnalysis
        designation={
          current.isConfirmed ? (section?.designation ?? null) : null
        }
        cruise={reynolds}
        missingCruise={
          <p className="text-accent-dark">
            Confirm the wing dimensions,{" "}
            <Link className="underline" to={`/drones/${study.id}/sizing`}>
              cruise speed
            </Link>{" "}
            and{" "}
            <Link className="underline" to={`/drones/${study.id}/altitude`}>
              launch elevation and cruise heights
            </Link>
            . Altitude limit: 0 to 11,000 m.
          </p>
        }
      />
    </PanelSection>
  );
}
