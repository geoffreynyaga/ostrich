import { useAtomValue } from "jotai";
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { comparisonToMarkdown, type DraftComparisonReport, type NumericDelta } from "../handoff/compare";
import { buildLocalLinks } from "../handoff/links";
import {
  buildHandoffPackage,
  buildScopedCopy,
  stepLabelOf,
} from "../handoff/packageBuilder";
import {
  getRevisionHandoffMeta,
  isVisualReviewComplete,
  saveRevisionHandoffMeta,
  updateVisualReview,
} from "../handoff/reviewStore";
import {
  applyReturnedRevision,
  inspectReturnedRevision,
  type ParsedRevisionInspection,
} from "../handoff/revisionImport";
import type { CopyScope, RevisionHandoffMeta, RuleEvaluation } from "../handoff/types";
import {
  openRevision,
  revisionLabel,
  revisionOf,
} from "../model/revisions";
import { activeSelectionAtom, cameraPoseHintAtom } from "../state/handoffContext";
import { assemblyAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";
import { Button, ButtonLink, Notice, Todo } from "../ui/controls";
import { downloadFile, downloadJson } from "../ui/download";
import { PanelSection, StepFrame } from "../ui/StepFrame";

type HandoffSection = "share" | "import" | "rules" | "mcp";

const SECTIONS: { id: HandoffSection; label: string }[] = [
  { id: "share", label: "Copy and package" },
  { id: "import", label: "Import revision" },
  { id: "rules", label: "Rules and checks" },
  { id: "mcp", label: "Local MCP" },
];

const SCOPES: { id: CopyScope; label: string; note: string }[] = [
  { id: "mission", label: "Mission", note: "Requirements, payload, altitude, time and mission conflicts" },
  { id: "page", label: "Last visited page", note: "Entries and unresolved checks for the active step" },
  { id: "selection", label: "Selection", note: "Selected part pose, size, mass and related rules" },
  { id: "study", label: "Whole study", note: "Agent guide plus complete editable study.json" },
];

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "ostrich-study"
  );
}

function fmtDeltaCell(
  d: NumericDelta,
  unit: string,
  decimals = 2
): { before: string; after: string; diff: string } {
  const fmt = (value: number | null) =>
    value === null ? "Not known" : `${value.toFixed(decimals)} ${unit}`;
  const diff =
    d.delta === null
      ? "—"
      : `${d.delta >= 0 ? "+" : ""}${d.delta.toFixed(decimals)} ${unit}`;
  return { before: fmt(d.before), after: fmt(d.after), diff };
}

function statusBadge(status: RuleEvaluation["status"]) {
  if (status === "fail")
    return "rounded bg-accent-wash px-2 py-0.5 text-small font-semibold text-accent-dark";
  if (status === "warning")
    return "rounded bg-attention-wash px-2 py-0.5 text-small font-semibold text-ink";
  if (status === "unknown")
    return "rounded bg-studio-trough px-2 py-0.5 text-small font-medium text-ink-body";
  return "rounded bg-studio-fill px-2 py-0.5 text-small font-medium text-ink-muted";
}

