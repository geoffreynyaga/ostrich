import { APP_WRITTEN, SECTIONS } from "../guide/agentGuide";
import { fieldsOf } from "../model/requirements";
import {
  digestOf,
  hasChanges,
  PIN_LIMIT,
  readStudyFile,
  revisionOf,
  saveRevision,
} from "../model/revisions";
import type { Draft, StudyRecord } from "../model/study";
import { compareDrafts, type DraftComparisonReport } from "./compare";
import {
  HANDOFF_PACKAGE_FORMAT,
  RETURN_REVISION_FORMAT,
  returnedRevisionSchema,
  type CandidateDraftPreview,
  type RevisionHandoffMeta,
  type RevisionOperation,
} from "./types";

const DOCUMENTED_KEYS = new Set<string>([
  ...SECTIONS.flatMap(({ entries }) => entries.map(({ id }) => id)),
  ...APP_WRITTEN,
]);

const EQUIPMENT_KEY_PATTERN =
  /^equipment\.[a-zA-Z0-9_-]+\.(x|y|z|length|width|height|fitted)$/;

function isRecognizedKey(key: string, liveKeys: ReadonlySet<string>): boolean {
  return (
    liveKeys.has(key) ||
    DOCUMENTED_KEYS.has(key) ||
    EQUIPMENT_KEY_PATTERN.test(key)
  );
}

function applyOperations(
  baseDraft: Draft,
  operations: RevisionOperation[]
): Draft {
  const choices = { ...baseDraft.choices };
  const provisional = new Set(baseDraft.provisional);

  for (const op of operations) {
    if (op.op === "set") {
      choices[op.key] = op.value;
      provisional.delete(op.key);
    } else if (op.op === "propose") {
      choices[op.key] = op.value;
      provisional.add(op.key);
    } else if (op.op === "clear") {
      delete choices[op.key];
      provisional.delete(op.key);
    }
  }

  return {
    ...baseDraft,
    choices,
    provisional: [...provisional],
  };
}

function enforceLocks(
  currentDraft: Draft,
  candidateDraft: Draft
): { safeDraft: Draft; blockedLockedKeys: string[] } {
  const locked = new Set(currentDraft.locked);
  if (locked.size === 0) {
    return {
      safeDraft: {
        ...candidateDraft,
        locked: [...currentDraft.locked],
      },
      blockedLockedKeys: [],
    };
  }

  const blockedLockedKeys: string[] = [];
  const nextChoices = { ...candidateDraft.choices };
  const nextProvisional = new Set(candidateDraft.provisional);

  for (const key of locked) {
    const before = currentDraft.choices[key];
    const after = candidateDraft.choices[key];
    if (before !== after) {
      blockedLockedKeys.push(key);
      if (before === undefined) delete nextChoices[key];
      else nextChoices[key] = before;
      if (currentDraft.provisional.includes(key)) nextProvisional.add(key);
      else nextProvisional.delete(key);
    }
  }

  return {
    safeDraft: {
      ...candidateDraft,
      choices: nextChoices,
      provisional: [...nextProvisional],
      locked: [...currentDraft.locked],
    },
    blockedLockedKeys,
  };
}

function inspectKeys(draft: Draft) {
  const activeFields = fieldsOf(draft);
  const liveKeys = new Set(activeFields.map((field) => field.id));
  const choiceFields = new Map(
    activeFields
      .filter((field) => field.kind === "choice")
      .map((field) => [field.id, field])
  );

  const unknownKeys: string[] = [];
  const invalidOptionKeys: { key: string; value: string }[] = [];

  for (const [key, value] of Object.entries(draft.choices)) {
    if (!isRecognizedKey(key, liveKeys)) {
      unknownKeys.push(key);
      continue;
    }
    const field = choiceFields.get(key);
    if (
      field &&
      field.kind === "choice" &&
      !field.options.some((opt) => opt.value === value)
    ) {
      invalidOptionKeys.push({ key, value });
    }
  }

  return { unknownKeys, invalidOptionKeys };
}

export interface ParsedRevisionInspection {
  preview: CandidateDraftPreview;
  comparison: DraftComparisonReport;
}

/**
 * Safely parses a returned agent revision, handoff package, or exported study
 * file against the currently open study, revalidates locally, checks locks and
 * unknown entries, and returns a side-by-side comparison before anything is saved.
 */
