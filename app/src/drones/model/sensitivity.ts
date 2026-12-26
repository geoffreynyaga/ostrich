import type {
  BindingDiagnosis,
  FeasibilityStatus,
  RequirementCostCard,
  SensitivityMetricSeries,
} from "../../api/sensitivity";
import {
  addsOrSaves,
  formatChange,
  formatFigure,
  roundsToZero,
  tornadoSeries,
  type Metric,
  type Outcome,
  type Parameter,
} from "../../compute/tornado";
import {
  altitudeEntry,
  altitudeProfile,
  altitudeUnit,
  CEILING,
  CEILING_DATUM,
  CRUISE_ALTITUDES,
  CRUISE_DATUM,
  heightLabel,
} from "./altitudeFields";
import { SPAN } from "./designFields";
import { installedEngine, isPetrol } from "./engine";
import { PACK_POWER } from "./energyFields";
import {
  evaluate,
  LAUNCH_MARGIN,
  type Evaluation,
  type Unsettled,
} from "./evaluate";
import { LAUNCH_SPEED, MAX_LIFT } from "./evidenceFields";
import {
  readChoice,
  readNumber,
  toText,
  writeChoices,
  type NumberField,
} from "./fields";
import { heaviestPayload, need, type Blocked, type Failed } from "./inputs";
import { LAUNCH } from "./launchFields";
import { MASS_LIMIT, SPAN_LIMIT } from "./limitFields";
import { hasPhase } from "./missionFields";
import { brokenLimits } from "./objectives";
import {
  COLLECTED_MASS,
  collects,
  DELIVERED_MASS,
  delivers,
  PAYLOAD_MASS,
} from "./payloadFields";
import { installedPack, installedPower } from "./powerSystem";
import { OUTBOUND_KM, rangeSummary, RETURN_KM } from "./rangeFields";
import { CRUISE_SPEED } from "./sizingFields";
import type { Draft } from "./study";
import { REQUIRED_TIME, timeUnit } from "./timeFields";

export type DroneSensitivityMetric =
  | "takeoffKg"
  | "batteryKg"
  | "enduranceMin"
  | "cruisePowerW";

type Series = Record<
  DroneSensitivityMetric,
  SensitivityMetricSeries<DroneSensitivityMetric>
>;

export interface DroneSensitivityOk {
  status: "ok";
  baseline: Record<DroneSensitivityMetric, number>;
  /** The battery chosen on Equipment, which no requirement can resize. */
  fixedBattery: boolean;
  metrics: Series;
  costCards: RequirementCostCard[];
  diagnosis: BindingDiagnosis;
}

export type DroneSensitivityResult =
  | DroneSensitivityOk
  | Blocked
  | Failed
  | Unsettled;

const sum = (values: number[]) =>
  values.reduce((total, value) => total + value, 0);

const phasesFlown = ({ energy }: Evaluation) =>
  energy.packs.flatMap(({ phases }) => phases);

/** Level-flight power, averaged over the time spent in each phase. */
function cruisePowerW(result: Evaluation): number | null {
  const phases = phasesFlown(result);
  const minutes = sum(phases.map((phase) => phase.minutes));
  if (minutes <= 0) return null;
  return (
    sum(
      phases.map(
        ({ engine, levelW, minutes: flown }) =>
          (engine ? engine.levelW : levelW) * flown
      )
    ) / minutes
  );
}

/**
 * How long the baseline's battery or fuel lasts at the rate this design uses
 * it, so that a design needing a bigger battery does not look longer-lived.
 */
function enduranceMin(
  result: Evaluation,
  baseline: Evaluation,
  fixedBattery: boolean
): number | null {
  const { energy } = result;
  const flownMin = sum(phasesFlown(result).map(({ minutes }) => minutes));
  const hoverMin = energy.minutes - flownMin;
  if (energy.fuel && baseline.energy.fuel) {
    if (energy.fuel.burnedKg <= 0) return null;
    return (
      (baseline.energy.fuel.burnedKg / energy.fuel.burnedKg) * flownMin +
      hoverMin
    );
  }
  const longest = energy.packs
    .map(({ phases }) => ({
      minutes: sum(phases.map(({ minutes }) => minutes)),
      wattHours: sum(phases.map(({ totalWh }) => totalWh)),
    }))
    .reduce((most, next) => (next.wattHours > most.wattHours ? next : most));
  if (longest.wattHours <= 0) return null;
  const charge = fixedBattery ? energy : baseline.energy;
  const availableWh = charge.usableWh - charge.reserveWh - charge.hoverWh;
  return (availableWh / longest.wattHours) * longest.minutes + hoverMin;
}

