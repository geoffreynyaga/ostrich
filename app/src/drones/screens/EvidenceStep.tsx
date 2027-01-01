import { useMemo } from "react";

import { selectedHardware } from "../model/hardware";
import { evaluate } from "../model/evaluate";
import { evidenceFields } from "../model/evidenceFields";
import { toText } from "../model/fields";
import {
  evaluateRules,
  type RuleResult,
  type RuleStatus,
} from "../model/rulesRegistry";
import { useStudy } from "../state/StudyProvider";
import { CalculationGate } from "../ui/CalculationGate";
import { Notice } from "../ui/controls";
import { EntryRow } from "../ui/EntryRow";
import { EvidenceList } from "../ui/EvidenceList";
import { MassFigure } from "../ui/MassFigure";
import { StepFrame } from "../ui/StepFrame";

const STATUS_LABEL: Record<RuleStatus, string> = {
  fail: "Fail",
  unknown: "Unverified",
  warn: "Warning",
  pass: "Pass",
  "not-applicable": "Not applicable",
};

const STATUS_TONE: Record<RuleStatus, string> = {
  fail: "text-accent-dark font-semibold",
  unknown: "text-attention-line font-medium",
  warn: "text-attention-line font-medium",
  pass: "text-ink",
  "not-applicable": "text-ink-muted",
};

function formatMeasurement(rule: RuleResult): string {
  const m = rule.measurement;
  if (!m) return "";
  const unit = m.unit ? ` ${m.unit}` : "";
  const actual = m.actual !== null ? `${m.actual}${unit}` : "unknown";
  if (m.comparison === "info" || m.required === null) return `${m.quantity}: ${actual}`;
  if (m.comparison === "range" && m.requiredMax !== undefined && m.requiredMax !== null) {
    return `${actual} (allowed ${m.required} to ${m.requiredMax}${unit})`;
  }
  const op = m.comparison === ">=" ? "≥" : m.comparison === "<=" ? "≤" : "=";
  return `${actual} (required ${op} ${m.required}${unit})`;
}

export function EvidenceStep() {
  const { draft } = useStudy().study;
  const result = evaluate(draft);
  const ok = result.status === "ok" ? result : null;
  const diagnostics = useMemo(() => evaluateRules(draft, ok), [draft, ok]);
  const blocker = ok?.evidence.find((item) => item.blocksComparison);
  const activeRules = diagnostics.rules.filter(
    (r) => r.status !== "not-applicable"
  );
  const orderedRules = [
    ...activeRules.filter((r) => r.status === "fail"),
    ...activeRules.filter((r) => r.status === "unknown" && r.blocksMissionPass),
    ...activeRules.filter((r) => r.status === "warn"),
    ...activeRules.filter((r) => r.status === "unknown" && !r.blocksMissionPass),
    ...activeRules.filter((r) => r.status === "pass"),
  ];

  const verdictLabel =
    diagnostics.missionVerdict === "pass"
      ? "Verified pass"
      : diagnostics.missionVerdict === "fail"
        ? "Failed"
        : "Incomplete";

  return (
    <StepFrame
      step="evidence"
      title={ok ? diagnostics.verdictSummary : "Evidence"}
      summary={[
        {
          label: "Mission verdict",
          value: ok && verdictLabel,
          over: ok ? diagnostics.missionVerdict === "fail" : false,
        },
        {
          label: "Takeoff mass",
          value: ok && `${toText(ok.takeoffKg, 2)} kg`,
        },
        { label: "Battery", value: ok && `${toText(ok.batteryKg, 2)} kg` },
        ...(ok?.energy.fuel
          ? [
              {
                label: "Fuel",
                value: `${toText(ok.energy.fuel.loadedKg, 2)} kg`,
              },
            ]
          : []),
        {
          label: "Stalling speed",
          value: ok && `${toText(ok.stallKmh, 1)} km/h`,
        },
      ]}
      rail={evidenceFields(draft).map((field) => (
        <EntryRow key={field.id} field={field} />
      ))}
    >
      {result.status === "ok" ? (
        <div className="flex flex-col gap-8">
          {!diagnostics.canClaimMissionPass ? (
            <Notice
              title={
                diagnostics.missionVerdict === "fail"
                  ? "Design does not pass the mission"
                  : "Mission pass cannot be claimed yet"
              }
            >
              {diagnostics.verdictSummary} Blocking rule IDs:{" "}
              {diagnostics.blockingRuleIds.join(", ")}.
            </Notice>
          ) : null}
          {blocker ? (
            <Notice title="Not ready to compare">
              {blocker.label} is not checked, so this design cannot be compared
              with others.
            </Notice>
          ) : null}

          <section aria-labelledby="engineering-rules-heading">
            <h2
              id="engineering-rules-heading"
              className="m-0 mb-2 text-lead font-semibold text-ink"
            >
              Engineering rules and diagnostics
            </h2>
            <p className="m-0 mb-4 text-copy text-ink-muted">
              {diagnostics.counts.fail} failed, {diagnostics.counts.unknown}{" "}
              unverified ({diagnostics.unknownBlockingRuleIds.length} blocking),{" "}
              {diagnostics.counts.warn} warnings, {diagnostics.counts.pass}{" "}
              passed.
            </p>
            <ul className="m-0 max-w-[920px] list-none p-0">
              {orderedRules.map((rule) => {
                const measured = formatMeasurement(rule);
                return (
                  <li
                    key={rule.ruleId}
                    className="border-b border-studio-fill py-3 text-copy leading-[1.5]"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <span className="font-medium text-ink">
                        {rule.title}
                      </span>
                      <span className="flex items-center gap-3 text-small">
                        <code className="text-ink-muted">{rule.ruleId}</code>
                        <span className={STATUS_TONE[rule.status]}>
                          {STATUS_LABEL[rule.status]}
                          {rule.status === "unknown" && rule.blocksMissionPass
                            ? " (blocking)"
                            : ""}
                        </span>
                      </span>
                    </div>
                    <p className="m-0 mt-1 text-ink-body">{rule.summary}</p>
                    <p className="m-0 mt-1 text-small text-ink-muted">
                      {measured ? `${measured} · ` : ""}
                      {rule.parts.length
                        ? `Parts: ${rule.parts.join(", ")} · `
                        : ""}
                      Source: {rule.provenance.source}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>

          <details className="max-w-[860px]">
            <summary className="cursor-pointer text-copy font-medium text-ink">
              Legacy evidence summary
            </summary>
            <div className="mt-4">
              <EvidenceList items={result.evidence} />
            </div>
          </details>

          <MassFigure items={result.items} />
          <p className="m-0 max-w-[68ch] text-copy leading-[1.6] text-ink-muted">
            {result.rounds === 0 ? (
              <>
                Using {selectedHardware(draft)?.name}. Installed mass includes
                one pack and one motor, propeller and controller per drive.
                Static test points cannot establish sustained thrust in flight.
              </>
            ) : (
              <>
                {result.energy.fuel ? "Mass, fuel" : "Mass"} and battery were
                solved together in {result.rounds} rounds, until the mass
                changed by less than one part in a billion.
              </>
            )}
          </p>
        </div>
      ) : (
        <CalculationGate result={result} />
      )}
    </StepFrame>
  );
}
