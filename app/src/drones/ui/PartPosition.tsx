import type { Geometry } from "../model/designFields";
import {
  axisKeys,
  coordinate,
  enteredAxes,
  keyFor,
  type Part,
} from "../model/equipment";
import { isLocked, readText, toText } from "../model/fields";
import { COMPASS_GAP_M, nearestTo, onBody } from "../model/resting";
import { useStudy } from "../state/StudyProvider";
import { VALUE_INPUT } from "./controls";

type Axis = (typeof axisKeys)[number];
const AXES = ["Aft", "Right", "Up"];
/** Move for an arrow key with Shift held. It is 1 mm without. */
const LARGE_STEP_MM = 10;
const GEAR_AXES = {
  x: "",
  y: "On the centreline.",
  z: "Set by the landing gear height.",
};

/** Where the selected part sits, from the wing root leading edge. */
export function PartPosition({
  part,
  parts,
  geometry,
  write,
}: {
  part: Part;
  parts: Part[];
  geometry: Geometry;
  write: (values: Record<string, string>) => void;
}) {
  const { draft } = useStudy().study;
  const followsFrom = ({ gear, seat, shelfOver }: Part, axis: Axis) => {
    if (gear) return GEAR_AXES[axis];
    if (seat === "top")
      return onBody(geometry, part)
        ? "On top of the body."
        : "On top of the wing.";
    if (shelfOver) {
      const lower = parts.find(({ id }) => id === shelfOver);
      return `On a printed rack over ${lower?.name}.`;
    }
    if (seat) return "On the floor of the body.";
    return "Half the front to rear spacing, which keeps the X layout square.";
  };
  const power = part.kind === "gps" ? nearestTo(part, parts) : null;
  return (
    <>
      {power ? (
        <p
          className={`m-0 text-small ${power.apart < COMPASS_GAP_M ? "text-accent-dark" : "text-ink-muted"}`}
        >
          {toText(power.apart * 100, 1)} cm from {power.part.name}
        </p>
      ) : null}
      {axisKeys.map((axis, i) => {
        const key = keyFor(part.id, axis);
        if (!enteredAxes(part).includes(axis))
          return (
            <div key={key} className="py-1">
              <p className="m-0 flex items-baseline justify-between gap-3">
                <span>
                  {AXES[i]} <span className="text-ink-muted">mm</span>
                </span>
                <span>{toText(part.point[i] * 1000, 2)}</span>
              </p>
              <p className="m-0 text-small text-ink-muted">
                {followsFrom(part, axis)}
              </p>
            </div>
          );
        const value = draft.choices[key] ?? toText(part.point[i] * 1000, 2);
        const reading = readText(value, coordinate);
        const locked = isLocked(draft, key);
        return (
          <div key={key} className="py-1">
            <label className="flex items-baseline justify-between gap-3">
              <span>
                {AXES[i]} <span className="text-ink-muted">mm</span>
              </span>
              <input
                className={VALUE_INPUT}
                disabled={locked}
                value={value}
                inputMode="decimal"
                aria-invalid={reading.status !== "ok"}
                onChange={(event) => write({ [key]: event.target.value })}
                onKeyDown={(event) => {
                  const way = { ArrowUp: 1, ArrowDown: -1 }[event.key];
                  if (!way || reading.status !== "ok") return;
                  event.preventDefault();
                  const by = way * (event.shiftKey ? LARGE_STEP_MM : 1);
                  write({ [key]: toText(reading.value + by, 2) });
                }}
              />
            </label>
          </div>
        );
      })}
    </>
  );
}
