import { readChoice } from "../model/fields";
import { LIFT_TILT, LIFT_TILT_ANGLE } from "../model/liftTilt";
import { useStudy } from "../state/StudyProvider";
import { ChoiceRows } from "./ChoiceRows";
import { EntryRow } from "./EntryRow";
import { useEstimate } from "./Estimate";

/** Far more than the real angle, so the direction can be seen. */
const DRAWN_DEG = 18;

/** Front view of the two lift motors swinging to the chosen side. */
function FrontView({ lean }: { lean: number }) {
  return (
    <svg
      viewBox="0 0 240 90"
      role="img"
      aria-label={`Front view of lift motors leaning ${lean > 0 ? "inward" : "outward"}`}
      className="mx-5 block text-ink"
    >
      <path d="M20 62H220" stroke="currentColor" strokeWidth="2" />
      <circle cx="120" cy="62" r="16" fill="currentColor" />
      {[
        [52, 1],
        [188, -1],
      ].map(([x, side]) => (
        <g key={x} transform={`translate(${x} 62)`}>
          <path
            d="M0 0V-46"
            stroke="currentColor"
            strokeDasharray="3 4"
            opacity="0.35"
          />
          <g
            key={lean}
            className="lift-tilt"
            style={{ "--lean": `${side * lean}deg` } as React.CSSProperties}
          >
            <rect x="-7" y="-20" width="14" height="20" fill="currentColor" />
            <path d="M-28 -25H28" stroke="currentColor" strokeWidth="3" />
          </g>
        </g>
      ))}
    </svg>
  );
}

export function LiftTilt() {
  const { study } = useStudy();
  const { start } = useEstimate(LIFT_TILT);
  const direction = start?.value ?? readChoice(study.draft, LIFT_TILT);
  return (
    <>
      <ChoiceRows field={LIFT_TILT} />
      <FrontView lean={direction === "outward" ? -DRAWN_DEG : DRAWN_DEG} />
      <p className="m-0 px-5 text-small text-ink-muted">Angle exaggerated.</p>
      <EntryRow field={LIFT_TILT_ANGLE} />
    </>
  );
}
