import type { ReactNode } from "react";

import { Hint } from "../../components/sheet/Hint";
import { ruledOut } from "../model/engine";
import { readChoice, writeChoices, type ChoiceField } from "../model/fields";
import type { Draft } from "../model/study";
import { useStudy } from "../state/StudyProvider";

/**
 * One choice field as a radio group. Arrow keys move between options. Pass
 * `drawing` for illustrated cards.
 */
export function ChoiceCards({
  field,
  drawing,
  change = (draft, value) => writeChoices(draft, { [field.id]: value }),
  className = "grid grid-cols-2 gap-[14px]",
}: {
  field: ChoiceField;
  drawing?: (value: string) => ReactNode;
  /** The study with another option chosen, when more than that changes. */
  change?: (draft: Draft, value: string) => Draft;
  className?: string;
}) {
  const { study, update } = useStudy();
  const selected = readChoice(study.draft, field);

  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-[14px] flex items-center gap-3 p-0 text-lead font-semibold text-ink">
        {field.label}
        <Hint
          inputId={field.id}
          spec={{
            label: field.label,
            body: field.hint,
            optionNotes: field.options,
          }}
        />
        {selected ? null : (
          <span className="text-small font-normal text-attention-line">
            Choose one
          </span>
        )}
      </legend>
      <div className={className}>
        {field.options.map((option) => {
          const refusal = ruledOut(study.draft, field.id, option.value);
          return (
            <label
              key={option.value}
              className="motor-card relative studio-panel flex cursor-pointer flex-col has-[:disabled]:cursor-not-allowed px-3.5 pb-3 pt-3 hover:bg-white has-[:checked]:bg-white has-[:checked]:ring-2 has-[:checked]:ring-ink has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink"
            >
              <input
                type="radio"
                className="sr-only"
                name={field.id}
                value={option.value}
                checked={selected === option.value}
                disabled={refusal !== null}
                onChange={() =>
                  update((current) => ({
                    ...current,
                    draft: change(current.draft, option.value),
                  }))
                }
              />
              {drawing?.(option.value)}
              <span className="text-copy font-medium text-ink">
                {option.label}
              </span>
              {refusal ? (
                <span className="mt-0.5 text-small text-ink-muted">
                  {refusal}
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
