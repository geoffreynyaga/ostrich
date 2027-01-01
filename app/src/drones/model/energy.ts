import {
  engineCheck,
  FUEL_KG_PER_LITRE,
  isPetrol,
  selectedEngine,
} from "./engine";
import { installedPack, installedPower, motorCount } from "./powerSystem";
import { hardwareChecks } from "./hardware";
import { liftMotors, selectedLift, tiltsFront } from "./liftSystem";
import {
  GRAVITY_MPS2,
  SEA_LEVEL_DENSITY_KG_M3,
  SECONDS_PER_HOUR,
} from "../../domain/constants";
import { densityKgM3 } from "../../domain/atmosphere";
import { altitudeProfile } from "./altitudeFields";
import {
  AUXILIARY_POWER,
  CLIMB_RATE,
  HEADWIND,
  HOVER_FM,
  HOVER_TIME_S,
  PACK_POWER,
  RESERVE_SHARE,
  SURVEY_TURN_COUNT,
  TRANSITION_TIME_S,
} from "./energyFields";
import { readChoice, readNumber } from "./fields";
import { need, needGeometry, needShare, type Failed } from "./inputs";
import { landingOf, LAUNCH } from "./launchFields";
import { LIFT } from "./layoutFields";
import { ROLE, type PhaseId } from "./missionFields";
import { payloadPlan } from "./payloadFields";
import { rangeSummary } from "./rangeFields";
import { inducedFactor, zeroLiftDrag } from "./sizing";
import {
  BSFC_G_KWH,
  CONTROLLER_EFFICIENCY,
  CRUISE_SPEED,
  FRICTION,
  MOTOR_EFFICIENCY,
  PACK_EFFICIENCY,
  PROPELLER_EFFICIENCY,
  SPAN_EFFICIENCY,
  SPECIFIC_ENERGY,
  USABLE_SHARE,
} from "./sizingFields";
import type { Draft } from "./study";
import { timeRequirement } from "./timeFields";

export { densityKgM3 };

/** Kept, because making a formatter for every mass tried is slow. */
const WHOLE = new Intl.NumberFormat("en-GB");

/** The density relation holds in the troposphere only. */
const TROPOSPHERE_M = 11000;

export interface PhaseEnergy {
  id: PhaseId;
  label: string;
  massKg: number;
  minutes: number;
  liftCoefficient: number;
  liftToDrag: number;
  /** Electrical power drawn in level flight, electronics included. */
  levelW: number;
  /** The same in the climb, or in level flight when there is no climb. */
  peakW: number;
  /** Energy taken out of the cells, by use. */
  climbWh: number;
  levelWh: number;
  auxiliaryWh: number;
  totalWh: number;
  /** What a petrol engine does. The electrical figures leave it out. */
  engine?: { levelW: number; peakW: number; fuelKg: number };
}

/** Petrol for the whole flight, a landing at the site included. */
export interface FuelUse {
  burnedKg: number;
  reserveKg: number;
  loadedKg: number;
  /** Volume of the loaded fuel. */
  litres: number;
}

/** One charge of the battery and the phases it has to cover. */
export interface PackUse {
  phases: PhaseEnergy[];
  drawnWh: number;
}

