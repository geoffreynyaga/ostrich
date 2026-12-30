import { RotorSizing } from "./RotorSizing";
import { useMemo, useState, type ReactNode } from "react";
import { Hint, type HintSpec } from "../../components/sheet/Hint";
import { evaluateFlight, type Evaluation } from "../model/evaluate";
import { isLocked, toText, writeChoices } from "../model/fields";
import { packCells, selectedHardware } from "../model/hardware";
import {
  LIFT_ID,
  rotorCount,
  doubleBooms,
  liftMotors,
  liftSystemsFor,
  RECOMMENDED_HOVER_THRUST_RATIO,
  selectedLift,
  thrustToWeight,
  tiltsFront,
  type LiftSystem,
} from "../model/liftSystem";
import { installedPack } from "../model/powerSystem";
import { firstEstimate } from "../model/sizing";
import type { Draft } from "../model/study";
import { SELECT } from "./controls";
import { massLabel } from "./PartsList";
import { massAndSize, Specs } from "./Specs";

const liftHint = (tilts: boolean): HintSpec => ({
  label: tilts ? "Rear lift motors" : "Lift motors",
  body: `Total static hover thrust of at least ${RECOMMENDED_HOVER_THRUST_RATIO} times the takeoff weight is recommended for control, wind, climb and uneven rotor loading. It is a recommendation, not a hard limit. Bench thrust is measured at sea level, and altitude and heat reduce it.`,
  typical:
    "T-MOTOR's sizing advice for its VL lift motors works out to 2.2 to 2.8 times takeoff weight.",
});

interface LiftOption {
  system: LiftSystem;
  totalThrustKg: number | null;
  takeoffKg: number | null;
  ratio: number | null;
  isEstimate: boolean;
  /** No aircraft mass closes with these motors. */
  failed?: boolean;
  fits: boolean;
  recommended: boolean;
}

function liftOptionLabel(
  { system, totalThrustKg, ratio, isEstimate, failed }: LiftOption,
  tilts: boolean,
  rotors: number
) {
  const label = `${system.name}, ${massLabel((tilts ? rotors / 2 : rotors) * system.kg)}`;
  if (failed) return `${label}, no mass closes`;
  if (totalThrustKg !== null && ratio !== null)
    return `${label}, lifts ${toText(ratio, 1)}× ${isEstimate ? "est. MTOW" : "MTOW"}`;
  return tilts
    ? `${label}, lifts ${toText(system.test.thrustKg, 2)} kg each`
    : `${label}, lifts ${toText(rotors * system.test.thrustKg, 1)} kg`;
}

function liftOptionElement(option: LiftOption, tilts: boolean, rotors: number) {
  return (
    <option key={option.system.id} value={option.system.id}>
      {liftOptionLabel(option, tilts, rotors)}
    </option>
  );
}

