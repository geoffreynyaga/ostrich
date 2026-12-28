import { geometryOf } from "./designFields";
import { equipment, keyFor } from "./equipment";
import { clearChoice, isLocked, toText, writeChoices } from "./fields";
import { liftsInHover } from "./hover";
import type { Draft } from "./study";
import { MM_PER_M } from "./tube";
import { BOOM_MOUNT, WING_PARTS } from "./wingFields";

/**
 * Changes how a wing is split or how the booms meet it. A boom between the
 * parts needs two of them, so the other choice follows. Lift motors that were
 * placed move up or down with their boom.
 */
export function changeWing(
  draft: Draft,
  /** The draft with its starting values filled in. */
  preview: Draft,
  change: Record<string, string>
): Draft {
  const changes = { ...change };
  if (change[BOOM_MOUNT.id] === "between") changes[WING_PARTS.id] = "two";
  if (
    change[WING_PARTS.id] === "one" &&
    preview.choices[BOOM_MOUNT.id] === "between"
  )
    changes[BOOM_MOUNT.id] = "under";
  if (Object.keys(changes).some((id) => isLocked(draft, id))) return draft;

  const next = writeChoices(draft, changes);
  const shown = writeChoices(preview, changes);
  const geometry = geometryOf(shown);
  const placed = equipment(next, geometry, null, false, shown)
    .filter(liftsInHover)
    .map(({ id }) => ({ id, key: keyFor(id, "z") }))
    .filter(({ key }) => next.choices[key] && !isLocked(next, key));
  const bare = placed.reduce((left, { key }) => clearChoice(left, key), next);
  const suggested = new Map(
    equipment(bare, geometry, null, false, shown).map((part) => [
      part.id,
      part.point[2],
    ])
  );
  return writeChoices(
    next,
    Object.fromEntries(
      placed.map(({ id, key }) => [
        key,
        toText(suggested.get(id)! * MM_PER_M, 2),
      ])
    )
  );
}
