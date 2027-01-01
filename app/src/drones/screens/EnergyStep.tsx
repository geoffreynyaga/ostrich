import { powerFields } from "../model/powerSystem";
import { powerPolar } from "../model/energy";
import { evaluate } from "../model/evaluate";
import {
  ENERGY_FIELDS,
  SURVEY_ENERGY_FIELDS,
  VTOL_ENERGY_FIELDS,
} from "../model/energyFields";
import { readChoice, toText } from "../model/fields";
import { landingOf, LAUNCH } from "../model/launchFields";
import { isPetrol } from "../model/engine";
import { durationLabel } from "../model/timeFields";
import { useStudy } from "../state/StudyProvider";
import { BatteryFigure } from "../ui/BatteryFigure";
import { CalculationGate } from "../ui/CalculationGate";
import { CheckList } from "../ui/CheckList";
import { Notice } from "../ui/controls";
import { EntryRow } from "../ui/EntryRow";
import { PhaseTable } from "../ui/PhaseTable";
import { PowerPolarFigure } from "../ui/PowerPolarFigure";
import { StepFrame } from "../ui/StepFrame";

export function EnergyStep() {
  const { draft } = useStudy().study;
  const result = evaluate(draft);
  const ok = result.status === "ok" ? result.energy : null;
  const drawn = ok && Math.max(...ok.packs.map(({ drawnWh }) => drawnWh));
  const fuel = ok?.fuel;
  const used =
    ok && drawn && ok.usableWh > 0
      ? `${toText((drawn / ok.usableWh) * 100, 0)}%`
      : null;
  let title = "Energy";
  if (fuel)
    title = `The mission burns ${toText(fuel.burnedKg, 2)} kg of petrol`;
  else if (used) title = `The mission uses ${used} of a charge`;
  const isVtol =
    readChoice(draft, LAUNCH) === "vtol" || landingOf(draft) === "vertical";
  const polar =
    result.status === "ok"
      ? powerPolar(draft, result.loadedKg, result.stallKmh)
      : null;

  return (
    <StepFrame
      step="energy"
      title={title}
      summary={[
        ...(isPetrol(draft)
          ? [
              {
                label: "Fuel loaded",
                value: fuel
                  ? `${toText(fuel.loadedKg, 2)} kg (${toText(fuel.litres, 1)} L)`
                  : null,
              },
              {
                label: "Fuel reserve",
                value: fuel ? `${toText(fuel.reserveKg, 2)} kg` : null,
              },
            ]
          : []),
        { label: "Battery used", value: used },
        {
          label: "Energy from one charge",
          value: drawn === null ? null : `${Math.round(drawn)} Wh`,
        },
        {
          label: "Mission allowance",
          value: ok ? `${Math.round(ok.accounting.missionAllowanceWh)} Wh` : null,
        },
        { label: "Flight time", value: ok && durationLabel(ok.minutes) },
        ...(ok && ok.hoverWh > 0
          ? [
              {
                label: "Hover energy",
                value: `${Math.round(ok.hoverWh)} Wh (${Math.round(ok.hoverW ?? 0)} W)`,
              },
            ]
          : []),
        ...(ok && ok.transitionWh > 0
          ? [
              {
                label: "Transition energy",
                value: `${Math.round(ok.transitionWh)} Wh (${Math.round(ok.transitionW ?? 0)} W)`,
              },
            ]
          : []),
      ]}
      rail={[
        ...powerFields(draft, ENERGY_FIELDS),
        ...(isVtol ? VTOL_ENERGY_FIELDS : []),
        ...SURVEY_ENERGY_FIELDS,
      ].map((field) => (
        <EntryRow key={field.id} field={field} />
      ))}
    >
      {ok ? (
        <div className="flex flex-col gap-6">
          {ok.gaps.length ? (
            <Notice title="More energy is needed than shown">
              No method here covers {ok.gaps.join(", ").toLowerCase()}, so its
              energy is not counted
              {ok.unbudgetedTransitionEstimateWh !== null
                ? ` (a reference 30 s transition adds roughly ${Math.round(ok.unbudgetedTransitionEstimateWh)} Wh)`
                : ""}
              . The {fuel ? "battery and tank need" : "battery needs"} more than
              is shown.
            </Notice>
          ) : null}
          {ok.accounting.possibleDoubleReserve ? (
            <Notice title="Check physical cutoff versus policy reserve">
              {Math.round(ok.accounting.cutoffHoldbackWh)} Wh (
              {Math.round((1 - ok.accounting.usableShare) * 100)}%) is held back
              for physical cutoff and another{" "}
              {Math.round(ok.accounting.reserveWh)} Wh (
              {Math.round(ok.accounting.reserveShare * 100)}% of deliverable)
              for mission reserve, withholding{" "}
              {Math.round(ok.accounting.totalHoldbackShare * 100)}% of nominal
              pack energy. Confirm you are not counting the same reserve twice.
            </Notice>
          ) : null}
          {ok.turns && !ok.turns.budgeted ? (
            <Notice title="Survey turns are not budgeted yet">
              Enter 180° survey turns to include banked-turn duration and
              induced drag. A reference {ok.turns.turnCount}-turn survey at{" "}
              {toText(ok.turns.bankAngleDeg, 0)}° bank adds{" "}
              {toText(ok.turns.turnTimeS, 0)} s and{" "}
              {toText(ok.turns.extraWh, 1)} Wh.
            </Notice>
          ) : null}
          <BatteryFigure result={ok} />
          <CheckList checks={ok.checks} />
          <PhaseTable phases={ok.packs.flatMap(({ phases }) => phases)} />
          {polar ? <PowerPolarFigure polar={polar} /> : null}
        </div>
      ) : null}
      {result.status === "ok" ? null : <CalculationGate result={result} />}
    </StepFrame>
  );
}
