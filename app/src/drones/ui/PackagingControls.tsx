import { useMemo } from "react";
import { Link } from "react-router-dom";

import { Hint, type HintSpec } from "../../components/sheet/Hint";
import {
  dimensions,
  keyFor,
  positiveMm,
  balance,
  type Part,
} from "../model/equipment";
import {
  CG_TARGET,
  cgRange,
  type CalculatedLimits,
} from "../model/balanceLimits";
import { batteryTravel, pointMass } from "../model/packaging";
import { selectedLiftBattery } from "../model/engine";
import { selectedHardware } from "../model/hardware";
import { readText, toText } from "../model/fields";
import type { Geometry } from "../model/designFields";
import { useStudy } from "../state/StudyProvider";
import { VALUE_INPUT } from "./controls";
import { ModelPicker } from "./DetailedModels";
import { Slider } from "./Slider";

type Write = (values: Record<string, string>) => void;
/** Where an unsettled size came from and how to settle it. */
function ProvisionalSize({ part, write }: { part: Part; write: Write }) {
  const { estimate } = part;
  if (!estimate)
    return (
      <span className="text-small text-ink-muted">
        No size yet, so left out of fit checks and CAD
      </span>
    );
  const shown = estimate.sizeMm.map((side) => toText(side, 1)).join(" × ");
  let origin = "";
  if (estimate.note) origin = `. ${estimate.note}`;
  else if (!estimate.confirmable && part.group !== "Payload")
    origin = ", scaled to the estimated mass. Choose a power system to fix it";
  return (
    <span className="text-small text-ink-muted">
      Estimate. {shown} mm from{" "}
      {estimate.source ? (
        <a
          className="underline"
          href={estimate.source}
          target="_blank"
          rel="noreferrer"
        >
          {estimate.name}
        </a>
      ) : (
        estimate.name.toLowerCase()
      )}
      {origin}. Excluded from fit checks and CAD until confirmed.{" "}
      {estimate.confirmable && (
        <button
          type="button"
          className="mt-1.5 block rounded-md bg-studio-fill px-3 py-1.5 text-copy font-medium text-ink hover:bg-ink hover:text-white"
          onClick={() =>
            write(
              Object.fromEntries(
                dimensions.map((dim, i) => [
                  keyFor(part.id, dim),
                  toText(estimate.sizeMm[i], 2),
                ])
              )
            )
          }
        >
          Confirm this size
        </button>
      )}
    </span>
  );
}

export function PartSize({ part, write }: { part: Part; write: Write }) {
  const { study } = useStudy();
  const { draft } = study;
  if (pointMass(part))
    return (
      <p className="mb-0 mt-2 text-small text-ink-muted">
        Mass point only. No solid is exported.
      </p>
    );
  const payload = part.group === "Payload";
  const fixed =
    payload ||
    part.kind === "lift" ||
    part.kind === "gear" ||
    (selectedHardware(draft) &&
      ["motor", "esc", "battery"].includes(part.kind)) ||
    (part.kind === "battery" && selectedLiftBattery(draft));
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      {!fixed && <ModelPicker part={part} write={write} />}
      {fixed ? (
        <>
          <span>
            {part.sizeMm
              ? part.sizeMm.join(" × ") + " mm, length × width × height"
              : "Dimensions unavailable"}
          </span>
          {payload && (
            <Link className="underline" to={`/drones/${study.id}/payload`}>
              Edit payload
            </Link>
          )}
        </>
      ) : (
        dimensions.map((dim, i) => {
          const key = keyFor(part.id, dim);
          const value = draft.choices[key] ?? "";
          return (
            <label
              key={key}
              className="flex items-baseline justify-between gap-3"
            >
              <span>
                <span className="capitalize">{dim}</span>{" "}
                <span className="text-ink-muted">mm</span>
              </span>
              <input
                className={VALUE_INPUT}
                value={value}
                placeholder={
                  part.estimate ? toText(part.estimate.sizeMm[i], 2) : undefined
                }
                disabled={draft.locked.includes(key)}
                inputMode="decimal"
                aria-invalid={readText(value, positiveMm).status !== "ok"}
                onChange={(e) => write({ [key]: e.target.value })}
              />
            </label>
          );
        })
      )}
      {!part.sizeMm && <ProvisionalSize part={part} write={write} />}
    </div>
  );
}

