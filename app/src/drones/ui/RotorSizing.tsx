import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { Link } from "react-router-dom";

import { isLocked, toText, writeChoices } from "../model/fields";
import { packCells } from "../model/hardware";
import {
  LIFT_ID,
  MM_PER_INCH,
  selectedLift,
  RECOMMENDED_HOVER_THRUST_RATIO,
} from "../model/liftSystem";
import { eightRotorSizing, equalDiscDiameterMm } from "../model/rotorSizing";
import { useStudy } from "../state/StudyProvider";
import { flightDraftAtom } from "../state/studySession";
import { Button } from "./controls";

const target = RECOMMENDED_HOVER_THRUST_RATIO;

export function RotorSizing() {
  const { study, update } = useStudy();
  const draft = useAtomValue(flightDraftAtom);
  const reading = useMemo(() => eightRotorSizing(draft), [draft]);
  if (!reading) return null;
  const path = (step: string) => `/drones/${study.id}/${step}`;
  const selected = selectedLift(draft);
  const diameter = equalDiscDiameterMm(draft);
  const reference = selected && diameter !== null && (
    <p className="my-1 text-small text-ink-muted">
      Eight {toText(diameter / MM_PER_INCH, 1)}″ props sweep the same total area
      as four {toText(selected.propDiameterMm / MM_PER_INCH, 1)}″ props. Equal
      area alone cannot predict thrust.
    </p>
  );
  if (reading.status === "battery")
    return (
      <div className="my-2 text-small text-ink-muted">
        {reference}
        To size eight lift rotors, choose a{" "}
        <Link className="underline" to={path("equipment")}>
          battery on Equipment
        </Link>{" "}
        so voltage and current can be checked.
      </div>
    );
  if (reading.status === "blocked")
    return (
      <div className="my-2 text-small text-ink-muted">
        {reference}
        Eight-rotor sizing needs the following inputs.
        <ul className="m-0 pl-4">
          {reading.missing.map(({ id, step, label }) => (
            <li key={id}>
              <Link className="underline" to={path(step)}>
                {label}
              </Link>
            </li>
          ))}
          {reading.conflicts.map(({ step, message }) => (
            <li key={message}>
              <Link className="underline" to={path(step)}>
                {message}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );

  const { current, best, trials, count, battery } = reading;
  const locked = isLocked(study.draft, LIFT_ID);
  const max = Math.max(target, ...trials.map(({ ratio }) => ratio));
  const apply = () =>
    update((record) => {
      if (!best || isLocked(record.draft, LIFT_ID)) return record;
      return {
        ...record,
        draft: writeChoices(record.draft, { [LIFT_ID]: best.system.id }),
      };
    });
  return (
    <section
      className="my-3 space-y-2 text-small text-ink"
      aria-label="Eight-rotor sizing"
    >
      <div className="font-medium text-copy">Eight-rotor sizing</div>
      {!reading.hoverIncluded && (
        <p className="text-ink-muted">
          Hover energy is excluded. Set <Link className="underline" to={path("energy")}>hover time</Link> to include it.
        </p>
      )}
      {best ? (
        <>
          <div>
            <a
              className="underline"
              href={best.system.sources[0].url}
              target="_blank"
              rel="noreferrer"
            >
              {best.system.name}
            </a>
            <p className="m-0 mt-1">
              {toText(best.ratio, 2)}× takeoff weight at{" "}
              {toText(best.system.test.volts, 2)} V on the bench. Eight motors
              draw {toText(best.amps, 1)} A at full throttle.
            </p>
            {best.amps > battery.maxA && (
              <p className="text-ink-muted">
                Full throttle requires the battery’s pulse rating. Continuous limit {battery.maxA} A.
              </p>
            )}
            {current && (
              <p className="m-0 mt-1">
                Motor diameter drops from {current.sizeMm[0]} to{" "}
                {best.system.sizeMm[0]} mm. Compared with eight of the selected
                sets, this saves{" "}
                {toText((current.kg - best.system.kg) * count * 1000, 0)} g.
              </p>
            )}
          </div>
          {locked ? (
            <p>Unlock lift motors to change the selection.</p>
          ) : (
            <Button primary onClick={apply}>
              Use {count} ×{" "}
              {toText(best.system.propDiameterMm / MM_PER_INCH, 1)}″ props and
              motors
            </Button>
          )}
        </>
      ) : (
        <p className="m-0">
          No {current ? "smaller " : ""}tested {packCells(battery.volts)}S set
          meets the {target}× target and battery checks with a solved takeoff
          mass.
        </p>
      )}
      {trials.length > 0 && (
        <figure className="m-0 space-y-2">
          <figcaption className="text-ink-muted">
            Bench thrust / takeoff weight · line at {target}×
          </figcaption>
          {trials.map(({ system, ratio, powerOK }) => (
            <div key={system.id}>
              <div className="flex justify-between gap-1">
                <a
                  className="underline"
                  href={system.sources[1].url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {system.name}
                </a>
                <span className="tabular-nums">{toText(ratio, 2)}×</span>
              </div>
              <div className="relative mt-1 h-1.5 bg-studio-fill">
                <div
                  className={
                    best?.system === system
                      ? "h-full bg-chart-blue"
                      : "h-full bg-chart-blue/40"
                  }
                  style={{ width: `${(100 * ratio) / max}%` }}
                />
                <span
                  className="absolute -inset-y-0.5 w-px bg-ink ring-1 ring-white"
                  style={{ left: `${(100 * target) / max}%` }}
                />
              </div>
              <div className="text-ink-muted">
                {system === current && "Selected "}
                {best?.system === system && "Recommended "}
                {!powerOK && "Battery limit or reserve failed"}
              </div>
            </div>
          ))}
        </figure>
      )}
      {best && reference}
      <details className="text-ink-muted">
        <summary className="cursor-pointer">How the comparison works</summary>
        <p>
          The smallest qualifying propeller comes first. Each bar uses eight
          times the measured static thrust divided by the takeoff weight for
          that set. Check individual hover loads and clearances after changing
          motors.
        </p>
        <p>
          <a
            className="underline"
            href="https://barnardmicrosystems.com/UAV/engines/propellers.html"
            target="_blank"
            rel="noreferrer"
          >
            Barnard Microsystems
          </a>{" "}
          explains diameter and pitch. Only tested motor and propeller pairs are
          compared. The cruise propeller stays unchanged.
        </p>
        <a
          className="underline"
          href="https://store.tmotor.com/categorys/uav-propeller"
          target="_blank"
          rel="noreferrer"
        >
          T-Motor UAV propellers
        </a>
        <div>
          APC propellers for{" "}
          <a
            className="underline"
            href="https://www.apcprop.com/shop/?_apc_product_filter=electric-motors"
            target="_blank"
            rel="noreferrer"
          >
            electric motors
          </a>{" "}
          and{" "}
          <a
            className="underline"
            href="https://www.apcprop.com/shop/?_apc_product_filter=internal-combustion-engines"
            target="_blank"
            rel="noreferrer"
          >
            combustion engines
          </a>
        </div>
      </details>
    </section>
  );
}
