import { atom, useAtomValue, useSetAtom } from "jotai";
import { useMemo, useState } from "react";
import { z } from "zod";
import * as a from "../../domain/atoms";
import {
  assemble,
  decimal,
  layoutChoicesKey,
  layoutDesignAtom,
  type LayoutChoices,
  type OwnedKey,
  type SharedSizes,
} from "../../domain/layout/assemble";
import {
  isDragLayoutInputKey,
  parseLayoutInputText,
  setLayoutInputAtom,
} from "../../domain/layoutInputs";
import { usePersistentState } from "../../hooks/usePersistentState";
import type { Layout } from "./types";

const positive = z.number().positive();

/** Keeps a stand-in for a quantity another sheet owns. */
const confirmOwnedAtom = atom(
  null,
  (_get, set, key: OwnedKey, value: number) => {
    if (key === "wingDihedralDeg") set(a.wingDihedralDegAtom, value);
    else if (key === "wingTwistDeg") set(a.wingTwistDegAtom, value);
    else set(a[(key + "Atom") as keyof typeof a] as a.ProvisionalAtom, value);
  }
);

export function useLayout(projectId: string): Layout {
  const design = useAtomValue(layoutDesignAtom);
  const [choices, set] = usePersistentState<LayoutChoices>(
    layoutChoicesKey(projectId),
    {}
  );
  const [draft, edit] = useState<string | null>(null);
  const setLength = useSetAtom(a.fuselageLengthOverrideMAtom);
  const [drafts, editSizes] = useState<SharedSizes["drafts"]>({});
  const storeSize = useSetAtom(setLayoutInputAtom);
  const setCommitted = useSetAtom(a.committedStagesAtom);
  const confirm = useSetAtom(confirmOwnedAtom);
  return useMemo(() => {
    const result = assemble(
      design,
      choices,
      (changes) =>
        set((now) => ({ ...now, entries: { ...now.entries, ...changes } })),
      {
        drafts,
        confirm,
        set: (key, raw, changed) => {
          editSizes((now) => ({ ...now, [key]: raw }));
          const parsed =
            raw === undefined ? null : parseLayoutInputText(key, raw);
          storeSize({ key, value: parsed?.ok ? parsed.value : null });
          // The gear drag was worked out from the tyre size before this one.
          if (changed && isDragLayoutInputKey(key))
            setCommitted((now) => (now.drag ? { ...now, drag: false } : now));
        },
      }
    );
    const body = result.sections[0];
    const proposed = decimal.pipe(positive).safeParse(draft);
    if (draft !== null) {
      body.fields.push({
        id: "length",
        label: "New overall length",
        unit: "m",
        hint: "Measure from nose to tail. Applying this value changes the length used by the other sheets.",
        value: draft,
        set: edit,
        error: proposed.success ? undefined : "Enter a positive length.",
      });
      if (proposed.success)
        body.actions?.push({
          label: "Apply length to design",
          run: () => {
            setLength(proposed.data);
            edit(null);
          },
        });
      body.actions?.push({ label: "Cancel", run: () => edit(null) });
    } else {
      body.actions?.push({ label: "Set overall length", run: () => edit("") });
      if (!design.estimate)
        body.actions?.push({
          label: "Use estimated length",
          run: () => setLength(null),
        });
    }
    return {
      ...result,
      setFinish: (finish) => set((now) => ({ ...now, finish })),
    };
  }, [
    choices,
    confirm,
    design,
    draft,
    drafts,
    set,
    setCommitted,
    setLength,
    storeSize,
  ]);
}
