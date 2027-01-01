import type { ReactNode } from "react";

import { measureText, type Finding } from "../model/spatial";
import type { SideMove } from "../model/placementMoves";
import { toText } from "../model/fields";
import { Button, Notice, Todo } from "./controls";

type Write = (values: Record<string, string>) => void;

const LINK =
  "text-left text-ink underline underline-offset-4 hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/** Each finding with its measurements, and the way to the part it is about. */
function Findings({
  findings,
  onSelect,
}: {
  findings: Finding[];
  onSelect: (id: string) => void;
}) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {findings.map(({ rule, ids, message, measures }) => (
        <li key={`${rule} ${message}`}>
          {ids.length ? (
            <button
              type="button"
              className={LINK}
              onClick={() => onSelect(ids[0])}
            >
              {message}
            </button>
          ) : (
            message
          )}
          {measures.map((measure) => (
            <span
              key={measure.label}
              className="block text-small text-ink-muted"
            >
              {measureText(measure)}
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}

/** What is wrong with where the equipment is, for the top of the panel. */
export function spatialAlerts({
  findings,
  side,
  write,
  onSelect,
}: {
  findings: Finding[];
  /** The move that brings the balance point onto the centreline. */
  side: SideMove | null;
  write: Write;
  onSelect: (id: string) => void;
}): ReactNode[] {
  const placed = findings.filter(({ rule }) => rule !== "side-balance");
  const problems = placed.filter(({ severity }) => severity === "problem");
  const reviews = placed.filter(({ severity }) => severity === "review");
  const offset = findings.find(({ rule }) => rule === "side-balance");
  const alerts: ReactNode[] = [];
  if (problems.length)
    alerts.push(
      <Notice key="clearance" title="Parts do not fit">
        <Findings findings={problems} onSelect={onSelect} />
      </Notice>
    );
  if (offset) {
    const action =
      side &&
      `Move ${side.part.name.toLowerCase()} ${toText(Math.abs(side.byMm), 1)} mm ${side.byMm < 0 ? "left" : "right"}`;
    const apply = () => side && write(side.changes);
    alerts.push(
      offset.severity === "problem" ? (
        <Notice
          key="side"
          title="Sideways balance is past its limit"
          actions={
            action ? (
              <Button primary onClick={apply}>
                {action}
              </Button>
            ) : null
          }
        >
          {offset.message}
        </Notice>
      ) : (
        <Todo
          key="side"
          title="Balance is off the centreline"
          {...(action && { action, onAction: apply })}
        >
          {offset.message}
        </Todo>
      )
    );
  }
  if (reviews.length)
    alerts.push(
      <Todo key="spatial-review" title="Check before building">
        <details>
          <summary className="cursor-pointer">
            {reviews.length === 1 ? "1 place" : `${reviews.length} places`}
          </summary>
          <div className="mt-2">
            <Findings findings={reviews} onSelect={onSelect} />
          </div>
        </details>
      </Todo>
    );
  return alerts;
}