export interface Check {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface EnergyAccounting {
  /** Nameplate energy of the pack before physical cutoff or policy reserve. */
  nominalWh: number;
  /** Energy held back for physical voltage cutoff / depth-of-discharge limit (1 - usableShare). */
  cutoffHoldbackWh: number;
  usableShare: number;
  /** Deliverable energy above physical cutoff (nominalWh * usableShare). */
  usableWh: number;
  /** Mission policy reserve held back from deliverable energy (usableWh * reserveShare). */
  reserveWh: number;
  reserveShare: number;
  /** Maximum energy available for mission segments (usableWh - reserveWh). */
  missionAllowanceWh: number;
  /** Drawn energy over the governing battery charge. */
  drawnWh: number;
  /** Remaining deliverable energy at landing (usableWh - drawnWh). */
  remainingWh: number;
  /** Total share of nameplate energy held back by cutoff + reserve together. */
  totalHoldbackShare: number;
  /** True when cutoff and policy reserve together withhold > 30% of nameplate energy. */
  possibleDoubleReserve: boolean;
}

export interface TurnEnergySummary {
  /** Whether banked turns were explicitly budgeted into mission time and energy. */
  budgeted: boolean;
  turnCount: number;
  bankAngleDeg: number;
  loadFactorG: number;
  /** Total duration of all 180° turns in seconds. */
  turnTimeS: number;
  /** Additional electrical energy due to turn duration and banked induced drag, Wh. */
  extraWh: number;
}

export interface EnergyResult {
  status: "ok";
  packs: PackUse[];
  usableWh: number;
  reserveWh: number;
  minutes: number;
  /** Electrical hover energy budgeted per charge when hover time and rotors are set. */
  hoverWh: number;
  /** Electrical bus power in hover, electronics included, when budgeted. */
  hoverW: number | null;
  /** Electrical transition energy budgeted per charge when transitionTimeS is set. */
  transitionWh: number;
  /** Electrical bus power during transition, electronics included, when budgeted. */
  transitionW: number | null;
  /** Diagnostic unbudgeted transition energy estimate (reference 30 s) when transition is omitted on VTOL. */
  unbudgetedTransitionEstimateWh: number | null;
  /** Banked survey turn budget (when surveyTurns entered) or reference 20-turn diagnostic for survey role. */
  turns: TurnEnergySummary | null;
  /** Explicit separation of nameplate energy, physical cutoff, and mission reserve. */
  accounting: EnergyAccounting;
  /** Longest hover one charge gives with cruise and reserve kept, in minutes. */
  longestHoverMin: number | null;
  /** Only with a petrol engine. */
  fuel?: FuelUse;
  checks: Check[];
  /** Parts of the flight no method here covers. */
  gaps: string[];
}

export interface PowerPolarPoint {
  speedKmh: number;
  propulsionW: number;
  totalW: number;
  whPerKm: number;
}

export interface PowerPolar {
  /** Shaft power of an engine, or electrical power with electronics. */
  source: "shaft" | "electrical";
  stallKmh: number;
  cruiseKmh: number;
  minPowerKmh: number;
  minDragKmh: number;
  bestRangeKmh: number;
  cruiseW: number;
  minPowerW: number;
  points: PowerPolarPoint[];
}

interface Leg {
  id: PhaseId;
  label: string;
  payloadKg: number;
  heightM: number;
  /** Height gained to reach this leg, never less than zero. */
  climbM: number;
  hours: number;
}

/** Thrust power over shaft power for an engine, or over electrical power. */
export const powerToThrust = (draft: Draft) =>
  needShare(draft, PROPELLER_EFFICIENCY) *
  (isPetrol(draft)
    ? 1
    : needShare(draft, MOTOR_EFFICIENCY) *
      needShare(draft, CONTROLLER_EFFICIENCY));

/** Answers for one mass and battery, with the inputs already read. */
export type FlightModel = (
  unloadedKg: number,
  batteryKg: number
) => EnergyResult;

interface Flight {
  elevationM: number;
  packs: Leg[][];
}

/** Every phase with its mass, height and time, grouped by battery charge. */
function flightOf(draft: Draft): Flight {
  const { elevationM, phases: heights } = altitudeProfile(draft);
  const payload = payloadPlan(draft).phases;
  const range = rangeSummary(draft);
  const time = timeRequirement(draft);
  const speed = need(draft, CRUISE_SPEED);
  const groundSpeed = speed - need(draft, HEADWIND);
  const climbRate = need(draft, CLIMB_RATE);
  const swapped = range.samePack === false;

  let from = 0;
  const legs = heights.map(({ id, label, heightM }, index): Leg => {
    const height = heightM ?? 0;
    // A swap means landing, so the next climb starts from the ground again.
    if (swapped && id === "return") from = 0;
    const climbM = Math.max(0, height - from);
    from = height;
    const distance = id === "outbound" ? range.outboundKm : range.returnKm;
    return {
      id,
      label,
      heightM: height,
      climbM,
      payloadKg: payload[index].massKg ?? 0,
      hours:
        id === "station"
          ? (time.stationMin ?? 0) / 60
          : (distance ?? 0) / groundSpeed,
    };
  });

  if (time.measure === "endurance" && time.requiredMin !== null) {
    const flown = legs.reduce(
      (sum, { hours, climbM }) =>
        sum + hours + climbM / climbRate / SECONDS_PER_HOUR,
      0
    );
    const short = time.requiredMin / 60 - flown;
    const at = legs.find(({ id }) => id === "station") ?? legs[0];
    if (short > 0) at.hours += short;
  }

  const back = legs.filter(({ id }) => swapped && id === "return");
  const out = legs.filter((leg) => !back.includes(leg));
  return {
    elevationM: elevationM ?? 0,
    packs: back.length ? [out, back] : [out],
  };
}

/**
 * Energy for each phase, as the sum of three separate uses: the climb to its
 * height, level flight over its distance or time, and the electronics. Level
 * power is drag times airspeed; a climb adds weight times climb rate. Climbs
 * earn no distance and descents return nothing, so both err towards more
 * energy. `unloadedKg` is everything but the payload, battery included. Needs
 * every input resolved, and reads them once for all masses tried. A petrol
 * engine takes the climb and level flight, so the battery keeps the rest. Its
 * fuel is burned at the mass at takeoff, which errs towards more.
 */
export function flightModel(draft: Draft): FlightModel | Failed {
  const speedKmh = need(draft, CRUISE_SPEED);
  if (need(draft, HEADWIND) >= speedKmh)
    return {
      status: "failed",
      message:
        "The headwind is as fast as the aircraft, so it never reaches the site. Raise the cruise airspeed or lower the headwind.",
    };
  const flight = flightOf(draft);
  const highest = Math.max(...flight.packs.flat().map((leg) => leg.heightM));
  if (flight.elevationM + highest > TROPOSPHERE_M)
    return {
      status: "failed",
      message:
        "The flight goes above 11 km, where the air density relation used here stops holding.",
    };

  const { wingAreaM2, wettedM2, aspectRatio } = needGeometry(draft);
  const cd0 = zeroLiftDrag(need(draft, FRICTION), wettedM2, wingAreaM2);
  const k = inducedFactor(aspectRatio, need(draft, SPAN_EFFICIENCY));
  const speed = (speedKmh * 1000) / SECONDS_PER_HOUR;
  const climbRate = need(draft, CLIMB_RATE);
  const auxiliaryW = need(draft, AUXILIARY_POWER);
  const packEfficiency = needShare(draft, PACK_EFFICIENCY);
  const petrol = isPetrol(draft);
  const toThrust = powerToThrust(draft);

  const reserveShare = needShare(draft, RESERVE_SHARE);
  const usableShare = needShare(draft, USABLE_SHARE);
  const installed = installedPower(draft);
  const pack = installedPack(draft);
  const engine = selectedEngine(draft);
  const fuelKgPerWh = petrol ? need(draft, BSFC_G_KWH) / 1e6 : 0;
  const packPower = pack?.wattsPerKg ?? need(draft, PACK_POWER);
  const nominalWhPerKg = pack?.whPerKg ?? need(draft, SPECIFIC_ENERGY);
  const usableWhPerKg = nominalWhPerKg * usableShare;
  const time = timeRequirement(draft);
  const hoverTime = readNumber(draft, HOVER_TIME_S);
  const hoverFm = readNumber(draft, HOVER_FM);
  const transitionTime = readNumber(draft, TRANSITION_TIME_S);
  const surveyTurnsEntry = readNumber(draft, SURVEY_TURN_COUNT);
  const lift = selectedLift(draft);
  const tilts = tiltsFront(draft);
  const isVtol =
    readChoice(draft, LAUNCH) === "vtol" || landingOf(draft) === "vertical";
  const isTailSitter = isVtol && readChoice(draft, LIFT) === "tail-sitter";
  const discM2 = (diameterMm: number) => Math.PI * (diameterMm / 2000) ** 2;
  let hoverAreaM2 = 0;
  if (lift) {
    hoverAreaM2 =
      liftMotors(draft) * discM2(lift.propDiameterMm) +
      (tilts && installed
        ? motorCount(draft) * discM2(installed.kit.propDiameterMm)
        : 0);
  } else if (isTailSitter && installed) {
    // Tail-sitters hover on their main cruise propellers.
    hoverAreaM2 = motorCount(draft) * discM2(installed.kit.propDiameterMm);
  }
  const hasHoverRotors =
    (lift !== null && (!tilts || installed !== null)) ||
    (isTailSitter && installed !== null);
  const hasHoverBudget =
    isVtol &&
    hasHoverRotors &&
    hoverAreaM2 > 0 &&
    hoverTime.status === "ok" &&
    hoverTime.value > 0 &&
    hoverFm.status === "ok";
  const effectiveFm =
    hoverFm.status === "ok" ? hoverFm.value / 100 : 0.65;
  const hasTransitionBudget =
    isVtol &&
    hasHoverRotors &&
    hoverAreaM2 > 0 &&
    transitionTime.status === "ok" &&
    transitionTime.value > 0;
  const hoverDriveEfficiency =
    hasHoverBudget || hasTransitionBudget || (isVtol && hasHoverRotors)
      ? needShare(draft, MOTOR_EFFICIENCY) *
        needShare(draft, CONTROLLER_EFFICIENCY)
      : 1;
  const launchDensity = densityKgM3(flight.elevationM);
  const role = readChoice(draft, ROLE);

  const gaps: string[] = [];
  if (hasHoverBudget && hasTransitionBudget) {
    // Both hover and transitions are explicitly budgeted in the energy total.
  } else if (hasHoverBudget) {
    gaps.push("Transition between hover and wing-borne cruise");
  } else if (hasTransitionBudget) {
    gaps.push("Vertical hover phases");
  } else {
    if (readChoice(draft, LAUNCH) === "vtol")
      gaps.push("Vertical takeoff and the transition to cruise");
    if (landingOf(draft) === "vertical")
      gaps.push("Transition from cruise and the vertical landing");
  }
  if (readChoice(draft, LAUNCH) === "wheels") gaps.push("Takeoff run");

  const phaseOf = (leg: Leg, unloadedKg: number): PhaseEnergy => {
    const massKg = unloadedKg + leg.payloadKg;
    const weight = massKg * GRAVITY_MPS2;
    const pressureArea =
      0.5 *
      densityKgM3(flight.elevationM + leg.heightM) *
      speed ** 2 *
      wingAreaM2;
    const liftCoefficient = weight / pressureArea;
    const dragCoefficient = cd0 + k * liftCoefficient ** 2;
    const levelW = (pressureArea * dragCoefficient * speed) / toThrust;
    const climbW = levelW + (weight * climbRate) / toThrust;
    const peakW = leg.climbM > 0 ? climbW : levelW;
    const climbHours = leg.climbM / climbRate / SECONDS_PER_HOUR;
    const climbWh = petrol ? 0 : (climbW * climbHours) / packEfficiency;
    const levelWh = petrol ? 0 : (levelW * leg.hours) / packEfficiency;
    const auxiliaryWh =
      (auxiliaryW * (climbHours + leg.hours)) / packEfficiency;
    return {
      id: leg.id,
      label: leg.label,
      massKg,
      minutes: (climbHours + leg.hours) * 60,
      liftCoefficient,
      liftToDrag: liftCoefficient / dragCoefficient,
      levelW: (petrol ? 0 : levelW) + auxiliaryW,
      peakW: (petrol ? 0 : peakW) + auxiliaryW,
      climbWh,
      levelWh,
      auxiliaryWh,
      totalWh: climbWh + levelWh + auxiliaryWh,
      ...(petrol && {
        engine: {
          levelW,
          peakW,
          fuelKg: (climbW * climbHours + levelW * leg.hours) * fuelKgPerWh,
        },
      }),
    };
  };

  // Banked 180° turn parameters (uses entered constraintTurnG or 25° reference bank).
  const enteredTurnG = Number(draft.choices.constraintTurnG);
  const turnLoadFactor =
    Number.isFinite(enteredTurnG) &&
    enteredTurnG >= 1.01 &&
    !draft.provisional.includes("constraintTurnG")
      ? enteredTurnG
      : 1 / Math.cos((25 * Math.PI) / 180);
  const turnBankDeg =
    (Math.acos(Math.min(1, 1 / turnLoadFactor)) * 180) / Math.PI;
  const tanBank = Math.tan((turnBankDeg * Math.PI) / 180);

  return (unloadedKg, batteryKg) => {
    const hoverPowerFor = (heaviestKg: number) => {
      if (!hasHoverRotors || hoverAreaM2 <= 0) return null;
      const weightN = heaviestKg * GRAVITY_MPS2;
      const vDisc = Math.sqrt(weightN / (2 * launchDensity * hoverAreaM2));
      const shaftW = (weightN * vDisc) / effectiveFm;
      return shaftW / hoverDriveEfficiency + auxiliaryW;
    };

    const hoverFor = (legs: Leg[]) => {
      if (!hasHoverBudget || hoverTime.status !== "ok" || hoverFm.status !== "ok")
        return { hoverW: null as number | null, hoverWh: 0 };
      const heaviestKg = Math.max(
        ...legs.map((leg) => unloadedKg + leg.payloadKg)
      );
      const busW = hoverPowerFor(heaviestKg)!;
      const wh = (busW * (hoverTime.value / SECONDS_PER_HOUR)) / packEfficiency;
      return { hoverW: busW, hoverWh: wh };
    };

    // Blended transition power (forward + reverse): 0.75 * hover propulsion + cruise propulsion + aux.
    const transitionFor = (legs: Leg[], phases: PhaseEnergy[]) => {
      if (!isVtol || !hasHoverRotors || hoverAreaM2 <= 0) {
        return {
          transitionW: null as number | null,
          transitionWh: 0,
          unbudgetedEstimateWh: null as number | null,
        };
      }
      const heaviestKg = Math.max(
        ...legs.map((leg) => unloadedKg + leg.payloadKg)
      );
      const hBusW = hoverPowerFor(heaviestKg)!;
      const hPropW = Math.max(0, hBusW - auxiliaryW);
      const cPropW = Math.max(
        0,
        (phases[0]?.levelW ?? auxiliaryW) - auxiliaryW
      );
      const transBusW = 0.75 * hPropW + cPropW + auxiliaryW;
      if (hasTransitionBudget && transitionTime.status === "ok") {
        const wh =
          (transBusW * (transitionTime.value / SECONDS_PER_HOUR)) /
          packEfficiency;
        return {
          transitionW: transBusW,
          transitionWh: wh,
          unbudgetedEstimateWh: null,
        };
      }
      // Diagnostic 30 s combined forward+reverse transition allowance (not added to drawnWh).
      const refWh = (transBusW * (30 / SECONDS_PER_HOUR)) / packEfficiency;
      return {
        transitionW: null,
        transitionWh: 0,
        unbudgetedEstimateWh: refWh,
      };
    };

    const turnsFor = (phases: PhaseEnergy[]): TurnEnergySummary | null => {
      const explicitCount =
        surveyTurnsEntry.status === "ok" && surveyTurnsEntry.value > 0
          ? surveyTurnsEntry.value
          : 0;
      const isSurveyDiagnostic = explicitCount === 0 && role === "survey";
      const turnCount = explicitCount > 0 ? explicitCount : isSurveyDiagnostic ? 20 : 0;
      if (turnCount <= 0 || tanBank <= 1e-6) return null;
      const stationPhase =
        phases.find((p) => p.id === "station") ?? phases[0];
      if (!stationPhase) return null;
      const turnTimeS = (turnCount * Math.PI * speed) / (GRAVITY_MPS2 * tanBank);
      const leg =
        flight.packs.flat().find((l) => l.id === stationPhase.id) ??
        flight.packs[0][0];
      const rho = densityKgM3(flight.elevationM + leg.heightM);
      const qS = 0.5 * rho * speed ** 2 * wingAreaM2;
      const clLevel = stationPhase.liftCoefficient;
      const cdTurn = cd0 + k * (turnLoadFactor * clLevel) ** 2;
      const turnPropW = (qS * cdTurn * speed) / toThrust;
      const turnBusW = (petrol ? 0 : turnPropW) + auxiliaryW;
      const extraWh =
        (turnBusW * (turnTimeS / SECONDS_PER_HOUR)) / packEfficiency;
      return {
        budgeted: explicitCount > 0,
        turnCount,
        bankAngleDeg: turnBankDeg,
        loadFactorG: turnLoadFactor,
        turnTimeS,
        extraWh,
      };
    };

    let peakHoverW: number | null = null;
    let maxHoverWh = 0;
    let peakTransitionW: number | null = null;
    let maxTransitionWh = 0;
    let unbudgetedTransitionEstimateWh: number | null = null;
    let turnsSummary: TurnEnergySummary | null = null;
    const packs = flight.packs.map((legs): PackUse => {
      const phases = legs.map((leg) => phaseOf(leg, unloadedKg));
      const hover = hoverFor(legs);
      const transition = transitionFor(legs, phases);
      const packTurns = turnsFor(phases);
      if (packTurns && (!turnsSummary || packTurns.budgeted)) {
        turnsSummary = packTurns;
      }
      if (hover.hoverW !== null) {
        peakHoverW =
          peakHoverW === null ? hover.hoverW : Math.max(peakHoverW, hover.hoverW);
      }
      maxHoverWh = Math.max(maxHoverWh, hover.hoverWh);
      if (transition.transitionW !== null) {
        peakTransitionW =
          peakTransitionW === null
            ? transition.transitionW
            : Math.max(peakTransitionW, transition.transitionW);
      }
      maxTransitionWh = Math.max(maxTransitionWh, transition.transitionWh);
      if (transition.unbudgetedEstimateWh !== null) {
        unbudgetedTransitionEstimateWh = Math.max(
          unbudgetedTransitionEstimateWh ?? 0,
          transition.unbudgetedEstimateWh
        );
      }
      const turnAddWh = packTurns?.budgeted ? packTurns.extraWh : 0;
      return {
        phases,
        drawnWh:
          phases.reduce((sum, { totalWh }) => sum + totalWh, 0) +
          hover.hoverWh +
          transition.transitionWh +
          turnAddWh,
      };
    });
    const phases = packs.flatMap((pack) => pack.phases);
    const nominalWh = batteryKg * nominalWhPerKg;
    const usableWh = batteryKg * usableWhPerKg;
    const cutoffHoldbackWh = Math.max(0, nominalWh - usableWh);
    const reserveWh = usableWh * reserveShare;
    const missionAllowanceWh = Math.max(0, usableWh - reserveWh);
    const mostDrawn = Math.max(...packs.map(({ drawnWh }) => drawnWh));
    const hoverMinutes =
      hasHoverBudget && hoverTime.status === "ok"
        ? (hoverTime.value / 60) * packs.length
        : 0;
    const transitionMinutes =
      hasTransitionBudget && transitionTime.status === "ok"
        ? (transitionTime.value / 60) * packs.length
        : 0;
    const budgetedTurnMinutes =
      turnsSummary && (turnsSummary as TurnEnergySummary).budgeted
        ? (turnsSummary as TurnEnergySummary).turnTimeS / 60
        : 0;
    const minutes =
      phases.reduce((sum, phase) => sum + phase.minutes, 0) +
      hoverMinutes +
      transitionMinutes +
      budgetedTurnMinutes;
    const cruisePeakW = Math.max(...phases.map((phase) => phase.peakW));
    const peakW = Math.max(
      cruisePeakW,
      peakHoverW ?? 0,
      peakTransitionW ?? 0
    );
    const limitW = batteryKg * packPower;
    const left = usableWh - mostDrawn;
    const totalHoldbackShare =
      nominalWh > 0 ? (cutoffHoldbackWh + reserveWh) / nominalWh : 0;
    const accounting: EnergyAccounting = {
      nominalWh,
      cutoffHoldbackWh,
      usableShare,
      usableWh,
      reserveWh,
      reserveShare,
      missionAllowanceWh,
      drawnWh: mostDrawn,
      remainingWh: left,
      totalHoldbackShare,
      possibleDoubleReserve:
        usableShare < 0.999 && reserveShare > 0.001 && totalHoldbackShare > 0.3,
    };
    const flownWh = Math.max(
      ...packs.map((pack) =>
        pack.phases.reduce((sum, { totalWh }) => sum + totalWh, 0)
      )
    );
    const longestHoverMin =
      peakHoverW === null
        ? null
        : (Math.max(0, usableWh - reserveWh - flownWh - maxTransitionWh) *
            packEfficiency *
            60) /
          peakHoverW;
    const round = (value: number) => WHOLE.format(Math.round(value));

    // A millionth covers rounding when the battery is sized to just fit.
    const slack = 1e-6;
    const gapNote = gaps.length
      ? ` Excludes unmodelled ${gaps.join(" and ").toLowerCase()}.`
      : "";
    const checks: Check[] = [
      {
        id: "reserve",
        label: "Reserve at landing",
        passed: left >= reserveWh - usableWh * slack,
        detail: `${round(Math.abs(left))} Wh ${left < 0 ? "short" : "left"} of ${round(usableWh)} Wh deliverable (${round(nominalWh)} Wh nominal), ${round(reserveWh)} Wh policy reserve required.${gapNote}`,
      },
      {
        id: "pack-power",
        label: "Battery power",
        passed: peakW <= limitW * (1 + slack),
        detail: `${round(peakW)} W at most, ${round(limitW)} W continuous allowed`,
      },
    ];
    if (installed)
      checks.push(
        ...hardwareChecks(
          installed.kit,
          motorCount(draft),
          cruisePeakW,
          auxiliaryW
        )
      );
    if (engine)
      checks.push(
        engineCheck(
          engine,
          flight.packs.flat().map(({ heightM }, index) => ({
            shaftW: phases[index].engine?.peakW ?? 0,
            sigma:
              densityKgM3(flight.elevationM + heightM) /
              SEA_LEVEL_DENSITY_KG_M3,
          }))
        )
      );
    if (time.measure === "deadline" && time.requiredMin !== null)
      checks.push({
        id: "deadline",
        label: "Deadline",
        passed: minutes <= time.requiredMin,
        detail: `${round(minutes)} min flown, ${round(time.requiredMin)} min allowed`,
      });

    const burnedKg = phases.reduce(
      (sum, phase) => sum + (phase.engine?.fuelKg ?? 0),
      0
    );
    const fuelKg = burnedKg / (1 - reserveShare);

    return {
      status: "ok",
      ...(petrol && {
        fuel: {
          burnedKg,
          reserveKg: fuelKg - burnedKg,
          loadedKg: fuelKg,
          litres: fuelKg / FUEL_KG_PER_LITRE,
        },
      }),
      packs,
      usableWh,
      reserveWh,
      minutes,
      hoverWh: maxHoverWh,
      hoverW: peakHoverW,
      transitionWh: maxTransitionWh,
      transitionW: peakTransitionW,
      unbudgetedTransitionEstimateWh,
      turns: turnsSummary,
      accounting,
      longestHoverMin,
      checks,
      gaps,
    };
  };
}

/**
 * Level-flight power curve across design-derived airspeeds at the cruise
 * altitude and loaded mass, at the shaft for a petrol engine. Reports V_Pmin (best endurance), V_Dmin
 * (minimum aerodynamic drag), and actual best-range speed including electronics.
 */
export function powerPolar(
  draft: Draft,
  massKg: number,
  stallKmh: number
): PowerPolar | null {
  const { elevationM, phases } = altitudeProfile(draft);
  const { wingAreaM2, wettedM2, aspectRatio } = needGeometry(draft);
  const cruiseKmh = need(draft, CRUISE_SPEED);
  const cd0 = zeroLiftDrag(need(draft, FRICTION), wettedM2, wingAreaM2);
  const k = inducedFactor(aspectRatio, need(draft, SPAN_EFFICIENCY));
  const petrol = isPetrol(draft);
  const auxiliaryW = petrol ? 0 : need(draft, AUXILIARY_POWER);
  const toThrust = powerToThrust(draft);
  const cruiseAltM =
    (elevationM ?? 0) + Math.max(0, ...phases.map((p) => p.heightM ?? 0));
  if (cruiseAltM > TROPOSPHERE_M || massKg <= 0 || cd0 <= 0 || k <= 0) {
    return null;
  }

  const rho = densityKgM3(cruiseAltM);
  const weightN = massKg * GRAVITY_MPS2;
  const minDragMps = Math.sqrt(
    ((2 * weightN) / (rho * wingAreaM2)) * Math.sqrt(k / cd0)
  );
  const minPowerMps = Math.sqrt(
    ((2 * weightN) / (rho * wingAreaM2)) * Math.sqrt(k / (3 * cd0))
  );
  const minDragKmh = minDragMps * 3.6;
  const minPowerKmh = minPowerMps * 3.6;

  const evalAt = (speedKmh: number): PowerPolarPoint => {
    const v = speedKmh / 3.6;
    const qS = 0.5 * rho * v * v * wingAreaM2;
    const cl = weightN / qS;
    const cd = cd0 + k * cl * cl;
    const propulsionW = (qS * cd * v) / toThrust;
    const totalW = propulsionW + auxiliaryW;
    return { speedKmh, propulsionW, totalW, whPerKm: totalW / speedKmh };
  };

  const lowKmh = Math.max(5, Math.min(stallKmh * 0.9, minPowerKmh * 0.85));
  const highKmh = Math.max(cruiseKmh * 1.5, minDragKmh * 1.6, lowKmh + 20);
  const count = 41;
  const points = Array.from({ length: count }, (_, i) =>
    evalAt(lowKmh + ((highKmh - lowKmh) * i) / (count - 1))
  );
  const bestRange = points
    .filter((p) => p.speedKmh >= stallKmh)
    .reduce((best, point) => (point.whPerKm < best.whPerKm ? point : best), points[points.length - 1]);

  return {
    source: petrol ? "shaft" : "electrical",
    stallKmh,
    cruiseKmh,
    minPowerKmh,
    minDragKmh,
    bestRangeKmh: bestRange.speedKmh,
    cruiseW: evalAt(cruiseKmh).totalW,
    minPowerW: evalAt(minPowerKmh).totalW,
    points,
  };
}
