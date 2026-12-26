import { setupId } from "./equipment";
import { writeChoices } from "./fields";
import {
  AIRFOIL_GROUP,
  HARDWARE_ID,
  METHOD,
  SECTION_FIELDS,
  variablesOf,
  varies,
} from "./searchFields";
import type { Draft } from "./study";

export const BUDGET = 600;

export interface SearchSpec {
  draft: Draft;
  budget: number;
}

const keyWithout = (draft: Draft, skip: string[]): string =>
  JSON.stringify([
    Object.entries(draft.choices)
      .filter(([id]) => !skip.includes(id))
      .sort(([a], [b]) => (a < b ? -1 : 1)),
    [...draft.locked].sort(),
    [...draft.provisional].sort(),
  ]);

/**
 * What a result depends on. The searched dimensions are left out, so entering
 * a candidate does not turn its own result out of date.
 */
export const searchKey = (draft: Draft): string =>
  keyWithout(draft, [
    METHOD.id,
    ...variablesOf(draft).map(({ id }) => id),
    ...(varies(draft, AIRFOIL_GROUP) ? SECTION_FIELDS : []),
  ]);

/** Two searches started from the same design, bounds and repeat number. */
export const sameStart = (a: Draft, b: Draft): boolean =>
  keyWithout(a, [METHOD.id]) === keyWithout(b, [METHOD.id]);

/**
 * The draft with a candidate's entries. Confirmed mounting positions are held
 * for a comparison only; installing another kit still asks for them again.
 */
export function heldFor(
  draft: Draft,
  choices: Record<string, string>
): Draft {
  const next = writeChoices(draft, choices);
  return HARDWARE_ID in choices &&
    draft.choices.equipmentSetup === setupId(draft)
    ? writeChoices(next, { equipmentSetup: setupId(next) })
    : next;
}
