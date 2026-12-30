import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import {
  ChangeTable,
  signed,
  type ChangeRow,
} from "../../components/optimizer/ChangeTable";
import {
  ParetoChart,
  type ParetoMetric,
  type ParetoPoint,
} from "../../components/optimizer/ParetoChart";
import { SearchEdge } from "../../components/optimizer/SearchEdge";
import { Hint } from "../../components/sheet/Hint";
import { airfoilName } from "../../domain/airfoil";
import { AIRFOIL_KEY, selectedAirfoil } from "../model/airfoil";
import { designFields, geometryOf, SPAN } from "../model/designFields";
import { optionLabel, readChoice, toText, writeChoices } from "../model/fields";
import { MAX_LIFT } from "../model/evidenceFields";
import { HARDWARE } from "../model/hardware";
import { SPAN_LIMIT } from "../model/limitFields";
import { judge, OBJECTIVES, usedObjectives } from "../model/objectives";
import { PIN_LIMIT, saveRevision, togglePin } from "../model/revisions";
import { problemWith } from "../model/requirements";
import type { Candidate } from "../model/search";
import {
  groupProblem,
  HARDWARE_ID,
  METHOD,
  REACH,
  SEARCH_GROUPS,
  SEED,
  variablesOf,
  varies,
} from "../model/searchFields";
import { heldFor } from "../model/hardwareTrial";
import { BUDGET, sameStart, searchKey } from "../model/searchSpec";
import type { Draft } from "../model/study";
import { useStudy } from "../state/StudyProvider";
import { FRICTION } from "../model/sizingFields";
import { useSearch, type SearchRun } from "../state/useSearch";
import { AirframeView } from "../ui/AirframeView";
import { CalculationGate } from "../ui/CalculationGate";
import { CandidateGrid } from "../ui/CandidateGrid";
import { CompareTable, scoreLabel } from "../ui/CompareTable";
import { ChoiceRows } from "../ui/ChoiceRows";
import { Button, ButtonLink, Notice } from "../ui/controls";
import { EntryRow } from "../ui/EntryRow";
import { StepFrame } from "../ui/StepFrame";
import { Unavailable } from "../ui/Unavailable";

const METRICS: readonly ParetoMetric[] = OBJECTIVES.map((objective) => ({
  id: objective.id,
  label: objective.quantity,
  unit: objective.unit,
  better: objective.better,
  decimals: objective.decimals,
}));

const metricsOf = (values: number[]): Record<string, number> =>
  Object.fromEntries(OBJECTIVES.map(({ id }, at) => [id, values[at]]));

const decimalsIn = (text: string) => text.split(".")[1]?.length ?? 0;

/** Every entry a candidate would change, beside the current one. */
function changeRows(draft: Draft, choices: Candidate["choices"]): ChangeRow[] {
  const fields = [...designFields(draft), FRICTION, MAX_LIFT];
  return Object.entries(choices).flatMap(([id, next]): ChangeRow[] => {
    const current = draft.choices[id];
    if (current === next) return [];
    if (id === AIRFOIL_KEY)
      return [
        {
          id,
          label: "Airfoil",
          current: airfoilName(selectedAirfoil(draft).designation),
          next: airfoilName(next),
          change: null,
        },
      ];
    if (id === HARDWARE_ID) {
      const name = (kit: string) =>
        HARDWARE.find((item) => item.id === kit)?.name ?? kit;
      return [
        {
          id,
          label: "Power system",
          current: name(current),
          next: name(next),
          change: null,
        },
      ];
    }
    const field = fields.find((item) => item.id === id);
    if (field?.kind !== "number") return [];
    const finest = Math.max(3, decimalsIn(current));
    const texts = [current, next].map((text) => toText(Number(text), finest));
    const digits = Math.max(...texts.map(decimalsIn));
    const show = (value: number) =>
      `${toText(value, digits)}${field.unit ? ` ${field.unit}` : ""}`;
    return [
      {
        id,
        label: field.label,
        current: show(Number(current)),
        next: show(Number(next)),
        change: signed(Number(next) - Number(current), digits, field.unit),
      },
    ];
  });
}