function ComparisonDeltaPanel({ report }: { report: DraftComparisonReport }) {
  const rows = [
    { label: "Takeoff mass", ...fmtDeltaCell(report.massKg.takeoff, "kg", 3) },
    { label: "Battery mass", ...fmtDeltaCell(report.massKg.battery, "kg", 3) },
    { label: "Mission energy", ...fmtDeltaCell(report.energyWh, "Wh", 1) },
    { label: "Stall speed", ...fmtDeltaCell(report.stallKmh, "km/h", 1) },
    { label: "Launch CG X", ...fmtDeltaCell(report.cgLaunchXMm, "mm", 1) },
    { label: "Launch CG Y", ...fmtDeltaCell(report.cgLaunchYMm, "mm", 1) },
    { label: "Static margin", ...fmtDeltaCell(report.staticMarginLaunchPct, "%", 1) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="studio-panel overflow-x-auto p-4">
        <h3 className="m-0 mb-2 text-[16px] font-semibold text-ink">
          Recalculated changes
        </h3>
        <table className="w-full border-collapse text-copy">
          <thead className="border-b border-studio-fill text-small text-ink-muted">
            <tr>
              <th className="py-2 pr-3 text-left font-medium">Measure</th>
              <th className="px-3 py-2 text-right font-medium">
                {report.baseLabel}
              </th>
              <th className="px-3 py-2 text-right font-medium">
                {report.candidateLabel}
              </th>
              <th className="py-2 pl-3 text-right font-medium">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-studio-fill last:border-b-0">
                <td className="py-2 pr-3 text-ink-body">{row.label}</td>
                <td className="px-3 py-2 text-right text-ink">{row.before}</td>
                <td className="px-3 py-2 text-right font-medium text-ink">
                  {row.after}
                </td>
                <td className="py-2 pl-3 text-right text-ink-muted">
                  {row.diff}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="studio-panel p-4">
        <h3 className="m-0 mb-2 text-[16px] font-semibold text-ink">
          Rule and conflict impact
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-md bg-studio-fill p-3">
            <div className="text-small text-ink-muted">Resolved</div>
            <div className="text-stat font-semibold text-ink">
              {report.rules.resolved.length}
            </div>
          </div>
          <div className="rounded-md bg-studio-fill p-3">
            <div className="text-small text-ink-muted">New failures</div>
            <div
              className={`text-stat font-semibold ${
                report.rules.introduced.length ? "text-accent-dark" : "text-ink"
              }`}
            >
              {report.rules.introduced.length}
            </div>
          </div>
          <div className="rounded-md bg-studio-fill p-3">
            <div className="text-small text-ink-muted">Remaining failures</div>
            <div
              className={`text-stat font-semibold ${
                report.rules.stillFailing.length
                  ? "text-accent-dark"
                  : "text-ink"
              }`}
            >
              {report.rules.stillFailing.length}
            </div>
          </div>
          <div className="rounded-md bg-studio-fill p-3">
            <div className="text-small text-ink-muted">Unknown checks</div>
            <div className="text-stat font-semibold text-ink">
              {report.rules.stillUnknown.length}
            </div>
          </div>
        </div>
        {report.rules.resolved.length > 0 ? (
          <div className="mt-3">
            <div className="text-small font-semibold text-ink">Resolved</div>
            <ul className="m-0 mt-1 list-disc pl-5 text-copy text-ink-body">
              {report.rules.resolved.map((item) => (
                <li key={`${item.ruleId}-${item.message}`}>{item.message}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {report.rules.introduced.length > 0 ? (
          <div className="mt-3">
            <div className="text-small font-semibold text-accent-dark">
              Newly introduced failures
            </div>
            <ul className="m-0 mt-1 list-disc pl-5 text-copy text-ink-body">
              {report.rules.introduced.map((item) => (
                <li key={`${item.ruleId}-${item.message}`}>{item.message}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <div className="studio-panel overflow-x-auto p-4">
        <h3 className="m-0 mb-2 text-[16px] font-semibold text-ink">
          Changed entries ({report.choiceDiffs.length})
        </h3>
        {report.choiceDiffs.length === 0 ? (
          <p className="m-0 text-ink-muted">
            No entry values changed compared to your current draft.
          </p>
        ) : (
          <table className="w-full border-collapse text-copy">
            <thead className="border-b border-studio-fill text-small text-ink-muted">
              <tr>
                <th className="py-2 pr-3 text-left font-medium">Entry</th>
                <th className="px-3 py-2 text-right font-medium">Before</th>
                <th className="py-2 pl-3 text-right font-medium">After</th>
              </tr>
            </thead>
            <tbody>
              {report.choiceDiffs.map((diff) => (
                <tr
                  key={diff.key}
                  className="border-b border-studio-fill last:border-b-0"
                >
                  <td className="py-2 pr-3 text-ink">
                    {diff.label}
                    <span className="ml-2 text-small text-ink-muted">
                      {diff.key}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right text-ink-muted">
                    {diff.before ?? "Not set"}
                  </td>
                  <td className="py-2 pl-3 text-right font-medium text-ink">
                    {diff.after ?? "Cleared"}
                    {diff.provisionalAfter ? (
                      <span className="ml-2 rounded bg-attention-wash px-1.5 py-0.5 text-small font-normal text-ink">
                        Estimate
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/** Non-3D agent handoff, versioned packaging, safe revision import and local MCP setup. */
export function AgentHandoffStep() {
  const { study, starts, update } = useStudy();
  const result = useAtomValue(assemblyAtom);
  const selection = useAtomValue(activeSelectionAtom);
  const cameraPose = useAtomValue(cameraPoseHintAtom);
  const [section, setSection] = useState<HandoffSection>("share");
  const [scope, setScope] = useState<CopyScope>("study");
  const [copyFormat, setCopyFormat] = useState<"markdown" | "json">("markdown");
  const [copyStatus, setCopyStatus] = useState<string>("");
  const [rawImport, setRawImport] = useState<string>("");
  const [inspection, setInspection] = useState<ParsedRevisionInspection | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [appliedInfo, setAppliedInfo] = useState<{
    originalRevisionId: string | null;
    importedRevisionId: string;
    focusStep: string;
    focusPartId: string | null;
    comparison: DraftComparisonReport;
  } | null>(null);
  const [reviewMetaVersion, setReviewMetaVersion] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);

  const context = useMemo(
    () => ({
      step: selection?.step && selection.step !== "agent" ? selection.step : "equipment",
      stepLabel: stepLabelOf(
        selection?.step && selection.step !== "agent" ? selection.step : "equipment"
      ),
      section: selection?.section,
      partId: selection?.partId,
      partName: selection?.partName,
      cameraPose,
    }),
    [selection, cameraPose]
  );

  const handoffPackage = useMemo(
    () => buildHandoffPackage(study, { starts, result, scope, context }),
    [study, starts, result, scope, context]
  );

  const scopedCopy = useMemo(
    () => buildScopedCopy(scope, study, { starts, result, context }),
    [scope, study, starts, result, context]
  );

  const currentReviewMeta: RevisionHandoffMeta | null = useMemo(() => {
    void reviewMetaVersion;
    return getRevisionHandoffMeta(study.id, study.draft.parent);
  }, [study.id, study.draft.parent, reviewMetaVersion]);

  const rulesDoc = handoffPackage.files["rules.json"];
  const resultsDoc = handoffPackage.files["results.json"];
  const { links } = handoffPackage.manifest;
  const slug = slugify(study.name);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(label);
    } catch {
      setCopyStatus("This browser blocked copying. Download the file instead.");
    }
  };

  const runInspect = async (text: string) => {
    setImportError(null);
    setAppliedInfo(null);
    if (!text.trim()) {
      setInspection(null);
      return;
    }
    try {
      const checked = await inspectReturnedRevision(text, study);
      setInspection(checked);
    } catch (error) {
      setInspection(null);
      setImportError(
        error instanceof Error ? error.message : "Could not read this file."
      );
    }
  };

  const handleFilePicked = async (file: File) => {
    const text = await file.text();
    setRawImport(text);
    await runInspect(text);
  };

  const handleCommitImport = async () => {
    if (!inspection) return;
    try {
      const applied = await applyReturnedRevision(study, inspection.preview, {
        source: "agent-file",
      });
      saveRevisionHandoffMeta(study.id, applied.meta);
      update(() => applied.nextStudy);
      setAppliedInfo({
        originalRevisionId: applied.originalRevisionId,
        importedRevisionId: applied.importedRevisionId,
        focusStep: inspection.preview.focusStep,
        focusPartId: inspection.preview.focusPartId,
        comparison: inspection.comparison,
      });
      setInspection(null);
      setRawImport("");
      setReviewMetaVersion((v) => v + 1);
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : "Could not save revision."
      );
    }
  };

  const handleRevertToOriginal = () => {
    if (!appliedInfo?.originalRevisionId) return;
    const original = revisionOf(study, appliedInfo.originalRevisionId);
    if (!original) return;
    update(openRevision(original));
    setAppliedInfo(null);
  };

  const handleToggleVisualReview = (
    view: "equipment" | "fuselage",
    checked: boolean
  ) => {
    if (!study.draft.parent) return;
    updateVisualReview(study.id, study.draft.parent, { [view]: checked });
    setReviewMetaVersion((v) => v + 1);
  };

  const pendingVisualReview =
    currentReviewMeta && !isVisualReviewComplete(currentReviewMeta);

  const mcpCommand = `npx -y ostrich-mcp --dir /path/to/ostrich-handoff`;
  const claudeMcpConfig = JSON.stringify(
    {
      mcpServers: {
        ostrich: {
          command: "npx",
          args: ["-y", "ostrich-mcp", "--dir", "/path/to/ostrich-handoff"],
        },
      },
    },
    null,
    2
  );

  const alerts = (
    <>
      {pendingVisualReview ? (
        <Todo title="Visual review pending">
          <p className="m-0">
            This revision came from {currentReviewMeta.author} (
            {currentReviewMeta.summary}). Inspect both Equipment and Fuselage
            before marking it reviewed.
          </p>
          <div className="mt-2.5 flex flex-col gap-1.5 text-small text-ink">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={currentReviewMeta.visualReview.equipment}
                onChange={(event) =>
                  handleToggleVisualReview("equipment", event.target.checked)
                }
              />
              <span>
                Reviewed in{" "}
                <Link
                  className="font-medium text-ink underline"
                  to={
                    buildLocalLinks({
                      studyId: study.id,
                      step: "equipment",
                      partId: currentReviewMeta.focusPartId ?? null,
                    }).sameDevicePath
                  }
                >
                  Equipment
                </Link>
              </span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={currentReviewMeta.visualReview.fuselage}
                onChange={(event) =>
                  handleToggleVisualReview("fuselage", event.target.checked)
                }
              />
              <span>
                Reviewed in{" "}
                <Link
                  className="font-medium text-ink underline"
                  to={`/drones/${study.id}/fuselage`}
                >
                  Fuselage
                </Link>
              </span>
            </label>
          </div>
        </Todo>
      ) : null}
    </>
  );

  let overallSummaryLabel = `${rulesDoc.summary.unknown} unknown`;
  if (resultsDoc.overallStatus === "pass")
    overallSummaryLabel = "All checked rules met";
  else if (resultsDoc.overallStatus === "fail")
    overallSummaryLabel = `${rulesDoc.summary.fail} failed`;

  return (
    <StepFrame
      step="agent"
      title="Agent handoff and reporting"
      note="Package the study for an external agent using your own account, import returned editable revisions safely, and compare recalculated mass, balance and rule checks."
      sections={{
        options: SECTIONS,
        value: section,
        onChange: setSection,
      }}
      alerts={pendingVisualReview ? alerts : null}
      summary={[
        {
          label: "Overall check status",
          value: overallSummaryLabel,
          over: resultsDoc.overallStatus === "fail",
        },
        {
          label: "Active revision",
          value: study.draft.parent
            ? `Revision ${revisionLabel(study, study.draft.parent)}`
            : "Working draft",
        },
        {
          label: "Visual review",
          value: pendingVisualReview ? "Pending" : "Reviewed or manual",
        },
      ]}
      after={
        <>
          <PanelSection
            title="Download package"
            hint={{
              label: "Versioned agent package",
              body: "Includes study.json, schema.json, rules.json, results.json and AGENT.md generated from the same definitions Ostrich runs locally.",
            }}
          >
            <div className="flex flex-col gap-2">
              <Button
                primary
                className="w-full"
                onClick={() =>
                  downloadJson(`${slug}.agent-package.json`, handoffPackage)
                }
              >
                Download complete package
              </Button>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  onClick={() =>
                    downloadJson(
                      `${slug}.study.json`,
                      handoffPackage.files["study.json"]
                    )
                  }
                >
                  study.json
                </Button>
                <Button
                  onClick={() =>
                    downloadJson(
                      `${slug}.schema.json`,
                      handoffPackage.files["schema.json"]
                    )
                  }
                >
                  schema.json
                </Button>
                <Button
                  onClick={() =>
                    downloadJson(
                      `${slug}.rules.json`,
                      handoffPackage.files["rules.json"]
                    )
                  }
                >
                  rules.json
                </Button>
                <Button
                  onClick={() =>
                    downloadJson(
                      `${slug}.results.json`,
                      handoffPackage.files["results.json"]
                    )
                  }
                >
                  results.json
                </Button>
                <Button
                  className="col-span-2"
                  onClick={() =>
                    downloadFile(
                      `${slug}.AGENT.md`,
                      new Blob([handoffPackage.files["AGENT.md"]], {
                        type: "text/markdown;charset=utf-8",
                      })
                    )
                  }
                >
                  AGENT.md
                </Button>
              </div>
            </div>
          </PanelSection>
          <PanelSection title="Local link">
            <p className="m-0 mb-2 text-small text-ink-body">
              Opens this study and revision in the same browser.
            </p>
            <Button
              className="w-full"
              onClick={() =>
                void copyText(
                  links.sameDeviceUrl ?? links.sameDevicePath,
                  "Local link copied"
                )
              }
            >
              Copy local link
            </Button>
            <p className="m-0 mt-2 text-small text-ink-muted">
              {links.crossDeviceFallback}
            </p>
          </PanelSection>
        </>
      }
    >
      {section === "share" ? (
        <div className="flex flex-col gap-5">
          <div className="studio-panel p-5">
            <h2 className="m-0 text-[18px] font-semibold text-ink">
              Choose scope to copy
            </h2>
            <p className="m-0 mt-1 text-copy text-ink-body">
              Includes the active revision ID, page context, selected part when
              set, and unresolved checks.
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {SCOPES.map((item) => {
                const active = scope === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setScope(item.id)}
                    className={`rounded-md p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink ${
                      active
                        ? "bg-studio-panel ring-2 ring-ink"
                        : "bg-studio-fill hover:bg-studio-rule"
                    }`}
                  >
                    <div className="font-semibold text-ink">
                      {item.label}
                      {item.id === "selection" && context.partName
                        ? ` (${context.partName})`
                        : ""}
                    </div>
                    <div className="mt-0.5 text-small text-ink-muted">
                      {item.note}
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Copy format"
                className="inline-flex rounded-md bg-studio-trough p-0.5"
              >
                {(["markdown", "json"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setCopyFormat(fmt)}
                    className={`rounded px-3 py-1.5 text-small font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink ${
                      copyFormat === fmt
                        ? "bg-studio-panel text-ink"
                        : "text-ink-body hover:text-ink"
                    }`}
                  >
                    {fmt === "markdown" ? "Markdown brief" : "JSON"}
                  </button>
                ))}
              </div>
              <Button
                primary
                onClick={() =>
                  void copyText(
                    copyFormat === "markdown"
                      ? scopedCopy.markdown
                      : JSON.stringify(scopedCopy.json, null, 2),
                    `Copied ${scope} (${copyFormat})`
                  )
                }
              >
                Copy {scope}
              </Button>
              <Button
                onClick={() =>
                  void copyText(
                    handoffPackage.files["AGENT.md"],
                    "Copied AGENT.md"
                  )
                }
              >
                Copy AGENT.md
              </Button>
              {copyStatus ? (
                <span role="status" className="text-small text-ink-muted">
                  {copyStatus}
                </span>
              ) : null}
            </div>
          </div>

          <div className="studio-panel p-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="m-0 text-[16px] font-semibold text-ink">
                Preview ({scopedCopy.title})
              </h3>
              <span className="text-small text-ink-muted">
                Package format v{handoffPackage.version}
              </span>
            </div>
            <pre className="m-0 max-h-[420px] overflow-auto rounded-md bg-studio-fill p-4 font-[ui-monospace,monospace] text-small text-ink whitespace-pre-wrap">
              {copyFormat === "markdown"
                ? scopedCopy.markdown
                : JSON.stringify(scopedCopy.json, null, 2)}
            </pre>
          </div>
        </div>
      ) : null}

      {section === "import" ? (
        <div className="flex flex-col gap-5">
          {appliedInfo ? (
            <div className="flex flex-col gap-4">
              <Todo title="Revision imported and opened for editing">
                <p className="m-0">
                  Saved as{" "}
                  <strong>
                    revision {revisionLabel(study, appliedInfo.importedRevisionId)}
                  </strong>
                  . Your previous design was preserved
                  {appliedInfo.originalRevisionId
                    ? ` as revision ${revisionLabel(study, appliedInfo.originalRevisionId)} and pinned for comparison`
                    : ""}
                  . Visual review of Equipment and Fuselage remains pending
                  until you inspect them.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <ButtonLink
                    primary
                    to={
                      buildLocalLinks({
                        studyId: study.id,
                        step: appliedInfo.focusStep || "equipment",
                        partId: appliedInfo.focusPartId,
                      }).sameDevicePath
                    }
                  >
                    {appliedInfo.focusPartId
                      ? `Open ${appliedInfo.focusPartId} in ${stepLabelOf(appliedInfo.focusStep || "equipment")}`
                      : `Open ${stepLabelOf(appliedInfo.focusStep || "equipment")}`}
                  </ButtonLink>
                  <ButtonLink to={`/drones/${study.id}/compare`}>
                    Compare revisions
                  </ButtonLink>
                  <Button
                    onClick={() =>
                      void copyText(
                        comparisonToMarkdown(appliedInfo.comparison),
                        "Comparison report copied"
                      )
                    }
                  >
                    Copy comparison
                  </Button>
                  {appliedInfo.originalRevisionId ? (
                    <Button onClick={handleRevertToOriginal}>
                      Revert to original
                    </Button>
                  ) : null}
                </div>
              </Todo>
              <ComparisonDeltaPanel report={appliedInfo.comparison} />
            </div>
          ) : null}

          <div className="studio-panel p-5">
            <h2 className="m-0 text-[18px] font-semibold text-ink">
              Import a returned editable revision
            </h2>
            <p className="m-0 mt-1 text-copy text-ink-body">
              Accepts an Ostrich agent revision file (
              <code>ostrich-agent-revision</code>), a handoff package (
              <code>ostrich-agent-handoff</code>), or a portable study export (
              <code>ostrich-drone-study</code>). Ostrich recalculates every
              figure locally and keeps your original revision before opening the
              new one.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                primary
                onClick={() => fileInput.current?.click()}
              >
                Choose revision file
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                aria-label="Returned revision JSON file"
                className="sr-only"
                onChange={(event) => {
                  const [file] = event.target.files ?? [];
                  if (file) void handleFilePicked(file);
                  event.target.value = "";
                }}
              />
              <Button onClick={() => void runInspect(rawImport)}>
                Revalidate pasted JSON
              </Button>
              {rawImport ? (
                <Button
                  onClick={() => {
                    setRawImport("");
                    setInspection(null);
                    setImportError(null);
                  }}
                >
                  Clear
                </Button>
              ) : null}
            </div>
            <label className="mt-4 block text-small font-medium text-ink">
              Or paste returned JSON
              <textarea
                value={rawImport}
                onChange={(event) => setRawImport(event.target.value)}
                rows={7}
                placeholder='{"format": "ostrich-agent-revision", "version": 1, "summary": "...", "operations": [...]}'
                className="mt-1.5 w-full rounded-md bg-studio-fill p-3 font-[ui-monospace,monospace] text-small text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
              />
            </label>
          </div>

          {importError ? <Notice>{importError}</Notice> : null}

          {inspection ? (
            <div className="flex flex-col gap-4">
              {inspection.preview.warnings.length > 0 ? (
                <Notice title="Review warnings before importing">
                  <ul className="m-0 list-disc pl-5">
                    {inspection.preview.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </Notice>
              ) : null}
              <div className="studio-panel p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="m-0 text-[18px] font-semibold text-ink">
                      {inspection.preview.summary}
                    </h3>
                    <p className="m-0 mt-1 text-small text-ink-muted">
                      Source format: {inspection.preview.sourceFormat}, author:{" "}
                      {inspection.preview.author}, visual review:{" "}
                      {inspection.preview.visualReview}
                    </p>
                    {inspection.preview.notes.length > 0 ? (
                      <ul className="m-0 mt-2 list-disc pl-5 text-copy text-ink-body">
                        {inspection.preview.notes.map((note) => (
                          <li key={note}>{note}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button go onClick={() => void handleCommitImport()}>
                      Import as new editable revision
                    </Button>
                    <Button onClick={() => setInspection(null)}>Cancel</Button>
                  </div>
                </div>
              </div>
              <ComparisonDeltaPanel report={inspection.comparison} />
            </div>
          ) : null}
        </div>
      ) : null}

      {section === "rules" ? (
        <div className="flex flex-col gap-5">
          <div className="studio-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="m-0 text-[18px] font-semibold text-ink">
                  Rules adapter output
                </h2>
                <p className="m-0 mt-1 text-small text-ink-muted">
                  Provider: {rulesDoc.provider.id} v{rulesDoc.provider.version}.
                  Unmodelled engineering checks stay marked as unknown and never
                  report as a pass.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-small">
                <span className={statusBadge("fail")}>
                  {rulesDoc.summary.fail} failed
                </span>
                <span className={statusBadge("warning")}>
                  {rulesDoc.summary.warning} warnings
                </span>
                <span className={statusBadge("unknown")}>
                  {rulesDoc.summary.unknown} unknown
                </span>
                <span className={statusBadge("pass")}>
                  {rulesDoc.summary.pass} passed
                </span>
              </div>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-copy">
                <thead className="border-b border-studio-fill text-small text-ink-muted">
                  <tr>
                    <th className="py-2 pr-3 text-left font-medium">Status</th>
                    <th className="px-3 py-2 text-left font-medium">Rule</th>
                    <th className="px-3 py-2 text-left font-medium">Parts</th>
                    <th className="px-3 py-2 text-right font-medium">
                      Actual / required gap
                    </th>
                    <th className="py-2 pl-3 text-left font-medium">
                      Finding and source
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...rulesDoc.evaluations]
                    .sort((a, b) => {
                      const order = { fail: 0, warning: 1, unknown: 2, pass: 3 };
                      return order[a.status] - order[b.status];
                    })
                    .map((item) => (
                      <tr
                        key={`${item.ruleId}-${item.parts.join(",")}-${item.message}`}
                        className="border-b border-studio-fill align-top last:border-b-0"
                      >
                        <td className="py-2.5 pr-3">
                          <span className={statusBadge(item.status)}>
                            {item.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-medium text-ink">
                          {item.title}
                        </td>
                        <td className="px-3 py-2.5 text-small text-ink-body">
                          {item.parts.length ? item.parts.join(", ") : "—"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right text-small text-ink">
                          {item.actualGapMm !== null ||
                          item.requiredGapMm !== null
                            ? `${item.actualGapMm !== null ? `${item.actualGapMm} mm` : "—"} / ${item.requiredGapMm !== null ? `${item.requiredGapMm} mm` : "—"}`
                            : "—"}
                        </td>
                        <td className="py-2.5 pl-3 text-ink-body">
                          <div>{item.message}</div>
                          <div className="mt-0.5 text-small text-ink-muted">
                            {item.source}
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="studio-panel p-5">
            <h3 className="m-0 text-[16px] font-semibold text-ink">
              Not modelled yet ({rulesDoc.notModelled.length})
            </h3>
            <p className="m-0 mt-1 text-small text-ink-muted">
              Included in rules.json and AGENT.md so external agents do not
              assume these details are solved.
            </p>
            <ul className="m-0 mt-3 grid list-disc gap-x-6 gap-y-1 pl-5 text-small text-ink-body sm:grid-cols-2">
              {rulesDoc.notModelled.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {section === "mcp" ? (
        <div className="flex flex-col gap-5">
          <div className="studio-panel p-5">
            <h2 className="m-0 text-[18px] font-semibold text-ink">
              Connection status
            </h2>
            <p className="m-0 mt-1 text-copy text-ink-body">
              Ostrich embeds no AI models and asks for no subscription keys.
              Connect your own external agent via portable files or the local
              stdio MCP server.
            </p>
            <dl className="m-0 mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-md bg-studio-fill p-3">
                <dt className="text-small text-ink-muted">File exchange</dt>
                <dd className="m-0 mt-1 font-semibold text-ink">Ready</dd>
                <p className="m-0 mt-1 text-small text-ink-body">
                  Copy brief, download versioned package, and import returned
                  revisions locally.
                </p>
              </div>
              <div className="rounded-md bg-studio-fill p-3">
                <dt className="text-small text-ink-muted">Local MCP server</dt>
                <dd className="m-0 mt-1 font-semibold text-ink">
                  Standalone npm CLI
                </dd>
                <p className="m-0 mt-1 text-small text-ink-body">
                  Bundled Node 20+ CLI (ostrich-mcp) with zero runtime
                  dependencies; runs locally via npx against a handoff folder.
                </p>
              </div>
              <div className="rounded-md bg-studio-fill p-3">
                <dt className="text-small text-ink-muted">Screen inspection</dt>
                <dd className="m-0 mt-1 font-semibold text-ink">
                  Manual review required
                </dd>
                <p className="m-0 mt-1 text-small text-ink-body">
                  Returned revisions stay marked pending until you inspect
                  Equipment and Fuselage.
                </p>
              </div>
            </dl>
          </div>

          <div className="studio-panel p-5">
            <h3 className="m-0 text-[16px] font-semibold text-ink">
              Run the local MCP server
            </h3>
            <p className="m-0 mt-1 text-copy text-ink-body">
              1. Export your study or agent package into a local folder (for
              example <code>~/ostrich-handoff</code>).
              <br />
              2. Point your MCP client (Claude Code, Codex, Antigravity or any
              stdio MCP client) at the server below.
              <br />
              3. When the agent finishes, import the returned{" "}
              <code>*.agent-revision.json</code> or{" "}
              <code>*.study.json</code> file in the Import revision tab.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code className="rounded bg-studio-fill px-3 py-2 font-[ui-monospace,monospace] text-small text-ink">
                {mcpCommand}
              </code>
              <Button
                onClick={() => void copyText(mcpCommand, "MCP command copied")}
              >
                Copy command
              </Button>
            </div>
            <h4 className="m-0 mt-4 text-copy font-semibold text-ink">
              Client MCP configuration snippet
            </h4>
            <pre className="m-0 mt-2 overflow-x-auto rounded-md bg-studio-fill p-4 font-[ui-monospace,monospace] text-small text-ink">
              {claudeMcpConfig}
            </pre>
            <div className="mt-2 flex items-center gap-2">
              <Button
                onClick={() =>
                  void copyText(claudeMcpConfig, "MCP config copied")
                }
              >
                Copy JSON snippet
              </Button>
              {copyStatus ? (
                <span role="status" className="text-small text-ink-muted">
                  {copyStatus}
                </span>
              ) : null}
            </div>
            <p className="m-0 mt-3 text-small text-ink-muted">
              To run a local development build from source instead of the
              published npm package, run{" "}
              <code>bun --cwd app/packages/ostrich-mcp run build</code> and{" "}
              <code>node app/packages/ostrich-mcp/dist/ostrich-mcp.mjs --dir /path/to/ostrich-handoff</code>
              .
            </p>
          </div>
        </div>
      ) : null}
    </StepFrame>
  );
}
