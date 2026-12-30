import { setupId } from "./equipment";
import { writeChoices } from "./fields";
import type { Draft } from "./study";

/**
 * The draft with a trial's entries, for comparison only. Another kit keeps
 * mounting positions that are confirmed now. Installing one uses
 * `writeChoices`, so its positions have to be confirmed again.
 */
export function heldFor(
  draft: Draft,
  choices: Record<string, string>
): Draft {
  const next = writeChoices(draft, choices);
  return "hardwareId" in choices &&
    draft.choices.equipmentSetup === setupId(draft)
    ? writeChoices(next, { equipmentSetup: setupId(next) })
    : next;
}
