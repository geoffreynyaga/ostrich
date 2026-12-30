import { Hint } from "../../components/sheet/Hint";
import { ruledOut } from "../model/engine";
import { readChoice, writeChoices, type ChoiceField } from "../model/fields";
import type { Draft } from "../model/study";
import { useStudy } from "../state/StudyProvider";
import { EstimateNote, useEstimate } from "./Estimate";

/** A choice field as a compact radio list for the entry rail. */
export function ChoiceRows({
  field,
  value,
  write = (draft, chosen) => writeChoices(draft, { [field.id]: chosen }),
}: {
  field: ChoiceField;
  /** Shown as chosen when only one option is open. */
  value?: string;
  /** For a choice that takes other entries with it. */
  write?: (draft: Draft, chosen: string) => Draft;
}) {
  const { study, update } = useStudy();
  const { start, confirm } = useEstimate(field);
  const selected = value ?? start?.value ?? readChoice(study.draft, field);
  return (
    <fieldset className="m-0 border-0 px-5 py-2.5">
      <legend className="float-left mb-2 flex w-full items-center gap-2 p-0 text-copy font-medium text-ink">
        {field.label}
        <Hint
          inputId={field.id}
          spec={{
            label: field.label,
            body: field.hint,
            optionNotes: field.options,
            estimate: start?.basis,
          }}
        />
        {selected ? null : (
          <span className="ml-auto text-small font-normal text-attention-line">
            Choose one.
          </span>
        )}
      </legend>
      {field.options.map((option) => {
        const refusal = ruledOut(study.draft, field.id, option.value);
        return (
          <label
            key={option.value}
            className="clear-both flex cursor-pointer items-start gap-2.5 py-1 text-copy text-ink has-[:disabled]:cursor-not-allowed"
          >
            <input
              type="radio"
              name={field.id}
              value={option.value}
              checked={selected === option.value}
              disabled={refusal !== null}
              onChange={() =>
                update((current) => ({
                  ...current,
                  draft: write(current.draft, option.value),
                }))
              }
              className="mt-[3px] accent-ink"
            />
            <span>
              {option.label}
              {refusal ? (
                <span className="block text-small text-ink-muted">
                  {refusal}
                </span>
              ) : null}
            </span>
          </label>
        );
      })}
      {start ? (
        <EstimateNote label={field.label} onConfirm={confirm} />
      ) : null}
    </fieldset>
  );
}