/** One find beside the design the search started from, and what to do with it. */
function CandidateDetail({
  run,
  candidate,
  stale,
}: {
  run: SearchRun;
  candidate: Candidate;
  stale: boolean;
}) {
  const { study, update } = useStudy();
  const { draft } = run.spec;
  const design = writeChoices(draft, candidate.choices);
  const held = heldFor(draft, candidate.choices);
  const geometry = geometryOf(design);
  const full = study.pins.length >= PIN_LIMIT;

  return (
    <section
      aria-label={`Design ${candidate.index}`}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-[16px] font-semibold text-ink">
          Design {candidate.index}
        </h2>
        <div className="flex flex-wrap gap-3">
          <Button
            go
            disabled={stale}
            onClick={() =>
              update((current) => ({
                ...current,
                draft: writeChoices(current.draft, candidate.choices),
              }))
            }
          >
            Apply design {candidate.index}
          </Button>
          <Button
            disabled={stale || full}
            onClick={async () => {
              const apply = await saveRevision(design);
              update((current) => {
                const kept = apply(current);
                const { id } = kept.revisions[kept.revisions.length - 1];
                return kept.revisions.length > current.revisions.length
                  ? togglePin(id)(kept)
                  : kept;
              });
            }}
          >
            Keep and pin
          </Button>
        </div>
      </div>
      {full ? (
        <p className="m-0 text-copy text-ink-muted">
          All {PIN_LIMIT} pins are in use.
        </p>
      ) : null}
      {geometry.thickness === null ? null : (
        <AirframeView
          geometry={geometry}
          thickness={geometry.thickness}
          parent={geometryOf(draft)}
        />
      )}
      <CompareTable
        draft={draft}
        rows={[
          {
            id: "start",
            label: "Current design",
            judged: judge(draft),
            score: 1,
          },
          {
            id: "found",
            label: `Design ${candidate.index}`,
            judged: judge(held),
            score: candidate.score,
          },
        ]}
      />
      {candidate.choices[HARDWARE_ID] &&
      candidate.choices[HARDWARE_ID] !== draft.choices[HARDWARE_ID] ? (
        <p className="m-0 text-copy text-ink-body">
          This kit needs its{" "}
          <Link
            className="text-ink underline"
            to={`/drones/${study.id}/equipment`}
          >
            mounting positions
          </Link>{" "}
          confirmed.
        </p>
      ) : null}
      <SearchEdge
        ranges={variablesOf(draft)
          .filter(({ options }) => !options)
          .map(({ id, label, low, high }) => ({
            label,
            value: Number(candidate.choices[id]),
            low,
            high,
            realLimit:
              id === SPAN.id && high === Number(draft.choices[SPAN_LIMIT.id])
                ? "high"
                : undefined,
          }))}
      />
      <div className="studio-panel overflow-hidden">
        <ChangeTable
          rows={changeRows(draft, candidate.choices)}
          nextLabel={`Design ${candidate.index}`}
        />
      </div>
    </section>
  );
}

/** The best find of each method, started from the same design. */
function MethodComparison({ runs }: { runs: SearchRun[] }) {
  const { draft } = runs[0].spec;
  return (
    <section aria-labelledby="methods">
      <h3 id="methods" className="m-0 mb-2 text-copy text-ink">
        Best of each method
      </h3>
      <CompareTable
        draft={draft}
        rows={runs.flatMap(({ spec, state }) => {
          const best = state?.best[0];
          if (!best) return [];
          const method = readChoice(spec.draft, METHOD);
          return [
            {
              id: method ?? "",
              label: `${optionLabel(METHOD, method)}, no. ${best.index}`,
              judged: judge(heldFor(spec.draft, best.choices)),
              score: best.score,
            },
          ];
        })}
      />
    </section>
  );
}

