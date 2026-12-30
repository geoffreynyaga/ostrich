import { Link } from "react-router-dom";
import { useMemo } from "react";
import { Hint, type HintSpec } from "../../components/sheet/Hint";
import { isLocked } from "../model/fields";
import { selectedLift, liftChecks, rotorCount, tiltsFront } from "../model/liftSystem";
import { installedPower } from "../model/powerSystem";
import { commercialOf, referenceOf } from "../model/referenceAirframes";
import { hasSizingEntries, resizeToMission } from "../model/resize";
import { startsOf } from "../model/starts";
import type { Draft } from "../model/study";
import { useStudy } from "../state/StudyProvider";
import { Button } from "./controls";

/** Where the dimensions come from and what keeps them fixed. */
function sourceOf(draft: Draft): HintSpec | null {
  const frame = referenceOf(draft);
  const craft = commercialOf(draft);
  const name = frame?.name ?? craft?.name;
  const battery = installedPower(draft)
    ? "Equipment fixes the battery mass. Longer flights can use up the reserve without increasing span."
    : "";
  const reset = "Unlocked equipment positions reset. Undo restores them.";
  if (name) {
    const drawn = frame
      ? `Drawn with one body and one fin. Keane et al., Tables ${frame.tables}.`
      : (craft?.drawn ?? "");
    return {
      label: `Dimensions of ${name}`,
      body: `${drawn} These dimensions stay fixed when the mission changes. Calculating keeps your edits. ${reset} ${battery}`.trim(),
    };
  }
  if (hasSizingEntries(draft))
    return {
      label: "Confirmed dimensions",
      body: `They stay fixed when the mission changes. Resizing replaces unlocked wing, body and tail dimensions with estimates. ${reset} ${battery}`.trim(),
    };
  return battery ? { label: "Battery mass is fixed", body: battery } : null;
}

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
  const source = sourceOf(draft);
  return (
    <div className="px-5 py-2 text-small text-ink-muted">
      {source && (
        <p className="m-0 mb-1 flex items-center gap-2 text-copy font-medium text-ink">
          {source.label}
          <Hint inputId="dimensions-source" spec={source} />
        </p>
      )}
      {trial && (
        <p className="my-1">
          Lift motors are estimated from {trial.name}.{" "}
          <Link className="underline" to={`/drones/${id}/equipment`}>
            Choose them on Equipment
          </Link>
          .
        </p>
      )}
      {issues.map((issue) => (
        <p key={issue.id} className="my-1 text-accent-dark">
          {issue.detail}
        </p>
      ))}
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
            Resizing gives a span of about {target.preview.choices.span} m.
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
