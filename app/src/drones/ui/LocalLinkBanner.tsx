import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { parseLocalLinkQuery } from "../handoff/links";
import {
  hasChanges,
  openRevision,
  revisionLabel,
  revisionOf,
  saveRevision,
} from "../model/revisions";
import { useStudy } from "../state/StudyProvider";
import { Button, ButtonLink, Notice, Todo } from "./controls";

/**
 * Handles same-device local links carrying `?rev=<digest>`.
 * If the revision is stored locally, offers a safe one-click switch (keeping
 * unsaved edits first). If it is missing from this browser, explains the
 * portable file fallback.
 */
export function LocalLinkBanner() {
  const { study, update } = useStudy();
  const location = useLocation();
  const navigate = useNavigate();
  const [dismissedRev, setDismissedRev] = useState<string | null>(null);

  const { revisionId } = parseLocalLinkQuery(location.search);
  if (!revisionId || dismissedRev === revisionId) return null;
  if (study.draft.parent === revisionId && !hasChanges(study)) return null;

  const target = revisionOf(study, revisionId);

  const clearRevParam = () => {
    const params = new URLSearchParams(location.search);
    params.delete("rev");
    const nextSearch = params.toString();
    navigate(`${location.pathname}${nextSearch ? `?${nextSearch}` : ""}`, {
      replace: true,
    });
  };

  const handleOpen = async () => {
    if (!target) return;
    if (hasChanges(study)) {
      const keepCurrent = await saveRevision(study.draft);
      update((current) => openRevision(target)(keepCurrent(current)));
    } else {
      update(openRevision(target));
    }
    setDismissedRev(revisionId);
    clearRevParam();
  };

  return (
    <div className="z-30 mx-3 mt-2 lg:fixed lg:left-[236px] lg:right-[336px] lg:top-3 lg:mx-0 lg:mt-0">
      <div className="shadow-panel rounded-lg">
        {target ? (
          <Todo
            title={`Linked to revision ${revisionLabel(study, target.id)}`}
          >
            <p className="m-0">
              {hasChanges(study)
                ? "Your current draft has unsaved changes. Opening the linked revision will keep your current draft as a revision first."
                : "This link points to a kept revision on this device."}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button primary onClick={() => void handleOpen()}>
                Open revision {revisionLabel(study, target.id)}
              </Button>
              <Button
                onClick={() => {
                  setDismissedRev(revisionId);
                  clearRevParam();
                }}
              >
                Stay on current draft
              </Button>
            </div>
          </Todo>
        ) : (
          <Notice
            title="Linked revision not in this browser"
            actions={
              <>
                <ButtonLink to={`/drones/${study.id}/agent`}>
                  Import file
                </ButtonLink>
                <Button
                  onClick={() => {
                    setDismissedRev(revisionId);
                    clearRevParam();
                  }}
                >
                  Dismiss
                </Button>
              </>
            }
          >
            Revision {revisionId.slice(0, 10)} was not found in local storage.
            Links only transfer revisions on the same browser; import the
            portable study or agent revision file instead.
          </Notice>
        )}
      </div>
    </div>
  );
}