/** The parts of the design the search may change. */
function GroupChoices() {
  const { study, update } = useStudy();
  const { draft } = study;
  return (
    <fieldset className="m-0 border-0 px-5 py-2.5">
      <legend className="float-left mb-2 flex w-full items-center gap-2 p-0 text-copy font-medium text-ink">
        What to vary
        <Hint
          inputId="search-groups"
          spec={{
            label: "What to vary",
            body: "Locked entries stay as they are. Another airfoil also changes section thickness, friction and maximum lift, by the difference NeuralFoil finds from the current section.",
            cite: "Raymer, Aircraft Design, 6th ed., Eq. 12.15, maximum lift",
          }}
        />
      </legend>
      {SEARCH_GROUPS.map((group) => {
        const problem = groupProblem(draft, group);
        const on = varies(draft, group);
        return (
          <div key={group.id} className="clear-both py-1 text-copy text-ink">
            <label className="flex cursor-pointer items-center gap-2.5 has-[:disabled]:cursor-not-allowed has-[:disabled]:text-ink-muted">
              <input
                type="checkbox"
                checked={on}
                disabled={problem !== null}
                onChange={() =>
                  update((current) => ({
                    ...current,
                    draft: writeChoices(current.draft, {
                      [group.id]: on ? "off" : "on",
                    }),
                  }))
                }
                className="accent-ink"
              />
              {group.label}
            </label>
            {problem ? (
              <Link
                className="ml-[23px] text-small text-ink-body underline"
                to={`/drones/${study.id}/${problem.step}`}
              >
                {problem.reason}
              </Link>
            ) : null}
          </div>
        );
      })}
    </fieldset>
  );
}

