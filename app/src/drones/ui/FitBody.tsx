import { useMemo } from "react";

import { BODY, geometryOf } from "../model/designFields";
import { equipment } from "../model/equipment";
import { toText, writeChoices } from "../model/fields";
import { bodyToFit } from "../model/packaging";
import { useStudy } from "../state/StudyProvider";
import { Todo } from "./controls";

/** Offers a wider or taller body while equipment does not fit inside it. */
export function useFitBody() {
  const { study, update } = useStudy();
  const { draft } = study;
  const fit = useMemo(() => {
    const geometry = geometryOf(draft);
    const { body } = geometry;
    if (!body) return null;
    const size = bodyToFit(draft, body, equipment(draft, geometry, null));
    return size && { body, size };
  }, [draft]);
  if (!fit) return null;

  const { body, size } = fit;
  const changes = {
    ...(size.width !== body.width && {
      [BODY.width.id]: toText(size.width, 3),
    }),
    ...(size.height !== body.height && {
      [BODY.height.id]: toText(size.height, 3),
    }),
  };
  const apply = () =>
    update((current) => ({
      ...current,
      draft: writeChoices(current.draft, changes),
    }));
  return (
    <Todo
      key="fit-body"
      title="Equipment does not fit the body"
      action="Expand to fit all equipment"
      onAction={apply}
    >
      It needs a body {toText(size.width * 1000, 0)} mm wide and{" "}
      {toText(size.height * 1000, 0)} mm tall.
    </Todo>
  );
}
