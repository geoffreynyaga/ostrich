import type {
  BindingDiagnosis,
  RequirementCostCard,
  SensitivityMetricSeries,
} from "../../api/sensitivity";
import { roundsToZero } from "../../compute/tornado";
import {
  BindingDiagnosisPanel,
  RequirementCostCards,
} from "./RequirementCostCards";
import { SensitivityTable } from "./SensitivityTable";
import { TornadoChart } from "./TornadoChart";

/** The page title: which requirement moves the metric most. */
export function sensitivityTitle(
  series: SensitivityMetricSeries | null
): string {
  if (!series) return "Requirement costs";
  const metric = series.label.toLowerCase();
  const top = series.items.at(0);
  return top && !roundsToZero(top.maxAbsDelta, series.decimals)
    ? `${top.label} changes ${metric} most`
    : `No requirement changes ${metric}`;
}

/** Everything in the centre of the page, the same for aviation and drones. */
export function SensitivityReport({
  cards,
  series,
  diagnosis,
  stepFraction,
}: {
  cards: readonly RequirementCostCard[];
  series: SensitivityMetricSeries;
  /** Null while no limits have been set. */
  diagnosis: BindingDiagnosis | null;
  stepFraction: number;
}) {
  const stepPercent = Math.round(stepFraction * 100);
  return (
    <>
      <RequirementCostCards cards={cards} />
      <TornadoChart series={series} stepPercent={stepPercent} />
      {diagnosis ? <BindingDiagnosisPanel diagnosis={diagnosis} /> : null}
      <SensitivityTable
        series={series}
        stepPercent={stepPercent}
        checked={diagnosis !== null}
      />
    </>
  );
}
