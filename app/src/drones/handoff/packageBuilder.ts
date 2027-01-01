import { z } from "zod";

import {
  APP_WRITTEN,
  DERIVED_FIELDS,
  SECTIONS,
  WHEN,
} from "../guide/agentGuide";
import { balanceCheck } from "../model/balanceCheck";
import { geometryOf } from "../model/designFields";
import { ENGINES } from "../model/engine";
import { drawnSize, equipment } from "../model/equipment";
import {
  evaluate,
  type Evaluation,
  type EvaluationResult,
} from "../model/evaluate";
import { middleOf, optionLabel, readChoice, type FieldSpec } from "../model/fields";
import { BATTERIES, HARDWARE } from "../model/hardware";
import { LIFT_SYSTEMS } from "../model/liftSystem";
import {
  fieldsOf,
  missionConflicts,
  openSteps,
  problemWith,
  requirementsOf,
} from "../model/requirements";
import { startsOf, roughMasses, type Starts } from "../model/starts";
import type { StudyRecord } from "../model/study";
import { studyFile } from "../model/studyFile";
import { STEPS, TOOLS } from "../steps";
import { buildLocalLinks } from "./links";
import { buildRulesDocument } from "./rulesAdapter";
import {
  HANDOFF_PACKAGE_FORMAT,
  HANDOFF_PACKAGE_VERSION,
  RESULTS_SCHEMA_VERSION,
  RETURN_REVISION_FORMAT,
  RETURN_REVISION_VERSION,
  STUDY_SCHEMA_CONTRACT_VERSION,
  returnedRevisionSchema,
  type CopyScope,
  type HandoffPackage,
  type ResultsDocument,
  type RulesDocument,
  type SchemaFieldContract,
  type StudySchemaDocument,
  type UnresolvedCheck,
  type WorkspaceSelectionContext,
} from "./types";

const STEP_LABELS = new Map(
  [...STEPS, ...TOOLS].map((step) => [step.path, step.label])
);

export function stepLabelOf(step: string): string {
  return STEP_LABELS.get(step) ?? (step ? step[0].toUpperCase() + step.slice(1) : "Study");
}