const EDGES = [
  { key: "cgForwardMm", side: "forward", label: "Forward CG limit" },
  { key: "cgAftMm", side: "aft", label: "Aft CG limit" },
] as const;

/** Where a limit comes from, for its help tip. */
function limitHint(
  side: "forward" | "aft",
  { marginPct, marginCite, trim }: CalculatedLimits
): HintSpec {
  if (side === "aft")
    return {
      label: "Aft CG limit",
      body: `The balance point stays at least ${marginPct}% of the mean chord ahead of the neutral point. The body and a forward propeller move the neutral point forward, and neither is counted. Type a value to replace it.`,
      formula: `neutral point − ${marginPct / 100} × mean chord`,
      cite: marginCite,
    };
  let control = "the elevator at its limit";
  if (trim?.name === "elevon")
    control = `the elevons ${toText(trim.deg)}° up, the most entered on Controls, which leaves none for roll`;
  else if (trim)
    control = `the ${{ foreplane: "foreplane flap", "front wing": "front wing elevator", elevator: "elevator" }[trim.name]} at its limit of ${toText(trim.deg)}°`;
  return {
    label: "Forward CG limit",
    body: `The furthest forward balance point that still trims at the stall, with ${control}. Takeoff rotation can ask for more, but there are no landing gear entries to work it out. Large deflections lose some of this effect, so allow for that near the limit. Type a value to replace it.`,
    formula: "x = x0 − mean chord × Cm(x0) ÷ CLmax",
    cite:
      trim?.name === "elevon"
        ? "Sadraey, Aircraft Design (2012), Eq. 12.90, p. 682, and Fig. 12.12, p. 659; Raymer, 6th ed., Fig. 16.9, p. 599"
        : "Sadraey, Aircraft Design (2012), Eq. 12.90, p. 682; Table 12.3, p. 637; Fig. 12.12, p. 659",
  };
}

