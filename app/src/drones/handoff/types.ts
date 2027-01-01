import { z } from "zod";

import { draftSchema, type Draft, type StudyRecord } from "../model/study";

export const HANDOFF_PACKAGE_FORMAT = "ostrich-agent-handoff" as const;
export const HANDOFF_PACKAGE_VERSION = 1 as const;
export const RESULTS_SCHEMA_VERSION = 1 as const;
export const RULES_SCHEMA_VERSION = 1 as const;
export const STUDY_SCHEMA_CONTRACT_VERSION = 1 as const;
export const RETURN_REVISION_FORMAT = "ostrich-agent-revision" as const;
export const RETURN_REVISION_VERSION = 1 as const;

export type CopyScope = "mission" | "page" | "selection" | "study";

export interface CameraPoseHint {
  view?: string;
  yawDeg?: number;
  pitchDeg?: number;
  targetMm?: [number, number, number];
}

export interface WorkspaceSelectionContext {
  step: string;
  stepLabel: string;
  section?: string;
  partId?: string;
  partName?: string;
  cameraPose?: CameraPoseHint | null;
}

export type RuleCategory =
  | "clearance"
  | "structure"
  | "propulsion"
  | "balance"
  | "energy"
  | "mission"
  | "serviceability"
  | "payload"
  | "control";

export type RuleStatus = "pass" | "warning" | "fail" | "unknown";
export type RuleSeverity = "error" | "warning" | "info";

export interface RuleDefinition {
  id: string;
  title: string;
  category: RuleCategory;
  severity: RuleSeverity;
  requiredGapMm: number | null;
  source: string;
  implemented: boolean;
  description: string;
}

export interface RuleEvaluation {
  ruleId: string;
  title: string;
  category: RuleCategory;
  status: RuleStatus;
  severity: RuleSeverity;
  parts: string[];
  actualGapMm: number | null;
  requiredGapMm: number | null;
  message: string;
  source: string;
}

export interface RulesDocument {
  format: "ostrich-rules";
  version: typeof RULES_SCHEMA_VERSION;
  provider: {
    id: string;
    version: number;
  };
  generatedAt: string;
  summary: {
    pass: number;
    warning: number;
    fail: number;
    unknown: number;
    total: number;
  };
  definitions: RuleDefinition[];
  evaluations: RuleEvaluation[];
  notModelled: string[];
}

export interface SchemaFieldContract {
  id: string;
  section: string;
  label: string;
  kind: "choice" | "number" | "sections" | "airfoil" | "text";
  unit?: string;
  optional: boolean;
  when?: string;
  hint: string;
  options?: { value: string; label: string; note?: string }[];
  bounds?: {
    integer?: boolean;
    min?: number;
    exclusiveMin?: number;
    max?: number;
    exclusiveMax?: number;
  };
  typical?: string;
  suggested?: string;
  source?: string;
}

export interface StudySchemaDocument {
  format: "ostrich-study-schema";
  version: typeof STUDY_SCHEMA_CONTRACT_VERSION;
  studySchemaVersion: 1;
  generatedAt: string;
  formats: {
    studyExport: "ostrich-drone-study";
    agentHandoff: typeof HANDOFF_PACKAGE_FORMAT;
    agentRevision: typeof RETURN_REVISION_FORMAT;
  };
  editingRules: string[];
  appWrittenKeys: string[];
  equipmentKeyPatterns: string[];
  fields: SchemaFieldContract[];
  derivedFields: { field: string; description: string }[];
  catalogues: {
    hardwareIds: string[];
    engineIds: string[];
    batteryIds: string[];
    liftSystemIds: string[];
  };
  returnRevisionSchema: Record<string, unknown>;
}

export interface UnresolvedCheck {
  id: string;
  step: string;
  kind: "missing-entry" | "invalid-entry" | "conflict" | "rule-fail" | "rule-unknown";
  message: string;
}

