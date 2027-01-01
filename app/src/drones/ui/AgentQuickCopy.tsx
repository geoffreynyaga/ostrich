import { useAtomValue, useStore } from "jotai";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { buildScopedCopy, stepLabelOf } from "../handoff/packageBuilder";
import type { CopyScope } from "../handoff/types";
import { activeSelectionAtom, cameraPoseHintAtom } from "../state/handoffContext";
import { assemblyAtom } from "../state/studySession";
import { useStudy } from "../state/StudyProvider";

const ACTION =
  "rounded-sm text-left font-medium text-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

const CHIP =
  "rounded bg-studio-fill px-2 py-1 text-left text-small font-medium text-ink hover:bg-studio-rule focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink";

/**
 * Compact copy-for-agent menu in the workspace sidebar so the designer can copy
 * the mission, current page, selected part, or whole study from any step.
 */
export function AgentQuickCopy({ onNavigate }: { onNavigate?: () => void }) {
  const { study, starts } = useStudy();
  const store = useStore();
  const selection = useAtomValue(activeSelectionAtom);
  const cameraPose = useAtomValue(cameraPoseHintAtom);
  const { pathname } = useLocation();
  const step = pathname.split("/")[3] ?? "design";
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<string>("");

  const copyScope = async (scope: CopyScope) => {
    const result = store.get(assemblyAtom);
    const activeContext =
      selection && selection.step === step
        ? {
            step,
            stepLabel: stepLabelOf(step),
            section: selection.section,
            partId: selection.partId,
            partName: selection.partName,
            cameraPose,
          }
        : {
            step,
            stepLabel: stepLabelOf(step),
            cameraPose,
          };

    const payload = buildScopedCopy(scope, study, {
      starts,
      result,
      context: activeContext,
    });

    try {
      await navigator.clipboard.writeText(payload.markdown);
      let label = "Whole study copied";
      if (scope === "mission") label = "Mission copied";
      else if (scope === "page") label = `${activeContext.stepLabel} page copied`;
      else if (scope === "selection") {
        label = activeContext.partName
          ? `${activeContext.partName} copied`
          : "Selection copied";
      }
      setStatus(label);
    } catch {
      setStatus("Clipboard blocked. Open Agent to download.");
    }
  };

  const selectedLabel =
    selection?.step === step && selection.partName
      ? `Selection (${selection.partName})`
      : "Selection";

  return (
    <div className="mt-2 border-t border-studio-fill pt-2 text-small">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={open}
          className={ACTION}
          onClick={() => setOpen((current) => !current)}
        >
          {open ? "Hide copy menu" : "Copy for agent"}
        </button>
        <Link
          to={`/drones/${study.id}/agent`}
          onClick={onNavigate}
          className={`${ACTION} text-ink-muted no-underline`}
        >
          Handoff
        </Link>
      </div>
      {open ? (
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            className={CHIP}
            onClick={() => void copyScope("mission")}
          >
            Mission
          </button>
          <button
            type="button"
            className={CHIP}
            onClick={() => void copyScope("page")}
          >
            This page
          </button>
          <button
            type="button"
            className={`${CHIP} col-span-2 truncate`}
            title={selectedLabel}
            onClick={() => void copyScope("selection")}
          >
            {selectedLabel}
          </button>
          <button
            type="button"
            className={`${CHIP} col-span-2`}
            onClick={() => void copyScope("study")}
          >
            Whole study brief
          </button>
        </div>
      ) : null}
      {status ? (
        <p role="status" className="m-0 mt-1.5 text-small text-ink-muted">
          {status}
        </p>
      ) : null}
    </div>
  );
}
