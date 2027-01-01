import { useMemo, useState } from "react";

import { compareDrafts, comparisonToMarkdown } from "../handoff/compare";
import { controlSurfaces } from "../model/controlSurfaces";
import { geometryOf } from "../model/designFields";
import { equipment } from "../model/equipment";
import { useCompareRows } from "../state/useCompareRows";
import { useStudy } from "../state/StudyProvider";
import { CalculationGate } from "../ui/CalculationGate";
import { CompareTable } from "../ui/CompareTable";
import { Button, ButtonLink } from "../ui/controls";
import { PlanView, planReach } from "../ui/PlanView";
import { StepFrame } from "../ui/StepFrame";
import { Unavailable } from "../ui/Unavailable";

/** The current design beside the pinned revisions, drawn at one scale. */
export function CompareStep() {
  const { study } = useStudy();
  const rows = useCompareRows();
  const [copyNote, setCopyNote] = useState("");
  const { result } = rows[0].judged;
  const shapes = rows.map(({ id, label, judged: { draft } }) => {
    const geometry = geometryOf(draft);
    const parts = equipment(draft, geometry, null);
    return { id, label, geometry, controls: controlSurfaces(draft, geometry, parts) };
  });
  const reach = Math.max(
    ...shapes
      .filter(({ geometry }) => geometry.wing)
      .map(({ geometry }) => planReach(geometry)),
    0
  );
  const diffReport = useMemo(() => {
    if (rows.length < 2) return null;
    const pinned = rows[1];
    return compareDrafts(pinned.judged.draft, study.draft, {
      baseLabel: `Revision ${pinned.label}`,
      candidateLabel: "Current",
    });
  }, [rows, study.draft]);

  if (rows.length === 1)
    return (
      <StepFrame step="compare" title="Compare">
        <Unavailable>
          <p className="m-0 mb-4">
            Pin a revision to see it beside the current design.
          </p>
          <ButtonLink to={`/drones/${study.id}/revisions`}>
            Go to Revisions
          </ButtonLink>
        </Unavailable>
      </StepFrame>
    );
  return (
    <StepFrame step="compare" title="Compare">
      <ul
        aria-label="Plan views at one scale"
        className="m-0 grid list-none grid-cols-2 gap-x-8 gap-y-6 p-0 md:grid-cols-3"
      >
        {shapes.map(({ id, label, geometry, controls }) => (
          <li key={id}>
            <PlanView
              geometry={geometry}
              controls={controls}
              reach={reach}
              label={`${label} from above`}
            />
            <p className="m-0 mt-2 text-center font-medium text-ink">{label}</p>
          </li>
        ))}
      </ul>
      {result.status === "ok" ? (
        <CompareTable rows={rows} draft={study.draft} />
      ) : (
        <CalculationGate result={result} />
      )}
      {diffReport ? (
        <section className="studio-panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="m-0 text-[16px] font-semibold text-ink">
                Changes from {diffReport.baseLabel} to {diffReport.candidateLabel}
              </h2>
              <p className="m-0 mt-0.5 text-small text-ink-muted">
                {diffReport.choiceDiffs.length} changed entry(s),{" "}
                {diffReport.rules.resolved.length} resolved failure(s),{" "}
                {diffReport.rules.introduced.length} new failure(s),{" "}
                {diffReport.rules.stillUnknown.length} unknown check(s).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      comparisonToMarkdown(diffReport)
                    );
                    setCopyNote("Comparison copied");
                  } catch {
                    setCopyNote("Clipboard blocked");
                  }
                }}
              >
                Copy comparison
              </Button>
              {copyNote ? (
                <span role="status" className="text-small text-ink-muted">
                  {copyNote}
                </span>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}
    </StepFrame>
  );
}
