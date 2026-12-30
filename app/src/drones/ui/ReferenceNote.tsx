import { Link } from "react-router-dom";
import { useMemo } from "react";
import { isLocked } from "../model/fields";
import { selectedLift, liftChecks, rotorCount, tiltsFront } from "../model/liftSystem";
import { installedPower } from "../model/powerSystem";
import { commercialOf, referenceOf } from "../model/referenceAirframes";
import { hasSizingEntries, resizeToMission } from "../model/resize";
import { startsOf } from "../model/starts";
import { useStudy } from "../state/StudyProvider";
import { Button } from "./controls";

export function ReferenceNote({ onResize }: { onResize: () => void }) {
  const {
    study: { draft, id },
    starts,
    update,
  } = useStudy();
  const frame = referenceOf(draft);
  const craft = commercialOf(draft);
  const name = frame?.name ?? craft?.name;
  const fixed = hasSizingEntries(draft);
  const target = useMemo(
    () =>
      name || fixed
        ? startsOf(resizeToMission(draft, name ? starts : undefined))
        : starts,
    [draft, fixed, name, starts]
  );
  const pack = installedPower(draft);
  const trial = selectedLift(draft) ? null : selectedLift(starts.preview);
  const issues =
    trial && starts.loadedKg && starts.missionStatus === "ok"
      ? liftChecks(
          trial,
          pack?.kit ?? null,
          starts.loadedKg,
          tiltsFront(draft),
          undefined,
          rotorCount(draft)
        ).filter((check) => check.finding !== "met")
      : [];
  if (!name && !fixed && !pack && !trial && target.missionStatus === "ok")
    return null;
  return (
    <div className="px-5 py-2 text-small text-ink-muted">
      {name && (
        <p className="m-0 text-copy text-ink">
          These are the dimensions of {name}.{" "}
          {frame
            ? `Drawn with one body and one fin. Keane et al., Tables ${frame.tables}.`
            : craft?.drawn}
        </p>
      )}
      {(name || fixed) && (
        <p className="my-1">
          {name
            ? "Reference dimensions stay fixed when the mission changes. Calculating keeps your edits."
            : "Confirmed dimensions stay fixed. Resizing replaces unlocked wing, body and tail dimensions with estimates."}{" "}
          Unlocked equipment positions reset. Undo restores them.
        </p>
      )}
      {trial && (
        <p className="my-1">
          Estimated lift motors and propellers based on {trial.name}. Choose
          hardware on{" "}
          <Link className="underline" to={`/drones/${id}/equipment`}>
            Equipment
          </Link>
          .
        </p>
      )}
      {issues.map((issue) => (
        <p key={issue.id} className="my-1 text-accent-dark">
          {issue.detail}
        </p>
      ))}
      {pack && (
        <p className="my-1">
          Equipment fixes the battery mass. Longer flights can use up the
          reserve without increasing span.
        </p>
      )}
      {target.missionStatus !== "ok" ? (
        <p className="my-1 text-accent-dark">
          {target.missionMessage ??
            (target.missionStatus === "blocked"
              ? "Resolve these entries to size the aircraft."
              : "Mass and dimensions did not converge. Review range and payload.")}
          {target.missionIssues.map(({ step, message }) => (
            <Link
              key={`${step}-${message}`}
              className="block underline"
              to={`/drones/${id}/${step}`}
            >
              {message}
            </Link>
          ))}
          {name || fixed
            ? " Current dimensions are unchanged."
            : " The drawing is a rough estimate."}
        </p>
      ) : (
        (name || fixed) &&
        target.preview.choices.span && (
          <p className="my-1">
            Estimated span after resizing is {target.preview.choices.span} m.
          </p>
        )
      )}
      {(name || fixed) && (
        <Button
          disabled={
            isLocked(draft, "referenceAirframe") ||
            (!name && target.missionStatus !== "ok")
          }
          onClick={() => {
            update((current) => ({
              ...current,
              draft: resizeToMission(current.draft, name ? starts : undefined),
            }));
            onResize();
          }}
        >
          {name ? "Calculate from the mission" : "Resize to mission"}
        </Button>
      )}
    </div>
  );
}