export function BalanceLimits({
  loads,
  geometry,
  confirmed,
  write,
}: {
  loads: Part[][];
  geometry: Geometry;
  confirmed: boolean;
  write: Write;
}) {
  const {
    study: { draft, id },
  } = useStudy();
  const range = useMemo(
    () => cgRange(draft, geometry, loads[0]),
    [draft, geometry, loads]
  );
  const { calculated, target, crossed } = range;
  const travel = batteryTravel(draft, geometry, loads, range);
  const invalid =
    range.invalid || (crossed && (range.typed.forward || range.typed.aft));
  const limits = range.forwardMm !== null && range.aftMm !== null && !crossed;
  const battery = loads[0].find((p) => p.id === "battery");
  const { mac } = geometry;
  const share = (mm: number) =>
    mac && `${toText(((mm / 1000 - mac.x) / mac.chord) * 100, 1)}% MAC`;
  const targetText = draft.choices[CG_TARGET.id] ?? "";
  const targetReading = readText(targetText, CG_TARGET.schema);
  let targetNote = "No default for this layout. The limits alone apply.";
  if (target)
    targetNote = `${toText(target.mm, 1)} mm${target.isDefault ? ", default" : ""}`;
  return (
    <div className="flex flex-col gap-2">
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="flex items-center gap-2">
            <label htmlFor={CG_TARGET.id}>
              {CG_TARGET.label}{" "}
              <span className="text-ink-muted">{CG_TARGET.unit}</span>
            </label>
            <Hint
              inputId={CG_TARGET.id}
              spec={{ label: CG_TARGET.label, body: CG_TARGET.hint }}
            />
          </span>
          <input
            id={CG_TARGET.id}
            inputMode="decimal"
            className={VALUE_INPUT}
            aria-invalid={targetReading.status === "invalid"}
            value={targetText}
            placeholder={target?.isDefault ? toText(target.pct) : undefined}
            disabled={draft.locked.includes(CG_TARGET.id)}
            onChange={(e) => write({ [CG_TARGET.id]: e.target.value })}
          />
        </div>
        <p className="m-0 text-small text-ink-muted">{targetNote}</p>
      </div>
      {EDGES.map(({ key, side, label }) => {
        const own = calculated[`${side}Mm`];
        const at = range[`${side}Mm`];
        const note = range.typed[side]
          ? own !== null && `calculated ${toText(own, 1)} mm`
          : at !== null && "calculated";
        return (
          <div key={key}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex items-center gap-2">
                <label htmlFor={key}>
                  {label} <span className="text-ink-muted">mm</span>
                </label>
                <Hint inputId={key} spec={limitHint(side, calculated)} />
              </span>
              <input
                id={key}
                inputMode="decimal"
                className={VALUE_INPUT}
                aria-invalid={invalid}
                value={draft.choices[key] ?? ""}
                placeholder={own === null ? undefined : toText(own, 1)}
                disabled={draft.locked.includes(key)}
                onChange={(e) => write({ [key]: e.target.value })}
              />
            </div>
            <p className="m-0 text-small text-ink-muted">
              {at === null
                ? "Not known"
                : [share(at), note].filter(Boolean).join(", ")}
            </p>
          </div>
        );
      })}
      {calculated.needs.length > 0 &&
      (range.forwardMm === null || range.aftMm === null) ? (
        <p className="m-0 text-small text-ink-body">
          The{" "}
          {calculated.aftMm === null ? "limits need" : "forward limit needs"}{" "}
          {calculated.needs.map(({ path, label, need }, i) => (
            <span key={need}>
              {i > 0 ? ", " : null}
              {need} (
              <Link className="underline" to={`/drones/${id}/${path}`}>
                {label}
              </Link>
              )
            </span>
          ))}
          .
        </p>
      ) : null}
      {invalid ? (
        <span className="text-small text-accent-dark">
          {range.invalid
            ? "Enter a number for each limit, or leave it blank."
            : "The forward limit must be no greater than the aft limit."}
        </span>
      ) : null}
      {confirmed
        ? loads.map((parts, i) => {
            const at = balance(parts);
            return at ? (
              <p
                key={i === 0 ? "launch" : "landing"}
                className="m-0 flex justify-between gap-3"
              >
                CG at {i === 0 ? "launch" : "landing"}
                <span className="font-medium text-ink">
                  {share(at[0] * 1000)}
                </span>
              </p>
            ) : null;
          })
        : null}
      {limits && travel === null && (
        <span>
          Battery travel needs a body, pack dimensions, confirmed positions and
          resolved masses.
        </span>
      )}
      {travel?.length === 0 && (
        <span className="text-accent-dark">
          No battery position at this height and lateral offset meets both CG
          limits and known clearances.
        </span>
      )}
      {travel && travel.length > 0 && (
        <div>
          Battery centre, where both loads balance
          {travel.map(([min, max]) => {
            const start = Math.ceil(min * 100) / 100;
            const end = Math.floor(max * 100) / 100;
            const x = (battery?.point[0] ?? 0) * 1000;
            return (
              <div
                key={min}
                className="mt-1 flex flex-wrap items-center gap-x-3 text-small [&>input]:flex-1 [&>input]:basis-24"
              >
                {start > end ? (
                  "Less than 0.01 mm of travel"
                ) : (
                  <>
                    {start} mm
                    <Slider
                      aria-label="Battery position along X"
                      min={start}
                      max={end}
                      step={0.01}
                      disabled={draft.locked.includes("equipment.battery.x")}
                      value={Math.max(start, Math.min(end, x))}
                      onChange={(e) =>
                        write({ "equipment.battery.x": e.target.value })
                      }
                    />
                    {end} mm
                    {(x < start || x > end) && (
                      <button
                        type="button"
                        className="underline"
                        disabled={draft.locked.includes("equipment.battery.x")}
                        onClick={() =>
                          write({
                            "equipment.battery.x": toText((start + end) / 2, 2),
                          })
                        }
                      >
                        Move to centre
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
