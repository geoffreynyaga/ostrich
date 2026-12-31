import { niceStep } from "../../components/chart/niceStep";
import { Hint } from "../../components/sheet/Hint";
import {
  isLocked,
  rangeOf,
  readNumber,
  readText,
  toText,
  toggleLock,
  writeChoices,
  type NumberField,
  type Range,
} from "../model/fields";
import { useStudy } from "../state/StudyProvider";
import { VALUE_INPUT } from "./controls";
import { EstimateNote, useEstimate } from "./Estimate";
import { Slider } from "./Slider";

/** Steps a slider takes across its range. */
const STEPS_ACROSS = 100;

/**
 * One number to enter. A field with a recommended range has a slider between
 * the least and the most of it, and still takes any other number typed in.
 */
export function EntryRow({
  field,
  unit,
  lockable = false,
}: {
  field: NumberField;
  unit?: string;
  lockable?: boolean;
}) {
  const { study, update } = useStudy();
  const { start, confirm, restore } = useEstimate(field);
  const text = start?.value ?? study.draft.choices[field.id] ?? "";
  const reading = readNumber(study.draft, field);
  const entered = readText(text, field.schema);
  const value = entered.status === "ok" ? entered.value : null;
  const range = rangeOf(field, study.draft);

  const write = (next: string) =>
    update((current) => ({
      ...current,
      draft: writeChoices(current.draft, { [field.id]: next }),
    }));
  const locked = isLocked(study.draft, field.id);
  const words = field.label.split(" ");
  const last = words.pop();
  const unresolved =
    reading.status !== "ok" &&
    !(field.optional && reading.status === "missing" && !restore);
  const waiting =
    Boolean(start) || (unresolved && reading.status !== "invalid");
  const outside =
    range && value !== null && (value < range[0] || value > range[1]);
  const slides = Boolean(range) && !locked;
  const slide = ([least, most]: Range, at: number) => {
    const step = niceStep((most - least) / STEPS_ACROSS);
    write(
      toText(Math.min(most, Math.max(least, Math.round(at / step) * step)), 6)
    );
  };

  return (
    <div className="group px-5 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-copy font-medium text-ink">
          <label htmlFor={field.id}>
            {words.join(" ")}{" "}
            <span className="whitespace-nowrap">
              {last}{" "}
              <span className="font-normal text-ink-muted">
                {unit ?? field.unit}
              </span>
            </span>
          </label>
          <Hint
            inputId={field.id}
            spec={{
              label: field.label,
              body: field.hint,
              typical: field.typical,
              cite: field.cite,
              estimate:
                start?.basis === field.cite ? undefined : start?.basis,
            }}
          />
        </span>
        {lockable && value !== null && !start ? (
          <button
            type="button"
            aria-pressed={locked}
            aria-label={`Lock ${field.label.toLowerCase()}`}
            onClick={() =>
              update((current) => ({
                ...current,
                draft: toggleLock(current.draft, field.id),
              }))
            }
            className="ml-auto text-small text-ink-muted transition-opacity hover:text-ink [@media(hover:hover)]:[&:not(:focus-visible,[aria-pressed=true],.group:hover_*)]:opacity-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:text-ink"
          >
            {locked ? "Locked" : "Lock"}
          </button>
        ) : null}
        <input
          id={field.id}
          readOnly={locked}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          onChange={(event) => write(event.target.value)}
          placeholder="Not set"
          data-waiting={waiting}
          data-slides={slides}
          aria-invalid={reading.status === "invalid"}
          aria-describedby={unresolved || start ? `${field.id}-status` : undefined}
          className={VALUE_INPUT}
        />
      </div>
      {range && slides ? (
        <div className="mt-0.5 flex items-center gap-2.5 text-small tabular-nums text-ink-muted">
          <span aria-hidden="true">{range[0]}</span>
          <Slider
            aria-label={`${field.label} slider`}
            min={range[0]}
            max={range[1]}
            step="any"
            value={value ?? (range[0] + range[1]) / 2}
            data-unset={value === null}
            onChange={(event) => slide(range, Number(event.target.value))}
          />
          <span aria-hidden="true">{range[1]}</span>
        </div>
      ) : null}
      {start || reading.status === "provisional" ? (
        <EstimateNote
          id={`${field.id}-status`}
          label={field.label}
          onConfirm={confirm}
        />
      ) : null}
      {unresolved && !start && reading.status !== "provisional" ? (
        <p
          id={`${field.id}-status`}
          className={`m-0 mt-1.5 flex justify-end gap-3 text-small ${
            waiting && !restore ? "sr-only" : "text-accent-dark"
          }`}
        >
          <span className={waiting ? "sr-only" : ""}>{reading.message}</span>
          {restore ? (
            <button
              type="button"
              aria-label={`Use the estimate for ${field.label.toLowerCase()}`}
              onClick={restore}
              className="text-ink underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Use estimate
            </button>
          ) : null}
        </p>
      ) : null}
      {outside ? (
        <p className="m-0 mt-1 text-right text-small text-ink-muted">
          Outside the usual {range[0]} to {range[1]}
        </p>
      ) : null}
    </div>
  );
}
