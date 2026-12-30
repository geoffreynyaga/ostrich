import type { FieldSpec } from "../model/fields";
import { attentionTo } from "../model/requirements";
import { useStudy } from "../state/StudyProvider";
import { Dot } from "./StepNav";
import { ViewChoice } from "./ViewBar";

/** Height the menu takes over a drawing, in pixels. */
export const SECTION_ROOM = 56;

export interface Section<Id extends string = string> {
  id: Id;
  label: string;
  /** Entries in it, so that the menu can mark the ones to settle. */
  fields?: FieldSpec[];
}

/** Parts of a long step, of which the panel shows one. */
export interface Sections<Id extends string = string> {
  options: Section<Id>[];
  value: Id;
  onChange: (id: Id) => void;
}

export function SectionMenu<Id extends string>({
  options,
  value,
  onChange,
}: Sections<Id>) {
  const { study, starts } = useStudy();
  return (
    <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
      <ViewChoice
        label="Sections"
        compact
        options={options.map(({ id, label, fields = [] }) => {
          const { problems, waiting } = attentionTo(
            study.draft,
            fields,
            starts.byId
          );
          return {
            id,
            label,
            mark: problems || waiting ? <Dot problem={problems > 0} /> : null,
          };
        })}
        value={value}
        onChange={onChange}
      />
    </div>
  );
}