function boundsOf(field: Extract<FieldSpec, { kind: "number" }>) {
  const json = z.toJSONSchema(field.schema) as Record<string, unknown>;
  const bound = (key: string) => {
    const value = json[key];
    return typeof value === "number" && Math.abs(value) < 1e9 ? value : undefined;
  };
  const result = {
    ...(json.type === "integer" ? { integer: true } : {}),
    ...(bound("minimum") !== undefined ? { min: bound("minimum") } : {}),
    ...(bound("exclusiveMinimum") !== undefined
      ? { exclusiveMin: bound("exclusiveMinimum") }
      : {}),
    ...(bound("maximum") !== undefined ? { max: bound("maximum") } : {}),
    ...(bound("exclusiveMaximum") !== undefined
      ? { exclusiveMax: bound("exclusiveMaximum") }
      : {}),
  };
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Generates `schema.json` directly from Ostrich's live field definitions,
 * catalogues, and return-revision Zod schema so agent docs never drift from app rules.
 */
export function buildStudySchemaDocument(
  study?: StudyRecord,
  now = new Date()
): StudySchemaDocument {
  const liveFieldById = new Map<string, FieldSpec>();
  if (study) {
    for (const field of fieldsOf(study.draft)) {
      liveFieldById.set(field.id, field);
    }
  }

  const fields: SchemaFieldContract[] = SECTIONS.flatMap(({ title, entries }) =>
    entries.map((entry) => {
      const live = liveFieldById.get(entry.id);
      if (live?.kind === "choice") {
        return {
          id: live.id,
          section: title,
          label: live.label,
          kind: "choice",
          optional: Boolean(WHEN[live.id]),
          ...(WHEN[live.id] ? { when: WHEN[live.id] } : {}),
          hint: live.hint,
          options: live.options.map(({ value, label, note }) => ({
            value,
            label,
            note,
          })),
        };
      }
      if (live?.kind === "number") {
        const usual =
          typeof live.range === "object" ? middleOf(live.range) : undefined;
        return {
          id: live.id,
          section: title,
          label: live.label,
          kind: "number",
          ...(live.unit ? { unit: live.unit } : {}),
          optional: Boolean(live.optional || WHEN[live.id]),
          ...(WHEN[live.id] ? { when: WHEN[live.id] } : {}),
          hint: live.hint,
          bounds: boundsOf(live),
          ...(live.typical ? { typical: live.typical } : {}),
          ...((live.start ?? usual) !== undefined
            ? { suggested: String(live.start ?? usual) }
            : {}),
          ...(live.cite ? { source: live.cite } : {}),
        };
      }
      if (live?.kind === "sections" || live?.kind === "airfoil") {
        return {
          id: live.id,
          section: title,
          label: live.label,
          kind: live.kind,
          optional: Boolean(WHEN[live.id]),
          ...(WHEN[live.id] ? { when: WHEN[live.id] } : {}),
          hint: live.hint,
        };
      }
      return {
        id: entry.id,
        section: title,
        label: entry.about[0]?.split(".")[0] ?? entry.id,
        kind: "text",
        optional: true,
        ...(WHEN[entry.id] ? { when: WHEN[entry.id] } : {}),
        hint: entry.about.join(" "),
      };
    })
  );

  return {
    format: "ostrich-study-schema",
    version: STUDY_SCHEMA_CONTRACT_VERSION,
    studySchemaVersion: 1,
    generatedAt: now.toISOString(),
    formats: {
      studyExport: "ostrich-drone-study",
      agentHandoff: HANDOFF_PACKAGE_FORMAT,
      agentRevision: RETURN_REVISION_FORMAT,
    },
    editingRules: [
      "Every value in draft.choices must be a string, including numbers (for example \"16\", not 16).",
      "Put keys you suggested yourself in draft.provisional so Ostrich marks them as unconfirmed estimates.",
      "Do not modify keys listed in draft.locked.",
      "Never write calculated values into draft.choices, and ignore derived on import (Ostrich recalculates everything locally).",
      "When returning changes, prefer an ostrich-agent-revision file with structured operations or a draft; Ostrich will revalidate locally and save a new editable revision with a real SHA-256 digest.",
    ],
    appWrittenKeys: [...APP_WRITTEN],
    equipmentKeyPatterns: [
      "equipment.<partId>.x",
      "equipment.<partId>.y",
      "equipment.<partId>.z",
      "equipment.<partId>.length",
      "equipment.<partId>.width",
      "equipment.<partId>.height",
      "equipment.<optionalPartId>.fitted",
    ],
    fields,
    derivedFields: DERIVED_FIELDS.map(([field, description]) => ({
      field,
      description,
    })),
    catalogues: {
      hardwareIds: HARDWARE.map(({ id }) => id),
      engineIds: ENGINES.map(({ id }) => id),
      batteryIds: BATTERIES.map(({ id }) => id),
      liftSystemIds: LIFT_SYSTEMS.map(({ id }) => id),
    },
    returnRevisionSchema: z.toJSONSchema(returnedRevisionSchema) as Record<
      string,
      unknown
    >,
  };
}

function collectUnresolvedChecks(
  study: StudyRecord,
  rules: RulesDocument
): UnresolvedCheck[] {
  const checks: UnresolvedCheck[] = [];
  const { draft } = study;

  for (const field of fieldsOf(draft)) {
    const problem = problemWith(draft, field);
    if (!problem) continue;
    const isMissing =
      draft.choices[field.id] === undefined ||
      draft.provisional.includes(field.id);
    checks.push({
      id: `field.${field.id}`,
      step: field.step,
      kind: isMissing ? "missing-entry" : "invalid-entry",
      message: `${field.label}: ${problem}`,
    });
  }

  for (const conflict of missionConflicts(draft)) {
    checks.push({
      id: `conflict.${conflict.step}.${conflict.message.slice(0, 24)}`,
      step: conflict.step,
      kind: "conflict",
      message: conflict.message,
    });
  }

  for (const item of rules.evaluations) {
    if (item.status === "fail" || item.status === "unknown") {
      checks.push({
        id: `rule.${item.ruleId}`,
        step: item.category === "mission" ? "review" : "equipment",
        kind: item.status === "fail" ? "rule-fail" : "rule-unknown",
        message: `${item.title}: ${item.message}`,
      });
    }
  }

  return checks;
}

/** Builds the versioned `results.json` document from Ostrich's own evaluation. */
export function buildResultsDocument(
  study: StudyRecord,
  starts: Starts,
  result: EvaluationResult,
  rules: RulesDocument,
  now = new Date()
): ResultsDocument {
  const ok: Evaluation | null = result.status === "ok" ? result : null;
  const exported = studyFile(study, starts, ok);
  const balance = balanceCheck(study.draft, result);
  const derivedBalance = exported.derived?.balance;
  const unresolvedChecks = collectUnresolvedChecks(study, rules);
  const drawnWh = ok
    ? ok.energy.packs.reduce((sum, pack) => sum + pack.drawnWh, 0)
    : null;

  const hasFailures =
    result.status === "failed" ||
    rules.summary.fail > 0 ||
    (ok ? ok.evidence.some((item) => item.finding === "not-met") : false);

  const hasUnknownOrOpen =
    result.status !== "ok" ||
    !ok?.comparable ||
    rules.summary.unknown > 0 ||
    openSteps(study.draft).size > 0;

  let overallStatus: ResultsDocument["overallStatus"] = "pass";
  if (hasFailures) overallStatus = "fail";
  else if (hasUnknownOrOpen) overallStatus = "incomplete";

  return {
    format: "ostrich-results",
    version: RESULTS_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    studyId: study.id,
    studyName: study.name,
    revisionId: study.draft.parent,
    evaluationStatus: result.status,
    overallStatus,
    comparable: ok?.comparable ?? false,
    summary: {
      takeoffKg: ok?.takeoffKg ?? null,
      loadedKg: ok?.loadedKg ?? null,
      batteryKg: ok?.batteryKg ?? null,
      stallKmh: ok?.stallKmh ?? null,
      drawnWh,
      launchCgMm:
        derivedBalance?.cgMm.launch ??
        (balance?.cgs[0]
          ? [
              balance.cgs[0][0] * 1000,
              balance.cgs[0][1] * 1000,
              balance.cgs[0][2] * 1000,
            ]
          : null),
      landingCgMm:
        derivedBalance?.cgMm.landing ??
        (balance?.cgs[1]
          ? [
              balance.cgs[1][0] * 1000,
              balance.cgs[1][1] * 1000,
              balance.cgs[1][2] * 1000,
            ]
          : null),
      staticMarginLaunchPct: derivedBalance?.staticMarginPct.launch ?? null,
      staticMarginLandingPct: derivedBalance?.staticMarginPct.landing ?? null,
    },
    evidence: ok
      ? ok.evidence.map((item) => ({
          id: item.id,
          label: item.label,
          finding: item.finding,
          detail: item.detail,
          blocksComparison: Boolean(item.blocksComparison),
        }))
      : [],
    rulesSummary: rules.summary,
    unresolvedChecks,
    failureMessage: result.status === "failed" ? result.message : null,
    derived: exported.derived,
  };
}

/** Builds the study-specific `AGENT.md` instructions bundled in the handoff package. */
export function buildAgentGuideMarkdown(
  study: StudyRecord,
  context: WorkspaceSelectionContext,
  rules: RulesDocument,
  results: ResultsDocument,
  origin?: string
): string {
  const links = buildLocalLinks({
    studyId: study.id,
    step: context.step || "equipment",
    revisionId: study.draft.parent,
    partId: context.partId ?? null,
    origin,
  });

  const failingRules = rules.evaluations.filter((r) => r.status === "fail");
  const warningRules = rules.evaluations.filter((r) => r.status === "warning");
  const unknownRules = rules.evaluations.filter((r) => r.status === "unknown");

  const lines: string[] = [
    `# Ostrich agent handoff guide — ${study.name}`,
    "",
    "This package was exported from Ostrich using the same model, field definitions, and rules adapter that run in the app. All calculations are re-run locally when you return a revision.",
    "",
    "## Package contents",
    "",
    "- `study.json` — editable study inputs (`study.draft.choices`, `provisional`, `locked`) plus read-only `derived` geometry and part layout.",
    "- `schema.json` — versioned field definitions, units, allowed options, bounds, prerequisites, catalogues, and the return revision JSON schema.",
    "- `rules.json` — active rule definitions and structured evaluations (parts, actual gap, required gap, severity, source) plus unmodelled items.",
    "- `results.json` — calculated mass, CG, static margin, energy, evidence items, and unresolved checks.",
    "- `AGENT.md` — this guide.",
    "",
    "## Current context",
    "",
    `- Study name: ${study.name}`,
    `- Study ID: \`${study.id}\``,
    `- Base revision ID: ${study.draft.parent ? `\`${study.draft.parent}\`` : "None kept yet (working draft)"}`,
    `- Active page: ${context.stepLabel} (\`${context.step}\`)`,
    ...(context.section ? [`- Active section: \`${context.section}\``] : []),
    ...(context.partId
      ? [`- Selected part: ${context.partName ?? context.partId} (\`${context.partId}\`)`]
      : []),
    ...(context.cameraPose
      ? [`- Camera pose: \`${JSON.stringify(context.cameraPose)}\``]
      : ["- Camera pose: Not supplied"]),
    `- Overall status: **${results.overallStatus}** (${results.rulesSummary.fail} failed, ${results.rulesSummary.warning} warnings, ${results.rulesSummary.unknown} unknown/unchecked, ${results.rulesSummary.pass} passed)`,
    `- Locked entries: ${study.draft.locked.length ? study.draft.locked.map((k) => `\`${k}\``).join(", ") : "None"}`,
    "",
    "## Key figures",
    "",
    `- Takeoff mass: ${results.summary.takeoffKg !== null ? `${results.summary.takeoffKg.toFixed(3)} kg` : "Not resolved"}`,
    `- Battery mass: ${results.summary.batteryKg !== null ? `${results.summary.batteryKg.toFixed(3)} kg` : "Not resolved"}`,
    `- Mission energy drawn: ${results.summary.drawnWh !== null ? `${results.summary.drawnWh.toFixed(1)} Wh` : "Not resolved"}`,
    `- Stall speed: ${results.summary.stallKmh !== null ? `${results.summary.stallKmh.toFixed(1)} km/h` : "Not resolved"}`,
    `- Launch CG: ${results.summary.launchCgMm ? `${results.summary.launchCgMm.map((n) => n.toFixed(1)).join(", ")} mm` : "Not resolved"}`,
    `- Launch static margin: ${results.summary.staticMarginLaunchPct !== null ? `${results.summary.staticMarginLaunchPct.toFixed(1)}%` : "Not resolved"}`,
    "",
  ];

  if (failingRules.length > 0) {
    lines.push("## Failing rules and conflicts", "");
    for (const item of failingRules) {
      const gap =
        item.actualGapMm !== null || item.requiredGapMm !== null
          ? ` (actual: ${item.actualGapMm ?? "n/a"} mm, required: ${item.requiredGapMm ?? "n/a"} mm)`
          : "";
      const partsText = item.parts.length ? ` [${item.parts.join(", ")}]` : "";
      lines.push(`- **${item.title}**${partsText}${gap}: ${item.message} — _Source: ${item.source}_`);
    }
    lines.push("");
  }

  if (warningRules.length > 0) {
    lines.push("## Warnings", "");
    for (const item of warningRules) {
      lines.push(`- **${item.title}**: ${item.message} — _Source: ${item.source}_`);
    }
    lines.push("");
  }

  if (unknownRules.length > 0) {
    lines.push("## Unknown or unmodelled checks (never treat as a pass)", "");
    for (const item of unknownRules) {
      lines.push(`- **${item.title}**: ${item.message} — _Source: ${item.source}_`);
    }
    lines.push("");
  }

  lines.push(
    "## Editing rules",
    "",
    "1. Every value in `choices` is a string (e.g. `\"1.79\"`, not `1.79`). Check units and allowed options in `schema.json`.",
    "2. Put any newly suggested entry IDs into `provisional` (or use `{ \"op\": \"propose\", ... }`) so the human reviewer sees them as estimates until confirmed.",
    "3. Never change entries in `study.draft.locked`.",
    "4. Never invent calculated results or fake revision SHA-256 digests. Ostrich recalculates every check locally on import.",
    "5. If you cannot inspect the rendered Equipment and Fuselage views directly, set `\"visualReview\": \"pending\"` so Ostrich prompts the human reviewer before marking the revision reviewed.",
    "",
    "## How to return an editable revision",
    "",
    "Return a JSON file matching `ostrich-agent-revision` (version 1). The user imports it on the **Agent** page inside Ostrich (or via the local MCP tool `ostrich_propose_revision`). Ostrich keeps the original revision intact, revalidates locally, shows mass/CG/conflict deltas, and lets the user open, compare, or revert safely.",
    "",
    "```json",
    JSON.stringify(
      {
        format: RETURN_REVISION_FORMAT,
        version: RETURN_REVISION_VERSION,
        studyId: study.id,
        baseRevisionId: study.draft.parent,
        summary: "Describe what changed and why",
        author: "external-agent",
        focusStep: context.step || "equipment",
        ...(context.partId ? { focusPartId: context.partId } : {}),
        visualReview: "pending",
        notes: [
          "Explain key trade-offs and any checks still needing human visual inspection.",
        ],
        operations: [
          {
            op: "set",
            key: "equipment.payload.x",
            value: "165",
            reason: "Example structured edit",
          },
        ],
      },
      null,
      2
    ),
    "```",
    "",
    "## Local link and file fallback",
    "",
    `- Same-device link: \`${links.sameDeviceUrl ?? links.sameDevicePath}\``,
    `- Cross-device note: ${links.crossDeviceFallback}`,
    ""
  );

  return lines.join("\n");
}

