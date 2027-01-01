import { useAtomValue } from "jotai";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import {
  AILERON_INNER_PCT,
  AILERON_OUTER_PCT,
  controlFields,
  ELEVATOR_CHORD_PCT,
  noRudder,
  RUDDER_FIELDS,
} from "../model/controlFields";
import { controlAnalysis } from "../model/controls";
import {
  bendOnAileron,
  boomsOnAileron,
  controlSurfaces,
  servosOnHinge,
  type ControlSurface,
} from "../model/controlSurfaces";
import { geometryOf } from "../model/designFields";
import { equipment } from "../model/equipment";
import { clearChoice, isLocked, toText } from "../model/fields";
import { roughMasses } from "../model/starts";
import { assemblyAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";
import { Notice, Todo } from "../ui/controls";
import { EntryRow } from "../ui/EntryRow";
import { PlanView, planReach } from "../ui/PlanView";
import { StepFrame } from "../ui/StepFrame";
import { Unavailable } from "../ui/Unavailable";

const range = ([from, to]: [number, number]) =>
  Math.round(from) === Math.round(to)
    ? toText(from, 0)
    : `${toText(from, 0)} to ${toText(to, 0)}`;

/** A figure, on yellow while any of `keys` is a usual value nobody entered. */
function Figure({
  control: { estimated },
  keys,
  children,
}: {
  control: ControlSurface;
  keys: string[];
  children: ReactNode;
}) {
  const bases = keys.flatMap((key) => estimated[key] ?? []);
  if (!bases.length) return <td>{children}</td>;
  return (
    <td>
      <span
        className="rounded bg-attention-wash px-1.5 py-0.5"
        title={[...new Set(bases)].join(". ")}
      >
        {children}
        <span className="sr-only"> (estimate)</span>
      </span>
    </td>
  );
}

const ENDS = ["inner", "outer", "lower", "upper", "span"];

/** Where each control surface is, its chord and how far it turns. */
function SurfaceTable({ controls }: { controls: ControlSurface[] }) {
  return (
    <table className="w-full max-w-[860px] border-collapse text-copy [&_td]:py-1.5 [&_td]:text-right [&_td]:text-ink [&_th]:py-1.5 [&_th]:text-right [&_th]:font-medium [&_th:first-child]:text-left [&_thead_th]:text-small [&_thead_th]:font-normal [&_thead_th]:text-ink-muted">
      <thead>
        <tr>
          <th scope="col">Surface</th>
          <th scope="col">From centreline, mm</th>
          <th scope="col">From body, mm</th>
          <th scope="col">Chord, mm</th>
          <th scope="col">Greatest deflection</th>
        </tr>
      </thead>
      <tbody>
        {controls.map((control) => (
          <tr key={control.id}>
            <th scope="row">{control.label}</th>
            <Figure control={control} keys={ENDS}>
              {range(control.fromCentrelineMm)}
            </Figure>
            <Figure control={control} keys={ENDS}>
              {range(control.fromBodyMm)}
            </Figure>
            <Figure control={control} keys={["chord"]}>
              {range(control.chordMm)}
            </Figure>
            <Figure control={control} keys={["maxDeflection"]}>
              {Object.entries(control.maxDeflectionDeg)
                .map(([way, degrees]) => `${toText(degrees, 0)}° ${way}`)
                .join(", ")}
            </Figure>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ControlsStep() {
  const { study, starts, update } = useStudy();
  const { draft } = study;
  const assembly = useAtomValue(assemblyAtom);
  const result = useMemo(() => controlAnalysis(draft), [draft]);
  const ok = result.status === "ok" ? result : null;
  const rudder = ok?.rudder.status === "ok" ? ok.rudder : null;
  const rudderNote =
    ok && ok.rudder.status !== "ok" ? ok.rudder.message : noRudder(draft);
  const { geometry, controls, onHinge, crossing, bend } = useMemo(() => {
    const drawn = geometryOf(starts.preview);
    const parts = equipment(
      draft,
      drawn,
      assembly.status === "ok" ? assembly : null,
      false,
      starts.preview,
      roughMasses(starts)
    );
    const found = controlSurfaces(starts.preview, drawn, parts);
    return {
      geometry: drawn,
      controls: found,
      onHinge: servosOnHinge(found, parts),
      crossing: boomsOnAileron(found, parts, drawn.booms),
      bend: bendOnAileron(found),
    };
  }, [draft, starts, assembly]);
  const aileron = controls.find(({ id }) => id === "aileron");
  const aileronName = aileron?.label.toLowerCase();
  const [section, setSection] = useState("aileron");
  const fields = controlFields(draft);
  const elevator = controls.find(({ id }) => id === "elevator");
  const sections = [
    {
      id: "aileron",
      label: aileron?.label ?? "Aileron",
      fields: fields.filter(
        (field) =>
          field !== ELEVATOR_CHORD_PCT && !RUDDER_FIELDS.includes(field)
      ),
    },
    {
      id: "elevator",
      label: elevator?.label ?? "Elevator",
      fields: [ELEVATOR_CHORD_PCT],
    },
    {
      id: "rudder",
      label: "Rudder",
      fields: fields.filter((field) => RUDDER_FIELDS.includes(field)),
    },
  ].filter((part) => part.fields.length > 0);
  const shown = sections.find(({ id }) => id === section) ?? sections[0];
  const entered = [AILERON_INNER_PCT.id, AILERON_OUTER_PCT.id].filter(
    (id) => draft.choices[id] !== undefined && !isLocked(draft, id)
  );
  const troubled =
    crossing !== null ||
    bend !== null ||
    onHinge.length > 0 ||
    rudder?.holds === false ||
    ok?.rollTargetMet === false ||
    ok?.trimWithinLimits === false ||
    (ok?.cgLateralHalfSpanPct !== null &&
      ok?.cgLateralHalfSpanPct !== undefined &&
      ok.cgLateralHalfSpanPct > 2);

  return (
    <StepFrame
      step="controls"
      title={
        ok ? `It banks 45° in ${toText(ok.timeTo45DegS, 2)} s` : "Controls"
      }
      alerts={
        troubled ? (
          <>
            {crossing ? (
              <Todo
                title="Boom in the way of a surface"
                {...(entered.length > 0 && {
                  action: `Move the ${aileronName}s clear`,
                  onAction: () =>
                    update((current) => ({
                      ...current,
                      draft: entered.reduce(clearChoice, current.draft),
                    })),
                })}
              >
                {crossing.message}
              </Todo>
            ) : null}
            {bend ? <Todo title="Wing bend on a surface">{bend}</Todo> : null}
            {onHinge.length > 0 ? (
              <Todo title="Servo in the way of a hinge">
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {onHinge.map(({ message }) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </Todo>
            ) : null}
            {rudder && !rudder.holds ? (
              <Notice title="Not enough rudder">
                A {toText(rudder.crosswindKmh, 1)} km/h crosswind needs{" "}
                {toText(Math.abs(rudder.rudderDeg), 1)}° of rudder and it turns{" "}
                {toText(rudder.maxDeg, 0)}°. Enlarge the rudder or the fin.
              </Notice>
            ) : null}
            {ok && !ok.rollTargetMet ? (
              <Notice title="Slow to roll">
                Time to bank 45° ({toText(ok.timeTo45DegS, 2)} s) exceeds the
                1.5 s target. Widen the aileron span or chord ratio.
              </Notice>
            ) : null}
            {ok?.trimWithinLimits === false ? (
              <Notice
                title={
                  ok.trimSurface === "elevon"
                    ? "Too much elevon trim"
                    : "Too much elevator"
                }
              >
                Cruise pitch trim deflection (
                {toText(ok.cruiseTrimDeflectionDeg ?? 0, 1)}°) exceeds ±
                {toText(ok.trimLimitDeg, 0)}°
                {ok.elevonRollAuthorityRemainingDeg !== null
                  ? `, leaving ${toText(ok.elevonRollAuthorityRemainingDeg, 1)}° for roll`
                  : ""}
                . Review CG placement, static margin, or airfoil reflex.
              </Notice>
            ) : null}
            {ok?.cgLateralHalfSpanPct !== null &&
            ok?.cgLateralHalfSpanPct !== undefined &&
            ok.cgLateralHalfSpanPct > 2 ? (
              <Notice title="Lateral centre of gravity is off centre">
                Lateral CG offset is{" "}
                {toText(
                  Math.max(
                    Math.abs(ok.cgLateralLaunchMm ?? 0),
                    Math.abs(ok.cgLateralLandingMm ?? 0)
                  ),
                  1
                )}{" "}
                mm ({toText(ok.cgLateralHalfSpanPct, 1)}% of half-span). Balance
                equipment symmetrically across the centreline.
              </Notice>
            ) : null}
          </>
        ) : undefined
      }
      summary={[
        {
          label: "Steady roll rate",
          value: ok && `${Math.round(ok.steadyRollRateDegS)} °/s`,
        },
        {
          label: "Time to 45° bank",
          value: ok && `${toText(ok.timeTo45DegS, 2)} s`,
        },
        {
          label: "Static margin (launch)",
          value:
            ok && ok.staticMarginLaunchPct !== null
              ? `${toText(ok.staticMarginLaunchPct, 1)}% MAC`
              : null,
        },
        {
          label:
            ok?.trimSurface === "elevon"
              ? "Cruise elevon trim"
              : "Cruise pitch trim",
          value:
            ok && ok.cruiseTrimDeflectionDeg !== null
              ? `${toText(ok.cruiseTrimDeflectionDeg, 1)}°`
              : null,
          over: ok?.trimWithinLimits === false,
        },
        ...(ok && ok.cgLateralLaunchMm !== null
          ? [
              {
                label: "Lateral CG offset",
                value: `${toText(Math.max(Math.abs(ok.cgLateralLaunchMm), Math.abs(ok.cgLateralLandingMm ?? 0)), 1)} mm`,
                over: (ok.cgLateralHalfSpanPct ?? 0) > 2,
              },
            ]
          : []),
        ...(rudder
          ? [
              {
                label: "Rudder in the crosswind",
                value: `${toText(Math.abs(rudder.rudderDeg), 1)}°`,
                over: !rudder.holds,
              },
              {
                label: "Crab angle in the crosswind",
                value: `${toText(Math.abs(rudder.crabDeg), 1)}°`,
              },
            ]
          : []),
      ]}
      sections={{ options: sections, value: shown.id, onChange: setSection }}
      rail={shown.fields.map((field) => (
        <EntryRow key={field.id} field={field} />
      ))}
    >
      {geometry.wing ? (
        <div className="flex flex-col gap-4">
          <div className="max-w-[520px]">
            <PlanView
              geometry={geometry}
              controls={controls}
              reach={planReach(geometry)}
              label="Control surfaces from above"
            />
          </div>
          <SurfaceTable controls={controls} />
          {rudderNote ? (
            <p className="m-0 text-copy text-ink-muted">{rudderNote}</p>
          ) : null}
        </div>
      ) : null}
      {ok ? (
        <div className="flex flex-col gap-7">
          <div>
            <h2 className="mb-3 mt-0 text-lead font-semibold text-ink">
              Roll, longitudinal trim, and tail volumes
            </h2>
            <dl className="m-0 grid max-w-[860px] grid-cols-2 gap-x-8 gap-y-4 text-copy sm:grid-cols-3">
              <div>
                <dt className="text-small text-ink-muted">Roll power Clδa</dt>
                <dd className="m-0 font-semibold text-ink">
                  {toText(ok.rollDerivativeClDa, 3)} /rad
                </dd>
              </div>
              <div>
                <dt className="text-small text-ink-muted">Aileron span</dt>
                <dd className="m-0 font-semibold text-ink">
                  {toText(ok.innerPct, 0)}% to {toText(ok.outerPct, 0)}% b/2
                </dd>
              </div>
              <div>
                <dt className="text-small text-ink-muted">
                  Neutral point (VLM)
                </dt>
                <dd className="m-0 font-semibold text-ink">
                  {Math.round(ok.neutralPointMm)} mm aft root LE
                </dd>
              </div>
              <div>
                <dt className="text-small text-ink-muted">
                  Launch / landing CG
                </dt>
                <dd className="m-0 font-semibold text-ink">
                  {ok.cgLaunchMm !== null && ok.cgLandingMm !== null
                    ? `${Math.round(ok.cgLaunchMm)} / ${Math.round(ok.cgLandingMm)} mm`
                    : "Confirm positions on Equipment"}
                </dd>
              </div>
              <div>
                <dt className="text-small text-ink-muted">
                  Horizontal tail VH
                </dt>
                <dd className="m-0 font-semibold text-ink">
                  {ok.horizontalTailVolume !== null
                    ? toText(ok.horizontalTailVolume, 2)
                    : "Tailless"}
                </dd>
              </div>
              <div>
                <dt className="text-small text-ink-muted">Vertical tail VV</dt>
                <dd className="m-0 font-semibold text-ink">
                  {ok.verticalTailVolume !== null
                    ? toText(ok.verticalTailVolume, 3)
                    : "None"}
                </dd>
              </div>
            </dl>
          </div>

          {ok.trimNeedsAirfoil ? (
            <p className="m-0 max-w-[720px] text-copy text-ink-muted">
              The cruise pitch trim needs a confirmed airfoil from{" "}
              <Link
                to={`/drones/${study.id}/airfoil`}
                className="text-ink underline underline-offset-4"
              >
                Airfoil
              </Link>
              .
            </p>
          ) : null}

          {ok.notes.length ? (
            <div className="flex max-w-[720px] flex-col gap-2">
              {ok.notes.map((note) => (
                <p key={note} className="m-0 text-copy text-ink-muted">
                  {note}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <Unavailable>
          {result.status === "blocked" ? result.message : ""}
        </Unavailable>
      )}
    </StepFrame>
  );
}
