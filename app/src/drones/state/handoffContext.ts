import { atom } from "jotai";

import type { CameraPoseHint } from "../handoff/types";

export interface ActiveSelection {
  step: string;
  section?: string;
  partId?: string;
  partName?: string;
}

/**
 * Non-3D active selection published by pages such as Equipment and Fuselage so
 * copy-selection and agent handoff can include the current focus without
 * coupling to any 3D viewport code.
 */
export const activeSelectionAtom = atom<ActiveSelection | null>(null);

/**
 * Optional passive camera pose hint that a viewport owner may populate later.
 * Defaults to null when no camera bridge is active.
 */
export const cameraPoseHintAtom = atom<CameraPoseHint | null>(null);