export async function inspectReturnedRevision(
  rawText: string,
  currentStudy: StudyRecord
): Promise<ParsedRevisionInspection> {
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    throw new Error("This file is not valid JSON.");
  }
  if (!raw || typeof raw !== "object") {
    throw new Error("Expected a JSON object describing a revision or study.");
  }

  const record = raw as Record<string, unknown>;
  let sourceFormat: CandidateDraftPreview["sourceFormat"];
  let incomingStudyId: string | null;
  let baseRevisionId: string | null;
  let summary: string;
  let author = "External agent";
  let focusStep = "equipment";
  let focusPartId: string | null = null;
  let visualReview: "pending" | "reviewed" = "pending";
  let notes: string[] = [];
  let proposedDraft: Draft;

  if (record.format === RETURN_REVISION_FORMAT) {
    const parsed = returnedRevisionSchema.safeParse(raw);
    if (!parsed.success) {
      const [firstIssue] = parsed.error.issues;
      throw new Error(
        `Invalid agent revision file: ${firstIssue?.message ?? "schema mismatch"}.`
      );
    }
    const { data } = parsed;
    sourceFormat = "ostrich-agent-revision";
    incomingStudyId = data.studyId ?? null;
    baseRevisionId = data.baseRevisionId ?? currentStudy.draft.parent;
    summary = data.summary;
    author = data.author || "External agent";
    focusStep = data.focusStep || "equipment";
    focusPartId = data.focusPartId || null;
    visualReview = data.visualReview;
    notes = data.notes;

    const baseRev = baseRevisionId
      ? revisionOf(currentStudy, baseRevisionId)
      : undefined;
    const baseDraft = baseRev?.draft ?? currentStudy.draft;
    proposedDraft = data.draft
      ? { ...data.draft, parent: baseRevisionId }
      : applyOperations(baseDraft, data.operations ?? []);
  } else if (record.format === HANDOFF_PACKAGE_FORMAT) {
    const files = record.files as Record<string, unknown> | undefined;
    const studyJson = files?.["study.json"];
    if (!studyJson || typeof studyJson !== "object") {
      throw new Error("This agent handoff package is missing files[\"study.json\"].");
    }
    const parsedStudy = await readStudyFile(JSON.stringify(studyJson));
    sourceFormat = "ostrich-agent-handoff";
    incomingStudyId = parsedStudy.id;
    baseRevisionId = parsedStudy.draft.parent ?? currentStudy.draft.parent;
    const manifest = record.manifest as Record<string, unknown> | undefined;
    const context = manifest?.context as Record<string, unknown> | undefined;
    summary = `Imported from handoff package (${parsedStudy.name})`;
    focusStep =
      typeof context?.step === "string" ? context.step : "equipment";
    focusPartId =
      typeof context?.partId === "string" ? context.partId : null;
    proposedDraft = parsedStudy.draft;
  } else if (record.format === "ostrich-drone-study") {
    const parsedStudy = await readStudyFile(rawText);
    sourceFormat = "ostrich-drone-study";
    incomingStudyId = parsedStudy.id;
    baseRevisionId = parsedStudy.draft.parent ?? currentStudy.draft.parent;
    summary = `Imported draft from ${parsedStudy.name}`;
    proposedDraft = parsedStudy.draft;
  } else {
    throw new Error(
      "Unsupported file format. Expected an Ostrich agent revision (ostrich-agent-revision), handoff package (ostrich-agent-handoff), or study export (ostrich-drone-study)."
    );
  }

  const { safeDraft, blockedLockedKeys } = enforceLocks(
    currentStudy.draft,
    proposedDraft
  );
  const { unknownKeys, invalidOptionKeys } = inspectKeys(safeDraft);

  const studyIdMatches =
    incomingStudyId === null || incomingStudyId === currentStudy.id;
  const warnings: string[] = [];

  if (!studyIdMatches) {
    warnings.push(
      `This file targets a different study ID (${incomingStudyId}). Review the changes carefully before importing into "${currentStudy.name}".`
    );
  }
  if (
    baseRevisionId &&
    baseRevisionId !== currentStudy.draft.parent &&
    !revisionOf(currentStudy, baseRevisionId)
  ) {
    warnings.push(
      "The revision was prepared from a base revision digest not found in this browser; changes will branch from your current design."
    );
  }
  if (blockedLockedKeys.length > 0) {
    warnings.push(
      `Protected ${blockedLockedKeys.length} locked entry(s) from being overwritten: ${blockedLockedKeys.join(", ")}.`
    );
  }
  if (unknownKeys.length > 0) {
    warnings.push(
      `Ignored or unrecognised choice key(s): ${unknownKeys.join(", ")}.`
    );
  }
  if (invalidOptionKeys.length > 0) {
    warnings.push(
      `Unrecognised option value(s): ${invalidOptionKeys
        .map(({ key, value }) => `${key}="${value}"`)
        .join(", ")}.`
    );
  }

  const comparison = compareDrafts(currentStudy.draft, safeDraft, {
    baseLabel: "Current design",
    candidateLabel: summary,
  });

  return {
    preview: {
      sourceFormat,
      studyIdMatches,
      incomingStudyId,
      baseRevisionId,
      summary,
      author,
      focusStep,
      focusPartId,
      visualReview,
      notes,
      candidateDraft: safeDraft,
      blockedLockedKeys,
      unknownKeys,
      invalidOptionKeys,
      warnings,
    },
    comparison,
  };
}