/** The motor, propeller and controller at each position that only lifts. */
export function LiftPicker({
  draft,
  flightDraft = draft,
  result,
  write,
}: {
  draft: Draft;
  flightDraft?: Draft;
  result: Evaluation | null;
  write: (choices: Record<string, string>) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const lift = selectedLift(draft);
  const rotors = rotorCount(draft);
  const targetLabel = doubleBooms(draft) ? "Bench thrust" : "Recommended";
  const tilts = tiltsFront(draft);
  const kit = selectedHardware(draft);
  const battery = installedPack(draft)?.battery;
  const front = (tilts && kit) || undefined;
  const locked = isLocked(draft, LIFT_ID);

  const options = useMemo<LiftOption[]>(() => {
    const canScoreTotal = !tilts || Boolean(front);
    return liftSystemsFor(rotors, lift).map((system) => {
      if (!canScoreTotal) {
        return {
          system,
          totalThrustKg: null,
          takeoffKg: null,
          ratio: null,
          isEstimate: false,
          fits: false,
          recommended: false,
        };
      }
      const totalThrustKg =
        (rotors / 2) *
        (system.test.thrustKg +
          (front ? front.motor.testThrustG / 1000 : system.test.thrustKg));
      const candidate = writeChoices(flightDraft, { [LIFT_ID]: system.id });
      const evaluation = evaluateFlight(candidate);
      if (evaluation.status === "ok") {
        const ratio = totalThrustKg / evaluation.takeoffKg;
        return {
          system,
          totalThrustKg,
          takeoffKg: evaluation.takeoffKg,
          ratio,
          isEstimate: false,
          fits: ratio > 1,
          recommended: ratio >= RECOMMENDED_HOVER_THRUST_RATIO,
        };
      }
      if (evaluation.status === "failed")
        return {
          system,
          totalThrustKg,
          takeoffKg: null,
          ratio: null,
          isEstimate: false,
          failed: true,
          fits: false,
          recommended: false,
        };
      const estimate = firstEstimate(candidate);
      if (estimate.status === "ok") {
        const ratio = totalThrustKg / estimate.loadedKg;
        return {
          system,
          totalThrustKg,
          takeoffKg: estimate.loadedKg,
          ratio,
          isEstimate: true,
          fits: ratio > 1,
          recommended: ratio >= RECOMMENDED_HOVER_THRUST_RATIO,
        };
      }
      return {
        system,
        totalThrustKg,
        takeoffKg: null,
        ratio: null,
        isEstimate: false,
        fits: false,
        recommended: false,
      };
    });
  }, [flightDraft, front, tilts, rotors, lift]);

  const canFilter = options.some(({ ratio }) => ratio !== null);
  const usingEstimate =
    canFilter && options.every((o) => o.ratio === null || o.isEstimate);
  const mtowShort = usingEstimate ? "est. MTOW" : "MTOW";
  const mtowLong = usingEstimate ? "estimated MTOW" : "MTOW";
  const fitting = canFilter ? options.filter(({ fits }) => fits) : options;
  const recommendedAny = canFilter
    ? options.filter(({ recommended }) => recommended)
    : [];
  const belowRecommendedAny = canFilter
    ? options.filter(({ fits, recommended }) => fits && !recommended)
    : [];
  const belowMtow = canFilter ? options.filter(({ fits }) => !fits) : [];
  const active = options.find(({ system }) => system === lift);

  const cells = battery ? packCells(battery.volts) : null;
  const recommendedMatched = battery
    ? recommendedAny.filter(({ system }) => system.volts === battery.volts)
    : recommendedAny;
  const belowRecommendedMatched = battery
    ? belowRecommendedAny.filter(({ system }) => system.volts === battery.volts)
    : belowRecommendedAny;
  const otherRecommended = battery
    ? recommendedAny.filter(({ system }) => system.volts !== battery.volts)
    : [];
  const otherBelowRecommended = battery
    ? belowRecommendedAny.filter(({ system }) => system.volts !== battery.volts)
    : [];

  const ratio =
    lift && result && (front || !tilts)
      ? thrustToWeight(lift, result.takeoffKg, front, rotors)
      : (active?.ratio ?? null);
  const ratioIsEstimate = !result && Boolean(active?.isEstimate);
  const belowRecommendedSelected =
    ratio !== null && ratio > 1 && ratio < RECOMMENDED_HOVER_THRUST_RATIO;
  const count = liftMotors(draft);
  const motor = lift?.sources[0];

  const group = (key: string, label: string, items: LiftOption[]) =>
    items.length > 0 ? (
      <optgroup key={key} label={label}>
        {items.map((option) => liftOptionElement(option, tilts, rotors))}
      </optgroup>
    ) : null;

  let primaryOptions: ReactNode[];
  if (!canFilter) {
    const matched = battery
      ? options.filter(({ system }) => system.volts === battery.volts)
      : options;
    const otherVoltages = battery
      ? options.filter(({ system }) => system.volts !== battery.volts)
      : [];
    primaryOptions =
      battery && otherVoltages.length > 0
        ? [
            group("matched", `Matches ${cells}S battery`, matched),
            group("other-voltages", "Other voltages", otherVoltages),
          ]
        : options.map((option) => liftOptionElement(option, tilts, rotors));
  } else if (battery) {
    primaryOptions = [
      group(
        "recommended-matched",
        `${targetLabel} (${cells}S, ${RECOMMENDED_HOVER_THRUST_RATIO}× ${mtowShort} or more)`,
        recommendedMatched
      ),
      group(
        "below-recommended-matched",
        `Below recommendation (${cells}S, 1–${RECOMMENDED_HOVER_THRUST_RATIO}× ${mtowShort})`,
        belowRecommendedMatched
      ),
      group(
        "other-recommended",
        `Other voltages (${RECOMMENDED_HOVER_THRUST_RATIO}× ${mtowShort} or more)`,
        otherRecommended
      ),
      group(
        "other-below-recommended",
        `Other voltages (1–${RECOMMENDED_HOVER_THRUST_RATIO}× ${mtowShort})`,
        otherBelowRecommended
      ),
    ];
  } else {
    primaryOptions = [
      group(
        "recommended",
        `${targetLabel} (${RECOMMENDED_HOVER_THRUST_RATIO}× ${mtowShort} or more)`,
        recommendedAny
      ),
      group(
        "below-recommended",
        `Below recommendation (1–${RECOMMENDED_HOVER_THRUST_RATIO}× ${mtowShort})`,
        belowRecommendedAny
      ),
    ];
  }

  return (
    <div className="mb-3 text-copy">
      <div className="mb-1.5 flex items-center gap-2">
        <label htmlFor={LIFT_ID} className="text-ink">
          {tilts ? "Rear lift motors" : "Lift motors"}
        </label>
        <Hint inputId={LIFT_ID} spec={liftHint(tilts)} />
      </div>
      <select
        id={LIFT_ID}
        className={`w-full ${SELECT}`}
        value={lift?.id ?? ""}
        aria-invalid={!lift}
        disabled={locked}
        onChange={(event) => write({ [LIFT_ID]: event.target.value })}
      >
        <option value="" disabled>
          Choose {tilts ? "rear lift motors" : "lift motors"}
        </option>
        {primaryOptions}
        {canFilter && !showAll && active && !active.fits ? (
          <optgroup
            label={
              active.failed
                ? "Selected, no mass closes"
                : `Selected, cannot lift ${mtowShort}`
            }
          >
            {liftOptionElement(active, tilts, rotors)}
          </optgroup>
        ) : null}
        {canFilter && showAll && belowMtow.length > 0 ? (
          <optgroup label={`Cannot lift ${mtowShort}`}>
            {belowMtow.map((option) => liftOptionElement(option, tilts, rotors))}
          </optgroup>
        ) : null}
      </select>
      <RotorSizing />

      {canFilter && fitting.length === 0 ? (
        <p className="m-0 mt-1.5 text-small text-accent-dark">
          No lift motor set in the catalogue can lift this {mtowLong}.
        </p>
      ) : null}

      {canFilter && fitting.length > 0 && recommendedAny.length === 0 ? (
        <p className="m-0 mt-1.5 text-small text-ink-body">
          No lift motor set in the catalogue reaches{" "}
          {RECOMMENDED_HOVER_THRUST_RATIO} times this {mtowLong}.
        </p>
      ) : null}

      {canFilter &&
      fitting.length > 0 &&
      recommendedAny.length > 0 &&
      battery &&
      recommendedMatched.length === 0 ? (
        <p className="m-0 mt-1.5 text-small text-ink-body">
          No {cells}S lift motor set in the catalogue reaches{" "}
          {RECOMMENDED_HOVER_THRUST_RATIO} times this {mtowLong}.
        </p>
      ) : null}

      {canFilter && belowMtow.length > 0 && !locked ? (
        <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-small text-ink-body">
          <input
            type="checkbox"
            className="accent-ink"
            checked={showAll}
            onChange={(event) => setShowAll(event.target.checked)}
          />
          Show motors below {mtowLong} ({belowMtow.length})
        </label>
      ) : null}

      {lift && belowRecommendedSelected ? (
        <p
          role="status"
          className="m-0 mt-2 rounded-md bg-attention-wash px-3 py-2 text-small text-ink"
        >
          <span className="font-medium">Warning:</span>{" "}
          {front ? `All ${rotors} rotors lift ` : null}
          {toText(ratio, 2)} times the{" "}
          {ratioIsEstimate ? "estimated MTOW" : "takeoff weight"}.{" "}
          {RECOMMENDED_HOVER_THRUST_RATIO} is recommended.
        </p>
      ) : null}

      {lift && motor ? (
        <>
          {tilts && !front ? (
            <p className="m-0 mt-1.5 text-small text-ink-muted">
              Choose a power system to check hover thrust.
            </p>
          ) : null}
          <Specs
            rows={[
              ...(ratio === null || belowRecommendedSelected
                ? []
                : [
                    {
                      label: front ? "All rotors lift" : `${count} rotors lift`,
                      value: (
                        <span className={ratio <= 1 ? "text-accent-dark" : ""}>
                          {toText(ratio, 2)} times the{" "}
                          {ratioIsEstimate
                            ? "estimated MTOW"
                            : "takeoff weight"}
                          {ratio <= 1 ? ", too weak" : ""}
                        </span>
                      ),
                    },
                  ]),
              {
                label: `Weight of ${count}`,
                value: massLabel(count * lift.kg),
              },
            ]}
          />
          <p className="m-0 mt-2 text-small text-ink-muted">
            <a
              className="underline"
              href={motor.url}
              target="_blank"
              rel="noreferrer"
            >
              {motor.name}
            </a>
          </p>
          <details className="mt-1.5 text-small text-ink-muted">
            <summary className="cursor-pointer">Lift motor specs</summary>
            <Specs
              about={lift.about}
              rows={[
                ...lift.sources.map(({ name, grams, url }, index) => ({
                  label: ["Motor", "Propeller", "ESC"][index],
                  value: (
                    <a
                      className="underline"
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {name}
                    </a>
                  ),
                  note:
                    index === 0
                      ? massAndSize(grams / 1000, lift.sizeMm)
                      : massLabel(grams / 1000),
                })),
                ...(lift.props
                  ? [{ label: "Propellers advised", value: lift.props }]
                  : []),
                {
                  label: "Most thrust in the bench test",
                  value: `${toText(lift.test.thrustKg, 2)} kg at ${lift.test.volts} V, ${lift.test.amps} A`,
                },
              ]}
            />
          </details>
        </>
      ) : null}
    </div>
  );
}
