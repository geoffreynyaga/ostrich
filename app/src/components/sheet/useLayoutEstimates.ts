import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";

import { activeProjectIdAtom } from "../../domain/atoms";
import {
  layoutEstimatesAtom,
  storedLayoutChoices,
} from "../../domain/layout/assemble";
import { isLayoutInputKey, type LayoutInputKey } from "../../domain/layoutInputs";
import type { RowSpec } from "./EntryRow";

/** The 3D layout's estimates of the sizes a sheet shares with it. */
export function useLayoutEstimates<Key extends LayoutInputKey>(
  keys: readonly Key[]
) {
  const projectId = useAtomValue(activeProjectIdAtom);
  const estimate = useAtomValue(layoutEstimatesAtom);
  // The layout is a page of its own, so its choices hold still while this shows.
  const [choices] = useState(() => storedLayoutChoices(projectId ?? ""));
  const estimates = useMemo(() => estimate(choices), [choices, estimate]);
  const values = useMemo(
    () =>
      Object.fromEntries(
        keys.flatMap((key) => {
          const found = estimates[key];
          return found ? [[key, found.value]] : [];
        })
      ) as Partial<Record<Key, number>>,
    [estimates, keys]
  );
  return {
    values,
    /** Adds the rule behind an estimate to the entry's help. */
    explain<Spec extends RowSpec & { field: string }>(spec: Spec): Spec {
      const found = isLayoutInputKey(spec.field)
        ? estimates[spec.field]
        : undefined;
      if (!found) return spec;
      return {
        ...spec,
        body: `${spec.body} Estimate: ${found.basis}`,
        cite: [spec.cite, found.cite].filter(Boolean).join("; ") || undefined,
      };
    },
  };
}
