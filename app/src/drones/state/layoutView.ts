import { atom, useStore } from "jotai";
import { useMemo } from "react";

import type { CameraMemory, SceneView, Skin } from "../ui/AircraftScene";

// These live in the store of the open study, so a page change keeps them and
// another study starts afresh. None of them is saved.

/** The view shared by the pages that draw the whole assembly. */
export const layoutViewAtom = atom<{ name: SceneView }>({ name: "3D" });
/** The part chosen on any of those pages, by its ID. */
export const selectedPartAtom = atom("");
export const layoutSkinAtom = atom<Skin>("glass");
/** How strongly the clear shell is drawn, in percent. */
export const shellPctAtom = atom(50);
/** Distance of the section cut right of the centreline, in mm. */
export const cutMmAtom = atom(0);
export const layoutShownAtom = atom({
  dimensions: true,
  propellers: true,
  hover: false,
  labels: true,
});

/** Which drawing the Fuselage page shows. */
export const fuselageDrawingAtom = atom<"sections" | "aircraft" | "inside">(
  "sections"
);

const posesAtom = atom<Partial<Record<SceneView, ReturnType<CameraMemory["get"]>>>>(
  {}
);

/** Camera positions a person has turned to, one for each view. */
export function useCameraMemory(): CameraMemory {
  const store = useStore();
  return useMemo(
    () => ({
      get: (view) => store.get(posesAtom)[view] ?? null,
      set: (view, pose) =>
        store.set(posesAtom, { ...store.get(posesAtom), [view]: pose }),
    }),
    [store]
  );
}