export interface ResultsDocument {
  format: "ostrich-results";
  version: typeof RESULTS_SCHEMA_VERSION;
  generatedAt: string;
  studyId: string;
  studyName: string;
  revisionId: string | null;
  evaluationStatus: "ok" | "blocked" | "failed" | "not-converged";
  /** Never "pass" when any check fails, blocks comparison, or remains unknown. */
  overallStatus: "pass" | "fail" | "incomplete";
  comparable: boolean;
  summary: {
    takeoffKg: number | null;
    loadedKg: number | null;
    batteryKg: number | null;
    stallKmh: number | null;
    drawnWh: number | null;
    launchCgMm: [number, number, number] | null;
    landingCgMm: [number, number, number] | null;
    staticMarginLaunchPct: number | null;
    staticMarginLandingPct: number | null;
  };
  evidence: {
    id: string;
    label: string;
    finding: "met" | "warning" | "not-met" | "not-checked";
    detail: string;
    blocksComparison: boolean;
  }[];
  rulesSummary: RulesDocument["summary"];
  unresolvedChecks: UnresolvedCheck[];
  failureMessage: string | null;
  derived: unknown;
}

export interface HandoffLinkInfo {
  sameDevicePath: string;
  sameDeviceUrl: string | null;
  crossDeviceFallback: string;
}

export interface HandoffPackage {
  format: typeof HANDOFF_PACKAGE_FORMAT;
  version: typeof HANDOFF_PACKAGE_VERSION;
  manifest: {
    createdAt: string;
    studyId: string;
    studyName: string;
    baseRevisionId: string | null;
    scope: CopyScope;
    context: WorkspaceSelectionContext;
    visualReviewRequired: ("equipment" | "fuselage")[];
    links: HandoffLinkInfo;
  };
  files: {
    "study.json": {
      format: "ostrich-drone-study";
      study: StudyRecord;
      derived: unknown;
    };
    "schema.json": StudySchemaDocument;
    "rules.json": RulesDocument;
    "results.json": ResultsDocument;
    "AGENT.md": string;
  };
}

export const revisionOperationSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("set"),
    key: z.string().min(1),
    value: z.string(),
    reason: z.string().optional(),
  }),
  z.object({
    op: z.literal("propose"),
    key: z.string().min(1),
    value: z.string(),
    reason: z.string().optional(),
  }),
  z.object({
    op: z.literal("clear"),
    key: z.string().min(1),
    reason: z.string().optional(),
  }),
]);

export type RevisionOperation = z.infer<typeof revisionOperationSchema>;

export const returnedRevisionSchema = z
  .object({
    format: z.literal(RETURN_REVISION_FORMAT),
    version: z.literal(RETURN_REVISION_VERSION),
    studyId: z.string().min(1).optional(),
    baseRevisionId: z.string().nullable().optional(),
    summary: z.string().trim().min(1).max(400).default("Returned agent revision"),
    author: z.string().trim().max(80).optional(),
    focusStep: z.string().trim().optional(),
    focusPartId: z.string().trim().optional(),
    visualReview: z.enum(["pending", "reviewed"]).default("pending"),
    notes: z.array(z.string()).default([]),
    savedViews: z
      .array(
        z.object({
          name: z.string(),
          step: z.string().optional(),
          note: z.string().optional(),
        })
      )
      .default([]),
    draft: draftSchema.optional(),
    operations: z.array(revisionOperationSchema).optional(),
  })
  .refine(
    (value) => value.draft !== undefined || (value.operations?.length ?? 0) > 0,
    "Provide either a full draft or at least one structured edit operation."
  );

export type ReturnedRevisionPayload = z.infer<typeof returnedRevisionSchema>;

export interface VisualReviewRecord {
  equipment: boolean;
  fuselage: boolean;
  updatedAt: string;
}

export interface RevisionHandoffMeta {
  revisionId: string;
  baseRevisionId: string | null;
  summary: string;
  author: string;
  source: "agent-file" | "agent-mcp" | "study-import";
  importedAt: string;
  focusStep?: string;
  focusPartId?: string;
  notes: string[];
  visualReview: VisualReviewRecord;
}

export interface CandidateDraftPreview {
  sourceFormat: "ostrich-agent-revision" | "ostrich-agent-handoff" | "ostrich-drone-study";
  studyIdMatches: boolean;
  incomingStudyId: string | null;
  baseRevisionId: string | null;
  summary: string;
  author: string;
  focusStep: string;
  focusPartId: string | null;
  visualReview: "pending" | "reviewed";
  notes: string[];
  candidateDraft: Draft;
  blockedLockedKeys: string[];
  unknownKeys: string[];
  invalidOptionKeys: { key: string; value: string }[];
  warnings: string[];
}
