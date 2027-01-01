import type { RevisionHandoffMeta } from "./types";

const STORAGE_PREFIX = "ostrich.handoff.meta.v1:";

function storageKey(studyId: string): string {
  return `${STORAGE_PREFIX}${studyId}`;
}

function readAll(studyId: string): Record<string, RevisionHandoffMeta> {
  if (typeof window === "undefined" || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(storageKey(studyId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(
  studyId: string,
  records: Record<string, RevisionHandoffMeta>
): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(storageKey(studyId), JSON.stringify(records));
  } catch {
    // Ignore storage quota or private-mode errors gracefully.
  }
}

export function listRevisionHandoffMeta(
  studyId: string
): Record<string, RevisionHandoffMeta> {
  return readAll(studyId);
}

export function getRevisionHandoffMeta(
  studyId: string,
  revisionId: string | null
): RevisionHandoffMeta | null {
  if (!revisionId) return null;
  return readAll(studyId)[revisionId] ?? null;
}

export function saveRevisionHandoffMeta(
  studyId: string,
  meta: RevisionHandoffMeta
): void {
  const current = readAll(studyId);
  current[meta.revisionId] = meta;
  writeAll(studyId, current);
}

export function updateVisualReview(
  studyId: string,
  revisionId: string,
  patch: Partial<{ equipment: boolean; fuselage: boolean }>
): RevisionHandoffMeta | null {
  const current = readAll(studyId);
  const existing = current[revisionId];
  if (!existing) return null;
  const updated: RevisionHandoffMeta = {
    ...existing,
    visualReview: {
      equipment: patch.equipment ?? existing.visualReview.equipment,
      fuselage: patch.fuselage ?? existing.visualReview.fuselage,
      updatedAt: new Date().toISOString(),
    },
  };
  current[revisionId] = updated;
  writeAll(studyId, current);
  return updated;
}

export function isVisualReviewComplete(meta: RevisionHandoffMeta | null): boolean {
  if (!meta) return true;
  return meta.visualReview.equipment && meta.visualReview.fuselage;
}
