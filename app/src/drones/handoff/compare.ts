import { balanceCheck } from "../model/balanceCheck";
import { evaluate } from "../model/evaluate";
import { fieldsOf } from "../model/requirements";
import { startsOf } from "../model/starts";
import type { Draft } from "../model/study";
import { studyFile } from "../model/studyFile";
import { buildRulesDocument } from "./rulesAdapter";
import type { RuleEvaluation } from "./types";

export interface ChoiceDiffItem {
  key: string;
  label: string;
  kind: "added" | "changed" | "removed";
  before: string | null;
  after: string | null;
  provisionalAfter: boolean;
}

export interface NumericDelta {
  before: number | null;
  after: number | null;
  delta: number | null;
}

export interface DraftComparisonReport {
  baseLabel: string;
  candidateLabel: string;
  choiceDiffs: ChoiceDiffItem[];
  massKg: {
    takeoff: NumericDelta;
    loaded: NumericDelta;
    battery: NumericDelta;
  };
  energyWh: NumericDelta;
  stallKmh: NumericDelta;
  cgLaunchXMm: NumericDelta;
  cgLaunchYMm: NumericDelta;
  cgLaunchZMm: NumericDelta;
  staticMarginLaunchPct: NumericDelta;
  comparable: {
    before: boolean;
    after: boolean;
  };
  rules: {
    resolved: RuleEvaluation[];
    introduced: RuleEvaluation[];
    stillFailing: RuleEvaluation[];
    stillUnknown: RuleEvaluation[];
    beforeCounts: { pass: number; warning: number; fail: number; unknown: number };
    afterCounts: { pass: number; warning: number; fail: number; unknown: number };
  };
}

function deltaOf(before: number | null, after: number | null): NumericDelta {
  return {
    before,
    after,
    delta: before !== null && after !== null ? after - before : null,
  };
}

function ruleSignature(item: RuleEvaluation): string {
  return `${item.ruleId}|${item.parts.join(",")}|${item.message}`;
}

function snapshotDraft(draft: Draft) {
  const starts = startsOf(draft);
  const evaluation = evaluate(draft);
  const ok = evaluation.status === "ok" ? evaluation : null;
  const rules = buildRulesDocument({ draft, starts, evaluation });
  const exported = studyFile(
    {
      schema: 1,
      id: "compare-snapshot",
      name: "Compare snapshot",
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
      version: 0,
      draft,
      revisions: [],
      pins: [],
    },
    starts,
    ok
  );
  const balance = balanceCheck(draft, evaluation);
  const cgLaunchMm =
    exported.derived?.balance?.cgMm.launch ??
    (balance?.cgs[0]
      ? ([
          balance.cgs[0][0] * 1000,
          balance.cgs[0][1] * 1000,
          balance.cgs[0][2] * 1000,
        ] as [number, number, number])
      : null);

  return {
    ok,
    rules,
    cgLaunchMm,
    staticMarginLaunchPct:
      exported.derived?.balance?.staticMarginPct.launch ?? null,
    drawnWh: ok
      ? ok.energy.packs.reduce((sum, pack) => sum + pack.drawnWh, 0)
      : null,
  };
}

/**
 * Compares a base draft against a candidate draft using Ostrich's local
 * evaluation and the engineering rules adapter.
 */
