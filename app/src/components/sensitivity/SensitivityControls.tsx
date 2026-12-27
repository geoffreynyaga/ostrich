import type { SensitivityStepFraction } from "../../api/sensitivity";
import { CHOICE_OPTION, CHOICE_TRACK } from "../choiceOption";
import { Hint, type HintSpec } from "../sheet/Hint";

const STEPS: { value: SensitivityStepFraction; label: string }[] = [
  { value: 0.05, label: "±5%" },
  { value: 0.1, label: "±10%" },
  { value: 0.2, label: "±20%" },
];

function OptionGroup<Value extends string | number>({
  label,
  hint,
  columns,
  options,
  value,
  onChange,
}: {
  label: string;
  hint: Omit<HintSpec, "label">;
  columns: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (next: Value) => void;
}) {
  return (
    <section className="px-5 py-[18px]">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="m-0 text-[16px] font-semibold text-ink">{label}</h2>
        <Hint
          inputId={`sensitivity-${label.replace(/\W+/g, "-")}`}
          spec={{ ...hint, label }}
        />
      </div>
      <div
        role="group"
        aria-label={label}
        className={`grid gap-0.5 rounded-md p-0.5 ${columns} ${CHOICE_TRACK}`}
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={`min-h-[32px] rounded px-2.5 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${CHOICE_OPTION}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Which result to read, and how far each requirement is moved. */
export function SensitivityControls<Metric extends string>({
  metrics,
  metric,
  onMetric,
  metricHint,
  step,
  onStep,
  stepHint,
}: {
  metrics: readonly { value: Metric; label: string }[];
  metric: Metric;
  onMetric: (next: Metric) => void;
  metricHint: Omit<HintSpec, "label">;
  step: SensitivityStepFraction;
  onStep: (next: SensitivityStepFraction) => void;
  stepHint: Omit<HintSpec, "label">;
}) {
  return (
    <>
      <OptionGroup
        label="Target metric"
        hint={metricHint}
        columns="grid-cols-2"
        options={metrics}
        value={metric}
        onChange={onMetric}
      />
      <OptionGroup
        label="Step size"
        hint={stepHint}
        columns="grid-cols-3"
        options={STEPS}
        value={step}
        onChange={onStep}
      />
    </>
  );
}
