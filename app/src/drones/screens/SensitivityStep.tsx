import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import type { SensitivityStepFraction } from "../../api/sensitivity";
import { SensitivityControls } from "../../components/sensitivity/SensitivityControls";
import {
  SensitivityReport,
  sensitivityTitle,
} from "../../components/sensitivity/SensitivityReport";
import { formatFigure } from "../../compute/tornado";
import {
  analyzeDroneSensitivity,
  type DroneSensitivityMetric,
  type DroneSensitivityOk,
} from "../model/sensitivity";
import { useStudy } from "../state/StudyProvider";
import { CalculationGate } from "../ui/CalculationGate";
import { StepFrame } from "../ui/StepFrame";

const METRICS: {
  value: DroneSensitivityMetric;
  label: string;
  unit: string;
  decimals: number;
}[] = [
  { value: "takeoffKg", label: "Takeoff mass", unit: "kg", decimals: 2 },
  { value: "batteryKg", label: "Battery mass", unit: "kg", decimals: 2 },
  { value: "enduranceMin", label: "Endurance", unit: "min", decimals: 0 },
  { value: "cruisePowerW", label: "Cruise power", unit: "W", decimals: 0 },
];

export function SensitivityStep() {
  const { study } = useStudy();
  const { draft } = study;
  const [metric, setMetric] = useState<DroneSensitivityMetric>("takeoffKg");
  const [step, setStep] = useState<SensitivityStepFraction>(0.1);

  const { data: result } = useQuery({
    queryKey: ["drone-sensitivity", draft.choices, draft.provisional, step],
    queryFn: () => analyzeDroneSensitivity(draft, step),
    staleTime: Infinity,
  });
  const solved: DroneSensitivityOk | null =
    result && result.status === "ok" ? result : null;
  const untested =
    solved && !solved.metrics.takeoffKg.items.some(({ id }) => id === "payloadMass");

  return (
    <StepFrame
      step="sensitivity"
      title={sensitivityTitle(solved && solved.metrics[metric])}
      summary={METRICS.map(({ value, label, unit, decimals }) => ({
        label,
        value:
          solved && `${formatFigure(solved.baseline[value], decimals)} ${unit}`,
      }))}
      beforeRail={
        <SensitivityControls
          metrics={METRICS}
          metric={metric}
          onMetric={setMetric}
          metricHint={{
            body: "Endurance is how long the present battery or fuel lasts at each changed design's rate of use. Cruise power is the average over level flight.",
          }}
          step={step}
          onStep={setStep}
          stepHint={{
            body: "Each requirement moves by this much alone, and the drone is sized again. A battery chosen on Equipment keeps its mass, and the chords stay the same when wingspan changes.",
          }}
        />
      }
    >
      {solved ? (
        <SensitivityReport
          cards={solved.costCards}
          series={solved.metrics[metric]}
          diagnosis={solved.diagnosis}
          stepFraction={step}
        />
      ) : null}
      {untested ? (
        <p className="m-0">Payload is zero, so it is not tested.</p>
      ) : null}
      {result && result.status !== "ok" ? (
        <CalculationGate result={result} />
      ) : null}
    </StepFrame>
  );
}