/** The limits this design is held to, with the share of each left unused. */
function marginsOf(draft: Draft, result: Evaluation) {
  const { energy } = result;
  const phases = phasesFlown(result);
  const spare = new Map<string, number>();
  /** Skips a limit of zero, such as the battery of a study that needs none. */
  const leave = (id: string, used: number, limit: number) => {
    if (limit > 0) spare.set(id, 1 - used / limit);
  };

  const drawnWh = Math.max(...energy.packs.map((pack) => pack.drawnWh));
  leave("reserve", drawnWh + energy.reserveWh, energy.usableWh);
  const powerLimitW =
    result.batteryKg *
    (installedPack(draft)?.wattsPerKg ?? need(draft, PACK_POWER));
  const peakW = Math.max(
    ...phases.map((phase) => phase.peakW),
    ...(energy.hoverW === null ? [] : [energy.hoverW])
  );
  leave("pack-power", peakW, powerLimitW);
  leave(
    "cruise-lift",
    Math.max(...phases.map((phase) => phase.liftCoefficient)),
    need(draft, MAX_LIFT)
  );
  if (readChoice(draft, LAUNCH) !== "vtol")
    leave(
      "launch-speed",
      LAUNCH_MARGIN * result.stallKmh,
      need(draft, LAUNCH_SPEED)
    );

  const checks = result.evidence
    .filter(({ id, finding }) => finding === "not-met" || spare.has(id))
    .map(({ id, label, detail, finding }) => ({
      id,
      label,
      detail,
      spare: spare.get(id) ?? null,
      failed: finding === "not-met",
    }));
  const limit = (
    field: NumberField,
    label: string,
    value: number,
    unit: string
  ) => {
    const most = readNumber(draft, field);
    if (most.status !== "ok") return [];
    return [
      {
        id: field.id,
        label,
        detail: `${formatFigure(value, 2)} ${unit} of ${formatFigure(most.value, 2)} ${unit}`,
        spare: 1 - value / most.value,
        failed: value > most.value,
      },
    ];
  };
  return [
    ...checks,
    ...limit(SPAN_LIMIT, "Wingspan limit", need(draft, SPAN), "m"),
    ...limit(MASS_LIMIT, "Takeoff mass limit", result.takeoffKg, "kg"),
  ].sort(
    (a, b) =>
      Number(b.failed) - Number(a.failed) ||
      (a.spare ?? Infinity) - (b.spare ?? Infinity)
  );
}

function diagnose(
  draft: Draft,
  baseline: Evaluation,
  fixedBattery: boolean
): BindingDiagnosis {
  const margins = marginsOf(draft, baseline);
  const [tightest] = margins;
  let headline = `${tightest.label} has the smallest margin`;
  if (tightest.failed) headline = `${tightest.label}: not met`;
  // The battery is made just big enough for one of these two, so nothing is left.
  else if (!fixedBattery && ["reserve", "pack-power"].includes(tightest.id))
    headline = `${tightest.label} sets the battery size`;
  const statusOf = (failed: boolean): FeasibilityStatus =>
    failed ? "infeasible" : "feasible";
  return {
    headline,
    bindingLimit: tightest.label,
    status: statusOf(tightest.failed),
    margins: margins.map(({ label, detail, failed }) => ({
      label,
      detail,
      status: statusOf(failed),
    })),
  };
}

interface DroneParameter extends Parameter {
  /** The study with this value, and any limit the value itself breaks. */
  at: (value: number) => { draft: Draft; failure?: string };
}

