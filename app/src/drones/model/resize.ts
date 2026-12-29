import { BODY_SECTIONS } from "./bodySections";
import {
  BODY_SHAPE,
  BLENDED_OUTLINE,
  DIHEDRAL,
  FIN_BELOW,
  OUTLINE,
  ROOT_CHORD,
  SPAN,
  THICKNESS,
  TIP_CHORD,
  WING_BREAKS,
  WING_TIP,
  breaksOf,
  designFields,
  designGroups,
  geometryOf,
  wingLabel,
} from "./designFields";
import { axisKeys } from "./equipment";
import { clearChoice, isLocked, readNumber, toText } from "./fields";
import { cgKeys } from "./balanceLimits";
import { referenceFuselage } from "./referenceAirframes";
import type { Starts } from "./starts";
import type { Draft } from "./study";

const POSITION = new RegExp(`^equipment\\..+\\.[${axisKeys.join("")}]$`);

const positionsIn = (draft: Draft) =>
  Object.keys(draft.choices).filter((id) => POSITION.test(id));

/** Design choices that keep their style when the airframe is resized to the mission. */
const KEPT_STYLE = new Set<string>([
  ...WING_BREAKS.flatMap(({ share, dihedral }) => [share.id, dihedral.id]),
  BODY_SHAPE.id,
  BODY_SECTIONS.id,
  OUTLINE.id,
  BLENDED_OUTLINE.id,
  DIHEDRAL.id,
  THICKNESS.id,
  WING_TIP.id,
  FIN_BELOW.id,
]);

/** Airframe sizing dimensions (wing, body, tail) that follow mission mass. */
const sizingDimensionIds = (draft: Draft) =>
  designFields(draft)
    .map(({ id }) => id)
    .filter((id) => !KEPT_STYLE.has(id));

export const hasSizingEntries = (draft: Draft) =>
  sizingDimensionIds(draft).some(
    (id) => draft.choices[id] !== undefined && !isLocked(draft, id)
  );

/** Detaching a reference keeps edits. An explicit full resize also resets
 * edited dimensions. Never clear mission inputs, locked values or the outline. */
export function resizeToMission(draft: Draft, referenceStarts?: Starts): Draft {
  if (isLocked(draft, "referenceAirframe")) return draft;
  const dimensions = sizingDimensionIds(draft).filter(
    (id) =>
      !referenceStarts ||
      draft.choices[id] === referenceStarts.byId.get(id)?.value
  );
  const reset = [...dimensions, ...positionsIn(draft)].filter(
    (id) => !isLocked(draft, id)
  );
  const next = reset.reduce(clearChoice, draft);
  const provisional = next.provisional.filter((id) => !reset.includes(id));
  const choices: Draft["choices"] = {
    ...next.choices,
    referenceAirframe: "mission",
  };
  // Sections are percentages. Retain the selected pod even after detaching.
  const pod = referenceFuselage(draft);
  if (
    pod &&
    draft.choices[BODY_SHAPE.id] === "sections" &&
    draft.choices[BODY_SECTIONS.id] === undefined &&
    !isLocked(draft, BODY_SECTIONS.id)
  ) {
    choices[BODY_SECTIONS.id] = pod.sections;
    provisional.push(BODY_SECTIONS.id);
  }
  return { ...next, choices, provisional };
}

const wingLengths = (draft: Draft) => [
  SPAN,
  ROOT_CHORD,
  ...breaksOf(draft).map(({ chord }) => chord),
  TIP_CHORD,
];

export const canResize = (draft: Draft, { preview }: Starts): boolean =>
  !isLocked(draft, "referenceAirframe") &&
  geometryOf(preview).spanM !== null &&
  !wingLengths(preview).some(({ id }) => isLocked(draft, id));

/**
 * The wing at a new span and its present shape. The body, the tail and the part
 * positions go back to estimates, which follow the size of the wing. Locked
 * entries stay.
 */
export function resizeWing(
  draft: Draft,
  { preview }: Starts,
  spanM: number
): Draft {
  const { spanM: before } = geometryOf(preview);
  if (before === null) return draft;
  const factor = spanM / before;
  const scaled = (id: string, decimals?: number) =>
    toText(Number(preview.choices[id]) * factor, decimals);

  const follows = designGroups(preview)
    .filter(({ title }) => title !== wingLabel(preview))
    .flatMap(({ fields }) => fields)
    // The shape is in shares of the size, so it holds at any size.
    .filter(({ id }) => !KEPT_STYLE.has(id))
    .map(({ id }) => id);
  let next = [...follows, ...positionsIn(draft)]
    .filter((id) => !isLocked(draft, id))
    .reduce(clearChoice, draft);

  const lengths = wingLengths(preview);
  const unconfirmed = lengths
    .filter((field) => readNumber(draft, field).status !== "ok")
    .map(({ id }) => id);
  next = {
    ...next,
    choices: {
      ...next.choices,
      ...Object.fromEntries(lengths.map(({ id }) => [id, scaled(id)])),
      ...Object.fromEntries(
        cgKeys
          .filter((id) => draft.choices[id]?.trim() && !isLocked(draft, id))
          .map((id) => [id, scaled(id, 2)])
      ),
      [SPAN.id]: toText(spanM),
      referenceAirframe: "mission",
    },
  };
  return {
    ...next,
    provisional: [
      ...next.provisional.filter(
        (id) => id in next.choices && !lengths.some((field) => field.id === id)
      ),
      ...unconfirmed.filter((id) => id !== SPAN.id),
    ],
  };
}
