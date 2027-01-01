import type { HandoffLinkInfo } from "./types";

export interface LocalLinkTarget {
  studyId: string;
  step?: string;
  revisionId?: string | null;
  partId?: string | null;
  section?: string | null;
  origin?: string;
}

export interface ParsedLocalLinkQuery {
  revisionId: string | null;
  partId: string | null;
  section: string | null;
}

/**
 * Builds a same-device link to a study step, optional revision, and optional
 * selected part, paired with an explicit cross-device file fallback message.
 */
export function buildLocalLinks({
  studyId,
  step = "equipment",
  revisionId = null,
  partId = null,
  section = null,
  origin,
}: LocalLinkTarget): HandoffLinkInfo {
  const params = new URLSearchParams();
  if (revisionId) params.set("rev", revisionId);
  if (partId) params.set("part", partId);
  if (section) params.set("section", section);
  const query = params.toString();
  const safeStep = step.replace(/^\/+/, "") || "equipment";
  const sameDevicePath = `/drones/${encodeURIComponent(studyId)}/${safeStep}${
    query ? `?${query}` : ""
  }`;
  const resolvedOrigin =
    origin ??
    (typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : undefined);

  return {
    sameDevicePath,
    sameDeviceUrl: resolvedOrigin ? `${resolvedOrigin}${sameDevicePath}` : null,
    crossDeviceFallback:
      "A link only opens data saved in the same browser on this device. To move this revision to another browser or machine, export the portable study.json or agent package file and import it there.",
  };
}

/** Reads `?rev=`, `?part=`, and `?section=` from a query string. */
export function parseLocalLinkQuery(search: string): ParsedLocalLinkQuery {
  const params = new URLSearchParams(search);
  const clean = (key: string) => {
    const value = params.get(key)?.trim();
    return value ? value : null;
  };
  return {
    revisionId: clean("rev"),
    partId: clean("part"),
    section: clean("section"),
  };
}