/** Needs a draft that evaluates, so that every entry read here is resolved. */
function parametersOf(draft: Draft): DroneParameter[] {
  const scaled = (fields: NumberField[], factor: number) => ({
    draft: writeChoices(
      draft,
      Object.fromEntries(
        fields.map((field) => [field.id, toText(need(draft, field) * factor)])
      )
    ),
  });
  const whole = (
    parameter: Omit<DroneParameter, "at">,
    fields: NumberField[]
  ): DroneParameter => ({
    ...parameter,
    at: (value) => scaled(fields, value / parameter.baseline),
  });

  const legs = [
    ...(hasPhase(draft, "outbound") ? [OUTBOUND_KM] : []),
    ...(hasPhase(draft, "return") ? [RETURN_KM] : []),
  ];
  const { totalKm } = rangeSummary(draft);
  const mission =
    totalKm === null
      ? whole(
          {
            id: "range",
            label: "Mission time",
            unit: "min",
            decimals: 0,
            baseline:
              need(draft, REQUIRED_TIME) * (timeUnit(draft) === "h" ? 60 : 1),
            rate: { per: 10, label: "10 min" },
          },
          [REQUIRED_TIME]
        )
      : whole(
          {
            id: "range",
            label: "Mission range",
            unit: "km",
            decimals: 0,
            baseline: totalKm,
            rate: { per: 10, label: "10 km" },
          },
          legs
        );

  const driveKnown =
    installedPower(draft) !== null || installedEngine(draft) !== null;
  const drive = isPetrol(draft) ? "engine" : "motor";
  const parameters = [
    mission,
    whole(
      {
        id: "cruiseSpeed",
        label: "Cruise airspeed",
        unit: "km/h",
        decimals: 0,
        baseline: need(draft, CRUISE_SPEED),
        rate: { per: 10, label: "10 km/h" },
        uncounted: driveKnown
          ? undefined
          : {
              note: `${drive} mass not counted`,
              reason: `Propulsion is a fixed share of the mass, so a faster drone gets no heavier ${drive} here. Choose one on Equipment to use its real mass.`,
            },
      },
      [CRUISE_SPEED]
    ),
    whole(
      {
        id: "span",
        label: "Wingspan",
        unit: "m",
        decimals: 2,
        baseline: need(draft, SPAN),
        rate: { per: 0.1, label: "0.1 m" },
        uncounted: {
          note: "wing mass not counted",
          reason:
            "Structure is a fixed share of the mass, so a longer wing gets no heavier here and a shorter one no lighter.",
        },
      },
      [SPAN]
    ),
  ];

  const payloadKg = heaviestPayload(draft);
  // Nothing aboard leaves no share of it to vary.
  if (payloadKg > 0)
    parameters.push(
      whole(
        {
          id: "payloadMass",
          label: "Payload mass",
          unit: "kg",
          decimals: 2,
          baseline: payloadKg,
          rate: { per: 1, label: "kg of payload" },
        },
        [
          PAYLOAD_MASS,
          ...(delivers(draft) ? [DELIVERED_MASS] : []),
          ...(collects(draft) ? [COLLECTED_MASS] : []),
        ]
      )
    );

  const { phases, ceilingM } = altitudeProfile(draft);
  const heights = phases.flatMap(({ id, heightM }) =>
    heightM === null ? [] : [{ id, heightM }]
  );
  const highestM = Math.max(...heights.map(({ heightM }) => heightM));
  parameters.push({
    id: "cruiseAltitude",
    label: "Cruise altitude",
    unit: "m",
    decimals: 0,
    baseline: highestM,
    rate: { per: 100, label: "100 m" },
    at: (value) => {
      const changes = Object.fromEntries(
        heights.map(({ id, heightM }) => [
          CRUISE_ALTITUDES[id].id,
          toText(
            altitudeEntry(draft, CRUISE_DATUM, (heightM * value) / highestM)
          ),
        ])
      );
      if (ceilingM === null || value <= ceilingM)
        return { draft: writeChoices(draft, changes) };
      // The model stops at the ceiling. A raised one shows what lies past it.
      return {
        draft: writeChoices(draft, {
          ...changes,
          [CEILING.id]: toText(
            altitudeEntry(draft, CEILING_DATUM, Math.ceil(value) + 1)
          ),
        }),
        failure: `Above the ${heightLabel(ceilingM, altitudeUnit(draft))} maximum altitude`,
      };
    },
  });
  return parameters;
}

/** Only requirements whose whole cost the sizing counts get a card. */
function costCardsOf(
  metrics: Series,
  fixedBattery: boolean,
  stepFraction: number
): RequirementCostCard[] {
  const percent = Math.round(stepFraction * 100);
  const find = (metric: DroneSensitivityMetric, id: string) =>
    metrics[metric].items.find((item) => item.id === id);
  const cards: RequirementCostCard[] = [];

  const mission = find("takeoffKg", "range");
  if (mission) {
    const what = mission.label === "Mission range" ? "range" : "flight time";
    const severity = mission.high.causesFailure ? "limit" : "neutral";
    if (fixedBattery)
      cards.push({
        id: "drone-range-cost",
        headline: mission.high.causesFailure
          ? `${percent}% more ${what} breaks a limit`
          : `${percent}% more ${what} fits the chosen battery`,
        detail: mission.high.failureReason ?? undefined,
        severity,
      });
    else if (mission.marginalSlope !== null) {
      const battery = find("batteryKg", "range")?.marginalSlope;
      cards.push({
        id: "drone-range-cost",
        headline: `10 ${mission.parameterUnit} more ${what} ${addsOrSaves(mission.marginalSlope * 10, "kg", 2)}`,
        detail:
          typeof battery === "number"
            ? `${formatFigure(battery * 10, 2)} kg of it is battery`
            : undefined,
        severity,
      });
    }
  }

  const payload = find("takeoffKg", "payloadMass")?.high;
  if (payload && payload.delta !== null) {
    const minutes = find("enduranceMin", "payloadMass")?.high.delta;
    cards.push({
      id: "drone-payload-cost",
      headline: `${percent}% more payload ${addsOrSaves(payload.delta, "kg", 2)}`,
      detail:
        payload.failureReason ??
        (typeof minutes === "number" && !roundsToZero(minutes, 1)
          ? `${formatChange(minutes, "min", 1)} endurance`
          : undefined),
      severity: payload.causesFailure ? "limit" : "neutral",
    });
  }

  const lever = metrics.enduranceMin.items.find(
    ({ id, uncounted }) =>
      uncounted === null && id !== "range" && id !== "payloadMass"
  );
  if (!lever) return cards;
  const better = [lever.high, lever.low].reduce((a, b) =>
    (b.delta ?? -Infinity) > (a.delta ?? -Infinity) ? b : a
  );
  if (better.delta !== null && !roundsToZero(better.delta, 1))
    cards.push({
      id: "drone-endurance-lever",
      headline: `${percent}% ${
        better.direction === "high" ? "more" : "less"
      } ${lever.label.toLowerCase()} adds ${formatFigure(better.delta, 1)} min`,
      detail: better.failureReason ?? undefined,
      severity: better.causesFailure ? "limit" : "neutral",
    });
  return cards;
}

