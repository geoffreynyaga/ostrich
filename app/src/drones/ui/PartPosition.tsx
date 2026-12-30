import {
  axisKeys,
  coordinate,
  enteredAxes,
  keyFor,
  type Part,
} from "../model/equipment";
import { isLocked, readText, toText } from "../model/fields";
import { useStudy } from "../state/StudyProvider";
import { VALUE_INPUT } from "./controls";

const AXES = ["Aft", "Right", "Up"];
const GEAR_AXES = {
  x: "",
  y: "On the centreline.",
  z: "Set by the landing gear height.",
};

/** Where the selected part sits, from the wing root leading edge. */
export function PartPosition({
  part,
  write,
}: {
  part: Part;
  write: (values: Record<string, string>) => void;
}) {
  const { draft } = useStudy().study;
  return (
    <>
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
                {part.gear
                  ? GEAR_AXES[axis]
                  : "Half the front to rear spacing, which keeps the X layout square."}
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
              />
            </label>
          </div>
        );
      })}
    </>
  );
}