export function SearchStep() {
  const { study } = useStudy();
  const { draft } = study;
  const search = useSearch();
  const { run, other, status } = search;
  const [selected, setSelected] = useState<number | null>(null);

  const used = usedObjectives(draft);
  const defaultX = used[0]?.id ?? OBJECTIVES[0].id;
  const defaultY =
    used[1]?.id ??
    OBJECTIVES.find((o) => o.id !== defaultX)?.id ??
    OBJECTIVES[1].id;
  const [xAxisOverride, setXAxisOverride] = useState<string | null>(null);
  const [yAxisOverride, setYAxisOverride] = useState<string | null>(null);
  const xMetricId = xAxisOverride ?? defaultX;
  const yMetricId = yAxisOverride ?? defaultY;

  const ready = judge(draft);
  const variables = variablesOf(draft);
  const entriesOpen = [METHOD, REACH, SEED].some((field) =>
    problemWith(draft, field)
  );
  const canStart =
    ready.values !== null &&
    used.length > 0 &&
    variables.length > 0 &&
    !entriesOpen;
  const stale = run !== null && run.key !== searchKey(draft);
  const state = run?.state ?? null;

  const chosen = state?.feasible.find(({ index }) => index === selected);
  const points = useMemo<ParetoPoint[]>(
    () =>
      (state?.feasible ?? []).map(({ index, choices, values }) => ({
        id: String(index),
        label: `Design ${index}`,
        metrics: metricsOf(values),
        summary: choices[AIRFOIL_KEY] && `NACA ${choices[AIRFOIL_KEY]}`,
      })),
    [state]
  );
  const choose = (index: number) => {
    search.pause();
    setSelected(index);
  };

  const refusals = Object.entries(state?.refused ?? {}).sort(
    ([, a], [, b]) => b - a
  );
  const busy = status === "running" || status === "paused";

  let waiting: ReactNode = null;
  if (!ready.values && ready.result.status !== "ok")
    waiting = <CalculationGate result={ready.result} />;
  else if (used.length === 0)
    waiting = (
      <Unavailable>
        <p className="m-0 mb-4">A search needs something to aim for.</p>
        <ButtonLink to={`/drones/${study.id}/objectives`}>
          Set a priority
        </ButtonLink>
      </Unavailable>
    );
  else if (entriesOpen)
    waiting = <Unavailable>Fill in the search entries.</Unavailable>;
  else if (variables.length === 0)
    waiting = (
      <Unavailable>
        <p className="m-0 mb-4">Nothing is left to vary.</p>
        <ButtonLink to={`/drones/${study.id}/design`}>Unlock one</ButtonLink>
      </Unavailable>
    );

  const best = state?.best[0];
  let title = "Search";
  if (status === "running") title = "Searching…";
  else if (best)
    title =
      best.score > 1 ? "A better design was found" : "No better design found";
  else if (status === "done") title = "No design passes every check";

  return (
    <StepFrame
      step="search"
      title={title}
      summary={[
        {
          label: "Designs tried",
          value: state && `${state.tried} of ${run?.spec.budget}`,
        },
        { label: "Passed every check", value: state && `${state.ranked}` },
        { label: "Best so far", value: best ? scoreLabel(best.score) : null },
      ]}
      rail={
        <>
          <GroupChoices />
          <ChoiceRows field={METHOD} />
          <EntryRow field={REACH} />
          <EntryRow field={SEED} />
          {variables.length ? (
            <dl className="m-0 mt-2 border-t border-studio-fill px-5 py-3 text-copy">
              {variables.map(({ id, label, unit, low, high, options }) => (
                <div
                  key={id}
                  className="flex justify-between gap-3 py-1.5 text-ink-body"
                >
                  <dt>{label}</dt>
                  <dd className="m-0 whitespace-nowrap text-ink">
                    {options
                      ? `${options.length} options`
                      : `${toText(low, 2)} to ${toText(high, 2)} ${unit}`}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </>
      }
    >
      {waiting && !run ? (
        waiting
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-3">
            {busy ? (
              <>
                <Button
                  primary
                  onClick={status === "running" ? search.pause : search.resume}
                >
                  {status === "running" ? "Pause" : "Resume"}
                </Button>
                <Button
                  onClick={() => {
                    setSelected(null);
                    search.cancel();
                  }}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                primary
                disabled={!canStart}
                onClick={() => {
                  setSelected(null);
                  search.start({ draft, budget: BUDGET });
                }}
              >
                {run ? "Search again" : "Start search"}
              </Button>
            )}
            {state ? (
              <div
                role="progressbar"
                aria-label="Designs tried"
                aria-valuenow={state.tried}
                aria-valuemin={0}
                aria-valuemax={run?.spec.budget}
                className="h-1 min-w-[160px] flex-1 rounded-full bg-rule"
              >
                <div
                  className="h-full rounded-full bg-ink"
                  style={{
                    width: `${(100 * state.tried) / (run?.spec.budget ?? 1)}%`,
                  }}
                />
              </div>
            ) : null}
          </div>
          {status === "failed" ? (
            <Notice>The search stopped on an error. Start it again.</Notice>
          ) : null}
          {stale ? (
            <Notice>The design changed since this search. Search again.</Notice>
          ) : null}
          {status === "done" && state?.best.length === 0 ? (
            <Notice>
              Look further out, or ease the check most designs missed.
            </Notice>
          ) : null}
          {run && state && points.length > 0 ? (
            <ParetoChart
              title="Designs that pass every check"
              help={`Both methods try ${BUDGET} designs within the ranges shown beside the entries. Structure is a fixed share of the mass, so a longer wing adds no structural weight here.`}
              metrics={METRICS}
              xMetricId={xMetricId}
              yMetricId={yMetricId}
              onChangeX={setXAxisOverride}
              onChangeY={setYAxisOverride}
              points={points}
              baseline={{ metrics: metricsOf(state.baseline.values) }}
              selectedId={selected === null ? null : String(selected)}
              onSelect={(id) => choose(Number(id))}
            />
          ) : null}
          {run && chosen ? (
            <CandidateDetail run={run} candidate={chosen} stale={stale} />
          ) : null}
          {run ? (
            <CandidateGrid run={run} selected={selected} onSelect={choose} />
          ) : null}
          {status === "done" &&
          run &&
          other &&
          sameStart(run.spec.draft, other.spec.draft) ? (
            <MethodComparison runs={[other, run]} />
          ) : null}
          {refusals.length ? (
            <section aria-labelledby="left-out" className="max-w-[640px]">
              <h3 id="left-out" className="m-0 mb-2 text-copy text-ink">
                Why designs were left out
              </h3>
              <dl className="m-0 text-copy">
                {refusals.map(([reason, count]) => (
                  <div
                    key={reason}
                    className="flex justify-between gap-6 border-b border-studio-fill py-2"
                  >
                    <dt className="text-ink-body">{reason}</dt>
                    <dd className="m-0 text-ink">{count}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
        </div>
      )}
    </StepFrame>
  );
}