/**
 * What each requirement costs a drone. Every requirement is moved by the step
 * either way, one at a time, on a copy of the study.
 */
export function analyzeDroneSensitivity(
  draft: Draft,
  stepFraction: number
): DroneSensitivityResult {
  const baseline = evaluate(draft);
  if (baseline.status !== "ok") return baseline;
  const fixedBattery = installedPower(draft) !== null;

  const minutes = enduranceMin(baseline, baseline, fixedBattery);
  const watts = cruisePowerW(baseline);
  if (minutes === null || watts === null)
    return {
      status: "failed",
      message: "The flight has no cruise. Enter a distance or a time.",
    };

  const failuresOf = (study: Draft, result: Evaluation) => [
    ...result.evidence
      .filter(({ finding }) => finding === "not-met")
      .map(({ label }) => `${label} not met`),
    ...brokenLimits(study, result).map((label) => `${label} exceeded`),
  ];
  const already = new Set(failuresOf(draft, baseline));
  const outcomeOf = ({
    draft: study,
    failure,
  }: ReturnType<DroneParameter["at"]>): Outcome<Evaluation> => {
    const result = evaluate(study);
    if (result.status === "ok") {
      const failures = [
        ...(failure ? [failure] : []),
        ...failuresOf(study, result).filter((item) => !already.has(item)),
      ];
      return { state: result, failure: failures.join(", ") || null };
    }
    if (result.status === "failed")
      return { state: null, failure: result.message };
    if (result.status === "not-converged")
      return { state: null, failure: "The mass does not settle" };
    return {
      state: null,
      failure: [
        ...result.missing.map(({ label }) => `${label} is out of range`),
        ...result.conflicts.map(({ message }) => message),
      ].join(" "),
    };
  };
  const tested = parametersOf(draft).map(({ at, ...parameter }) => ({
    parameter,
    low: outcomeOf(at(parameter.baseline * (1 - stepFraction))),
    high: outcomeOf(at(parameter.baseline * (1 + stepFraction))),
  }));

  const specs: Metric<Evaluation, DroneSensitivityMetric>[] = [
    {
      id: "takeoffKg",
      label: "Takeoff mass",
      unit: "kg",
      decimals: 2,
      read: ({ takeoffKg }) => takeoffKg,
    },
    {
      id: "batteryKg",
      label: "Battery mass",
      unit: "kg",
      decimals: 2,
      read: ({ batteryKg }) => batteryKg,
    },
    {
      id: "enduranceMin",
      label: "Endurance",
      unit: "min",
      decimals: 1,
      read: (result) => enduranceMin(result, baseline, fixedBattery),
    },
    {
      id: "cruisePowerW",
      label: "Cruise power",
      unit: "W",
      decimals: 0,
      read: cruisePowerW,
    },
  ];
  const metrics = Object.fromEntries(
    specs.map((metric) => [
      metric.id,
      tornadoSeries(metric, baseline, tested, stepFraction),
    ])
  ) as Series;

  return {
    status: "ok",
    baseline: {
      takeoffKg: baseline.takeoffKg,
      batteryKg: baseline.batteryKg,
      enduranceMin: minutes,
      cruisePowerW: watts,
    },
    fixedBattery,
    metrics,
    costCards: costCardsOf(metrics, fixedBattery, stepFraction),
    diagnosis: diagnose(draft, baseline, fixedBattery),
  };
}
