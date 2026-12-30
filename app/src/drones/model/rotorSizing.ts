import { evaluateFlight } from "./evaluate";
import { HOVER_FM, HOVER_TIME_S } from "./energyFields";
import { readNumber, writeChoices, type NumberField } from "./fields";
import {
  doubleBooms,
  LIFT_ID,
  LIFT_ROTORS,
  LIFT_SYSTEMS,
  RECOMMENDED_HOVER_THRUST_RATIO,
  rotorCount,
  selectedLift,
  thrustToWeight,
  type LiftSystem,
} from "./liftSystem";
import { installedPack } from "./powerSystem";
import type { Draft } from "./study";

interface Trial {
  system: LiftSystem;
  ratio: number;
  amps: number;
  powerOK: boolean;
}

// From N × πD²/4, the same circular disc area used in the hover model.
// This comparison needs only the selected diameter. It predicts no thrust.
export function equalDiscDiameterMm(draft: Draft) {
  const system = selectedLift(draft);
  if (!system || !doubleBooms(draft)) return null;
  return system.propDiameterMm * Math.sqrt(LIFT_ROTORS / rotorCount(draft));
}

// The measured propeller, motor and controller stay together. Recalculate
// takeoff mass and hover power for every trial, including the new disc area.
export function eightRotorSizing(draft: Draft) {
  if (!doubleBooms(draft)) return null;
  const current = selectedLift(draft);
  const battery = installedPack(draft)?.battery;
  if (!battery) return { status: "battery" } as const;
  const time = readNumber(draft, HOVER_TIME_S);
  const hoverIncluded = time.status === "ok" && time.value > 0;
  const missing: NumberField[] = [];
  if (time.status !== "ok" && time.status !== "missing") missing.push(HOVER_TIME_S);
  if (hoverIncluded && readNumber(draft, HOVER_FM).status !== "ok")
    missing.push(HOVER_FM);
  if (missing.length) return { status: "blocked" as const, missing, conflicts: [] };
  const count = rotorCount(draft);
  const trials: Trial[] = [];
  for (const system of LIFT_SYSTEMS) {
    if (system.volts !== battery.volts) continue;
    const result = evaluateFlight(
      writeChoices(draft, { [LIFT_ID]: system.id })
    );
    if (result.status === "blocked") return result;
    if (result.status !== "ok") continue;
    const powerOK = !result.evidence.some(
      ({ id, finding }) =>
        ["lift-supply", "pack-power", "reserve"].includes(id) &&
        finding === "not-met"
    );
    trials.push({
      system,
      ratio: thrustToWeight(system, result.takeoffKg, undefined, count),
      amps: count * system.test.amps,
      powerOK,
    });
  }

  // Prefer the smallest tested disc, breaking ties by installed mass.
  // A smaller prop on a heavier or wider motor is not a motor downsize.
  trials.sort(
    (a, b) =>
      a.system.propDiameterMm - b.system.propDiameterMm ||
      a.system.kg - b.system.kg
  );
  const best = trials.find(
    ({ system, ratio, powerOK }) =>
      powerOK &&
      ratio >= RECOMMENDED_HOVER_THRUST_RATIO &&
      (!current ||
        (system.propDiameterMm < current.propDiameterMm &&
          system.sizeMm[0] < current.sizeMm[0] &&
          system.sources[0].grams < current.sources[0].grams &&
          system.kg < current.kg))
  );
  return { status: "compared", current, trials, best, battery, count, hoverIncluded } as const;
}