export interface AppliedRevisionResult {
  nextStudy: StudyRecord;
  originalRevisionId: string | null;
  importedRevisionId: string;
  meta: RevisionHandoffMeta;
}

/**
 * Applies a validated candidate revision non-destructively:
 * 1. Keeps the user's current unsaved draft as a revision first so nothing is lost.
 * 2. Saves the returned candidate as a new immutable revision with a real SHA-256 digest.
 * 3. Pins both revisions (when pin slots are available) for instant comparison.
 * 4. Opens the new revision as the active editable draft.
 */
export async function applyReturnedRevision(
  currentStudy: StudyRecord,
  preview: CandidateDraftPreview,
  options: {
    source?: RevisionHandoffMeta["source"];
    now?: Date;
  } = {}
): Promise<AppliedRevisionResult> {
  const now = options.now ?? new Date();
  let working = currentStudy;

  // Step 1: Preserve current working draft as a revision if it has unsaved changes.
  let originalRevisionId = working.draft.parent;
  if (
    hasChanges(working) ||
    (!originalRevisionId && Object.keys(working.draft.choices).length > 0)
  ) {
    const keepOriginal = await saveRevision(working.draft, now);
    working = keepOriginal(working);
    originalRevisionId = working.draft.parent;
  }

  // Step 2: Prepare candidate draft pointing to the preserved original revision.
  const candidateDraft: Draft = {
    choices: { ...preview.candidateDraft.choices },
    provisional: [...preview.candidateDraft.provisional],
    locked: [...working.draft.locked],
    parent: originalRevisionId,
  };

  const importedRevisionId = await digestOf(candidateDraft);
  const existing = revisionOf(working, importedRevisionId);
  const nextRevisions = existing
    ? working.revisions
    : [
        ...working.revisions,
        {
          id: importedRevisionId,
          createdAt: new Date(now.getTime() + 1).toISOString(),
          draft: candidateDraft,
        },
      ];

  // Step 3: Pin original revision so Compare immediately contrasts original vs returned.
  const nextPins = [...working.pins];
  if (
    originalRevisionId &&
    !nextPins.includes(originalRevisionId) &&
    nextPins.length < PIN_LIMIT
  ) {
    nextPins.push(originalRevisionId);
  }

  // Step 4: Activate candidate as the current editable draft continuing from the imported revision.
  const nextStudy: StudyRecord = {
    ...working,
    revisions: nextRevisions,
    pins: nextPins,
    draft: {
      ...candidateDraft,
      parent: importedRevisionId,
    },
  };

  const meta: RevisionHandoffMeta = {
    revisionId: importedRevisionId,
    baseRevisionId: originalRevisionId,
    summary: preview.summary,
    author: preview.author,
    source: options.source ?? "agent-file",
    importedAt: now.toISOString(),
    focusStep: preview.focusStep,
    focusPartId: preview.focusPartId ?? undefined,
    notes: preview.notes,
    visualReview: {
      equipment: preview.visualReview === "reviewed",
      fuselage: preview.visualReview === "reviewed",
      updatedAt: now.toISOString(),
    },
  };

  return {
    nextStudy,
    originalRevisionId,
    importedRevisionId,
    meta,
  };
}

/**
 * Extracts a standalone StudyRecord when importing a file on the top-level
 * StudyList page (supports ostrich-drone-study and ostrich-agent-handoff).
 */
export async function readPortableStudyOrPackage(
  rawText: string
): Promise<StudyRecord> {
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    throw new Error("This file is not a drone study export.");
  }
  if (
    raw &&
    typeof raw === "object" &&
    (raw as Record<string, unknown>).format === HANDOFF_PACKAGE_FORMAT
  ) {
    const files = (raw as Record<string, unknown>).files as
      | Record<string, unknown>
      | undefined;
    const studyJson = files?.["study.json"];
    if (!studyJson) {
      throw new Error("This agent handoff package does not contain study.json.");
    }
    return readStudyFile(JSON.stringify(studyJson));
  }
  return readStudyFile(rawText);
}