/** Builds the complete versioned 5-file handoff package from existing Ostrich models. */
export function buildHandoffPackage(
  study: StudyRecord,
  options: {
    starts?: Starts;
    result?: EvaluationResult;
    scope?: CopyScope;
    context?: Partial<WorkspaceSelectionContext>;
    origin?: string;
    now?: Date;
  } = {}
): HandoffPackage {
  const now = options.now ?? new Date();
  const starts = options.starts ?? startsOf(study.draft);
  const result = options.result ?? evaluate(study.draft);
  const ok: Evaluation | null = result.status === "ok" ? result : null;
  const scope: CopyScope = options.scope ?? "study";
  const step = options.context?.step ?? "equipment";
  const context: WorkspaceSelectionContext = {
    step,
    stepLabel: options.context?.stepLabel ?? stepLabelOf(step),
    ...(options.context?.section ? { section: options.context.section } : {}),
    ...(options.context?.partId ? { partId: options.context.partId } : {}),
    ...(options.context?.partName ? { partName: options.context.partName } : {}),
    cameraPose: options.context?.cameraPose ?? null,
  };

  const exportedStudy = studyFile(study, starts, ok);
  const schemaDoc = buildStudySchemaDocument(study, now);
  const rulesDoc = buildRulesDocument(
    { draft: study.draft, starts, evaluation: result },
    now
  );
  const resultsDoc = buildResultsDocument(study, starts, result, rulesDoc, now);
  const agentMd = buildAgentGuideMarkdown(
    study,
    context,
    rulesDoc,
    resultsDoc,
    options.origin
  );
  const links = buildLocalLinks({
    studyId: study.id,
    step: context.step,
    revisionId: study.draft.parent,
    partId: context.partId ?? null,
    origin: options.origin,
  });

  return {
    format: HANDOFF_PACKAGE_FORMAT,
    version: HANDOFF_PACKAGE_VERSION,
    manifest: {
      createdAt: now.toISOString(),
      studyId: study.id,
      studyName: study.name,
      baseRevisionId: study.draft.parent,
      scope,
      context,
      visualReviewRequired: ["equipment", "fuselage"],
      links,
    },
    files: {
      "study.json": {
        ...exportedStudy,
        format: "ostrich-drone-study" as const,
      },
      "schema.json": schemaDoc,
      "rules.json": rulesDoc,
      "results.json": resultsDoc,
      "AGENT.md": agentMd,
    },
  };
}