export function compareDrafts(
  base: Draft,
  candidate: Draft,
  labels: { baseLabel?: string; candidateLabel?: string } = {}
): DraftComparisonReport {
  const baseLabel = labels.baseLabel ?? "Original";
  const candidateLabel = labels.candidateLabel ?? "Candidate";

  const labelById = new Map<string, string>();
  for (const field of [...fieldsOf(base), ...fieldsOf(candidate)]) {
    labelById.set(field.id, field.label);
  }

  const allKeys = [
    ...new Set([...Object.keys(base.choices), ...Object.keys(candidate.choices)]),
  ].sort();

  const choiceDiffs: ChoiceDiffItem[] = [];
  for (const key of allKeys) {
    const before = base.choices[key] ?? null;
    const after = candidate.choices[key] ?? null;
    if (before === after) continue;
    let kind: ChoiceDiffItem["kind"] = "changed";
    if (before === null) kind = "added";
    else if (after === null) kind = "removed";
    choiceDiffs.push({
      key,
      label: labelById.get(key) ?? key,
      kind,
      before,
      after,
      provisionalAfter: candidate.provisional.includes(key),
    });
  }

  const beforeSnap = snapshotDraft(base);
  const afterSnap = snapshotDraft(candidate);

  const beforeFails = beforeSnap.rules.evaluations.filter(
    (item) => item.status === "fail"
  );
  const afterFails = afterSnap.rules.evaluations.filter(
    (item) => item.status === "fail"
  );
  const beforeFailSigs = new Set(beforeFails.map(ruleSignature));
  const afterFailSigs = new Set(afterFails.map(ruleSignature));

  return {
    baseLabel,
    candidateLabel,
    choiceDiffs,
    massKg: {
      takeoff: deltaOf(
        beforeSnap.ok?.takeoffKg ?? null,
        afterSnap.ok?.takeoffKg ?? null
      ),
      loaded: deltaOf(
        beforeSnap.ok?.loadedKg ?? null,
        afterSnap.ok?.loadedKg ?? null
      ),
      battery: deltaOf(
        beforeSnap.ok?.batteryKg ?? null,
        afterSnap.ok?.batteryKg ?? null
      ),
    },
    energyWh: deltaOf(beforeSnap.drawnWh, afterSnap.drawnWh),
    stallKmh: deltaOf(
      beforeSnap.ok?.stallKmh ?? null,
      afterSnap.ok?.stallKmh ?? null
    ),
    cgLaunchXMm: deltaOf(
      beforeSnap.cgLaunchMm?.[0] ?? null,
      afterSnap.cgLaunchMm?.[0] ?? null
    ),
    cgLaunchYMm: deltaOf(
      beforeSnap.cgLaunchMm?.[1] ?? null,
      afterSnap.cgLaunchMm?.[1] ?? null
    ),
    cgLaunchZMm: deltaOf(
      beforeSnap.cgLaunchMm?.[2] ?? null,
      afterSnap.cgLaunchMm?.[2] ?? null
    ),
    staticMarginLaunchPct: deltaOf(
      beforeSnap.staticMarginLaunchPct,
      afterSnap.staticMarginLaunchPct
    ),
    comparable: {
      before: beforeSnap.ok?.comparable ?? false,
      after: afterSnap.ok?.comparable ?? false,
    },
    rules: {
      resolved: beforeFails.filter((item) => !afterFailSigs.has(ruleSignature(item))),
      introduced: afterFails.filter((item) => !beforeFailSigs.has(ruleSignature(item))),
      stillFailing: afterFails.filter((item) => beforeFailSigs.has(ruleSignature(item))),
      stillUnknown: afterSnap.rules.evaluations.filter(
        (item) => item.status === "unknown"
      ),
      beforeCounts: {
        pass: beforeSnap.rules.summary.pass,
        warning: beforeSnap.rules.summary.warning,
        fail: beforeSnap.rules.summary.fail,
        unknown: beforeSnap.rules.summary.unknown,
      },
      afterCounts: {
        pass: afterSnap.rules.summary.pass,
        warning: afterSnap.rules.summary.warning,
        fail: afterSnap.rules.summary.fail,
        unknown: afterSnap.rules.summary.unknown,
      },
    },
  };
}

function fmtDelta(d: NumericDelta, unit: string, decimals = 2): string {
  const fmt = (value: number | null) =>
    value === null ? "Not resolved" : `${value.toFixed(decimals)} ${unit}`;
  const diff =
    d.delta === null
      ? "n/a"
      : `${d.delta >= 0 ? "+" : ""}${d.delta.toFixed(decimals)} ${unit}`;
  return `${fmt(d.before)} -> ${fmt(d.after)} (${diff})`;
}

/** Formats a comparison report as plain-language Markdown. */
export function comparisonToMarkdown(report: DraftComparisonReport): string {
  const lines = [
    `# Comparison: ${report.baseLabel} vs ${report.candidateLabel}`,
    "",
    "## Key figures",
    "",
    `- Takeoff mass: ${fmtDelta(report.massKg.takeoff, "kg", 3)}`,
    `- Battery mass: ${fmtDelta(report.massKg.battery, "kg", 3)}`,
    `- Mission energy drawn: ${fmtDelta(report.energyWh, "Wh", 1)}`,
    `- Stall speed: ${fmtDelta(report.stallKmh, "km/h", 1)}`,
    `- Launch CG X: ${fmtDelta(report.cgLaunchXMm, "mm", 1)}`,
    `- Launch CG Y: ${fmtDelta(report.cgLaunchYMm, "mm", 1)}`,
    `- Launch CG Z: ${fmtDelta(report.cgLaunchZMm, "mm", 1)}`,
    `- Static margin: ${fmtDelta(report.staticMarginLaunchPct, "%", 1)}`,
    "",
    "## Rules and conflicts",
    "",
    `- Resolved failures: ${report.rules.resolved.length}`,
    `- New failures: ${report.rules.introduced.length}`,
    `- Remaining failures: ${report.rules.stillFailing.length}`,
    `- Unknown / unmodelled checks: ${report.rules.stillUnknown.length}`,
    "",
  ];

  if (report.rules.resolved.length) {
    lines.push("### Resolved", "");
    for (const item of report.rules.resolved) {
      lines.push(`- ${item.title}: ${item.message}`);
    }
    lines.push("");
  }

  if (report.rules.introduced.length) {
    lines.push("### Newly introduced failures", "");
    for (const item of report.rules.introduced) {
      lines.push(`- ${item.title}: ${item.message}`);
    }
    lines.push("");
  }

  if (report.choiceDiffs.length) {
    lines.push(`## Changed entries (${report.choiceDiffs.length})`, "");
    for (const diff of report.choiceDiffs) {
      lines.push(
        `- **${diff.label}** (\`${diff.key}\`): ${diff.before ?? "(unset)"} -> ${diff.after ?? "(removed)"}${diff.provisionalAfter ? " [estimate]" : ""}`
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}