export interface ScopedCopyPayload {
  scope: CopyScope;
  title: string;
  markdown: string;
  json: Record<string, unknown>;
}

/**
 * Produces clipboard-ready Markdown and structured JSON for one of four scopes:
 * mission, current page, active selection, or whole study.
 */
export function buildScopedCopy(
  scope: CopyScope,
  study: StudyRecord,
  options: {
    starts?: Starts;
    result?: EvaluationResult;
    context?: Partial<WorkspaceSelectionContext>;
    origin?: string;
    now?: Date;
  } = {}
): ScopedCopyPayload {
  const pkg = buildHandoffPackage(study, { ...options, scope });
  const { manifest, files } = pkg;
  const { context, links } = manifest;
  const starts = options.starts ?? startsOf(study.draft);
  const result = options.result ?? evaluate(study.draft);
  const ok = result.status === "ok" ? result : null;
  const rules = files["rules.json"];
  const results = files["results.json"];

  const headerLines = [
    `- Study: ${study.name} (\`${study.id}\`)`,
    `- Revision ID: ${study.draft.parent ? `\`${study.draft.parent}\`` : "working draft (no saved revision yet)"}`,
    `- Page: ${context.stepLabel} (\`${context.step}\`)`,
    ...(context.section ? [`- Section: \`${context.section}\``] : []),
    ...(context.partId
      ? [`- Selected part: ${context.partName ?? context.partId} (\`${context.partId}\`)`]
      : []),
    ...(context.cameraPose
      ? [`- Camera pose: \`${JSON.stringify(context.cameraPose)}\``]
      : []),
    `- Local link (same browser): \`${links.sameDeviceUrl ?? links.sameDevicePath}\``,
  ];

  if (scope === "mission") {
    const reqs = requirementsOf(starts.preview);
    const conflicts = missionConflicts(study.draft);
    const missionChoices = Object.fromEntries(
      reqs
        .filter(({ field }) => study.draft.choices[field.id] !== undefined)
        .map(({ field }) => [field.id, study.draft.choices[field.id]])
    );
    const json = {
      format: HANDOFF_PACKAGE_FORMAT,
      version: HANDOFF_PACKAGE_VERSION,
      scope: "mission",
      studyId: study.id,
      studyName: study.name,
      revisionId: study.draft.parent,
      context,
      requirements: reqs.map(({ field, value, problem }) => ({
        id: field.id,
        step: field.step,
        label: field.label,
        value,
        problem,
        estimated: study.draft.provisional.includes(field.id),
      })),
      choices: missionChoices,
      conflicts,
      unresolvedChecks: results.unresolvedChecks.filter((c) =>
        ["mission", "range", "altitude", "time", "payload", "launch", "layout", "review"].includes(c.step)
      ),
      links,
    };

    const md = [
      `# Ostrich mission brief — ${study.name}`,
      "",
      ...headerLines,
      "",
      "## Mission requirements",
      "",
      ...reqs.map(({ field, value, problem }) => {
        const flag = problem ? ` (${problem})` : "";
        return `- **${field.label}** (\`${field.id}\`): ${value ?? "Not set"}${flag}`;
      }),
      ...(conflicts.length
        ? [
            "",
            "## Mission conflicts",
            "",
            ...conflicts.map((c) => `- [${c.step}] ${c.message}`),
          ]
        : []),
      "",
    ].join("\n");

    return { scope, title: `Mission — ${study.name}`, markdown: md, json };
  }

  if (scope === "page") {
    const stepFields = fieldsOf(study.draft).filter(
      (field) => field.step === context.step
    );
    const entries = stepFields.map((field) => {
      const raw = study.draft.choices[field.id];
      let display: string | null = null;
      if (raw !== undefined) {
        display =
          field.kind === "choice"
            ? optionLabel(field, readChoice(study.draft, field))
            : `${raw}${field.kind === "number" && field.unit ? ` ${field.unit}` : ""}`;
      }
      return {
        id: field.id,
        label: field.label,
        raw: raw ?? null,
        display,
        problem: problemWith(study.draft, field),
        provisional: study.draft.provisional.includes(field.id),
        locked: study.draft.locked.includes(field.id),
      };
    });
    const pageUnresolved = results.unresolvedChecks.filter(
      (check) => check.step === context.step
    );

    const json = {
      format: HANDOFF_PACKAGE_FORMAT,
      version: HANDOFF_PACKAGE_VERSION,
      scope: "page",
      studyId: study.id,
      studyName: study.name,
      revisionId: study.draft.parent,
      context,
      entries,
      summary: results.summary,
      unresolvedChecks: pageUnresolved,
      relevantRules: rules.evaluations.filter((r) => r.status !== "pass"),
      links,
    };

    const md = [
      `# Ostrich page snapshot — ${context.stepLabel} (${study.name})`,
      "",
      ...headerLines,
      "",
      "## Entries on this page",
      "",
      ...(entries.length
        ? entries.map(
            (entry) =>
              `- **${entry.label}** (\`${entry.id}\`): ${entry.display ?? "Not set"}${entry.provisional ? " [estimate]" : ""}${entry.locked ? " [locked]" : ""}${entry.problem ? ` — ${entry.problem}` : ""}`
          )
        : ["- This page shows calculated or study-wide views without direct step fields."]),
      "",
      "## Unresolved checks",
      "",
      ...(pageUnresolved.length
        ? pageUnresolved.map((c) => `- ${c.message}`)
        : ["- No page-specific unresolved entries."]),
      "",
      `Overall study status: **${results.overallStatus}** (${rules.summary.fail} failed, ${rules.summary.warning} warnings, ${rules.summary.unknown} unknown).`,
      "",
    ].join("\n");

    return {
      scope,
      title: `${context.stepLabel} — ${study.name}`,
      markdown: md,
      json,
    };
  }

  if (scope === "selection") {
    const geometry = geometryOf(starts.preview);
    const parts = equipment(
      study.draft,
      geometry,
      ok,
      false,
      starts.preview,
      roughMasses(starts)
    );
    const selectedPart = context.partId
      ? parts.find((p) => p.id === context.partId) ?? null
      : null;

    const partChoices = context.partId
      ? Object.fromEntries(
          Object.entries(study.draft.choices).filter(
            ([key]) =>
              key.startsWith(`equipment.${context.partId}.`) ||
              (context.partId === "payload" && key.startsWith("payload"))
          )
        )
      : {};

    const relatedRules = selectedPart
      ? rules.evaluations.filter(
          (item) =>
            item.parts.includes(selectedPart.id) ||
            item.parts.includes(selectedPart.name) ||
            item.message.toLowerCase().includes(selectedPart.name.toLowerCase())
        )
      : rules.evaluations.filter((item) => item.status !== "pass").slice(0, 12);

    const partSummary = selectedPart
      ? {
          id: selectedPart.id,
          name: selectedPart.name,
          kind: selectedPart.kind,
          group: selectedPart.group,
          positionMm: selectedPart.point.map((m) => Math.round(m * 1000 * 10) / 10),
          sizeMm: drawnSize(selectedPart),
          massKg: selectedPart.kg,
          provisional: selectedPart.provisional,
          invalid: selectedPart.invalid,
        }
      : null;

    const json = {
      format: HANDOFF_PACKAGE_FORMAT,
      version: HANDOFF_PACKAGE_VERSION,
      scope: "selection",
      studyId: study.id,
      studyName: study.name,
      revisionId: study.draft.parent,
      context,
      selectedPart: partSummary,
      partChoices,
      relatedRules,
      summary: results.summary,
      links,
    };

    const md = [
      `# Ostrich selection — ${selectedPart?.name ?? context.section ?? context.stepLabel} (${study.name})`,
      "",
      ...headerLines,
      "",
      ...(partSummary
        ? [
            "## Selected part",
            "",
            `- ID: \`${partSummary.id}\` (${partSummary.kind}, ${partSummary.group})`,
            `- Position (X, Y, Z from wing root LE): ${partSummary.positionMm.join(", ")} mm`,
            `- Size (L × W × H): ${partSummary.sizeMm ? `${partSummary.sizeMm.join(" × ")} mm` : "Point mass / not sized"}`,
            `- Mass: ${partSummary.massKg !== null ? `${partSummary.massKg.toFixed(3)} kg` : "Not resolved"}`,
            "",
            "## Related rules and findings",
            "",
            ...(relatedRules.length
              ? relatedRules.map(
                  (r) => `- [${r.status}] **${r.title}**: ${r.message}`
                )
              : ["- No rule findings reference this part directly."]),
          ]
        : [
            "No individual equipment part is currently selected; included active page context and unresolved rules instead.",
            "",
            ...relatedRules.map((r) => `- [${r.status}] **${r.title}**: ${r.message}`),
          ]),
      "",
    ].join("\n");

    return {
      scope,
      title: `Selection (${selectedPart?.name ?? context.stepLabel}) — ${study.name}`,
      markdown: md,
      json,
    };
  }

  // Whole study scope
  const md = [
    files["AGENT.md"],
    "## Editable study.json",
    "",
    "```json",
    JSON.stringify(
      { format: "ostrich-drone-study", study: files["study.json"].study },
      null,
      2
    ),
    "```",
    "",
  ].join("\n");

  return {
    scope: "study",
    title: `Whole study — ${study.name}`,
    markdown: md,
    json: pkg as unknown as Record<string, unknown>,
  };
}
