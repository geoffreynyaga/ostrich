import {
  GRAVITY_MPS2,
  SEA_LEVEL_DENSITY_KG_M3,
  SECONDS_PER_HOUR,
} from "../../domain/constants";
import { altitudeProfile } from "./altitudeFields";
import { densityKgM3 } from "./energy";
import { AUXILIARY_POWER } from "./energyFields";
import { isPetrol } from "./engine";
import type { Evaluation } from "./evaluate";
import { numberOrUsual, readChoice, readNumber } from "./fields";
import { packCells, selectedHardware, type Hardware } from "./hardware";
import { LAUNCH } from "./launchFields";
import { LIFT } from "./layoutFields";
import {
  liftMotors,
  RECOMMENDED_HOVER_THRUST_RATIO,
  rotorCount,
  selectedLift,
  tiltsFront,
} from "./liftSystem";
import { installedPack, installedPower, motorCount } from "./powerSystem";
import {
  CONTROLLER_EFFICIENCY,
  CRUISE_SPEED,
  MOTOR_EFFICIENCY,
  PROPELLER_EFFICIENCY,
} from "./sizingFields";
import type { Draft } from "./study";

export const PROPULSION_MODEL_VERSION = "1.0.0";

export interface PropellerPolarPoint {
  /** Advance ratio J = V / (n * D). */
  j: number;
  /** Thrust coefficient Ct = T / (rho * n^2 * D^4). */
  ct: number;
  /** Power coefficient Cp = P_shaft / (rho * n^3 * D^5). */
  cp: number;
}

export interface PropellerRpmRow {
  rpm: number;
  points: PropellerPolarPoint[];
}

export interface PropellerPerformanceTable {
  id: string;
  propName: string;
  diameterIn: number;
  pitchIn: number;
  version: string;
  datasetDate: string;
  source: string;
  sourceKind: "manufacturer-simulation" | "wind-tunnel" | "flight-test";
  rows: PropellerRpmRow[];
}

const propellerTables = new Map<string, PropellerPerformanceTable>();

/** Register a versioned propeller Ct/Cp table (e.g. APC PER3 or wind-tunnel data). */
export function registerPropellerTable(table: PropellerPerformanceTable): void {
  propellerTables.set(table.id, table);
}

/** Look up a registered propeller performance table by name or diameter/pitch. */
export function findPropellerTable(
  propName: string,
  diameterMm: number,
  pitchMm: number
): PropellerPerformanceTable | null {
  const diameterIn = diameterMm / 25.4;
  const pitchIn = pitchMm / 25.4;
  const norm = propName.toLowerCase().trim();
  for (const table of propellerTables.values()) {
    if (table.propName.toLowerCase().trim() === norm) return table;
  }
  for (const table of propellerTables.values()) {
    if (
      Math.abs(table.diameterIn - diameterIn) < 0.05 &&
      Math.abs(table.pitchIn - pitchIn) < 0.05
    ) {
      return table;
    }
  }
  return null;
}

/**
 * Interpolate Ct and Cp within a single RPM row at advance ratio J.
 * Returns null if J lies outside the positive-thrust domain (never extrapolates
 * negative thrust or past the table's zero-thrust limit).
 */
function interpolateRow(
  points: PropellerPolarPoint[],
  j: number
): { ct: number; cp: number } | null {
  if (points.length < 2 || j < points[0].j) return null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (j <= b.j) {
      if (a.ct <= 0 && b.ct <= 0) return null;
      const span = b.j - a.j;
      const t = span > 0 ? (j - a.j) / span : 0;
      const ct = a.ct + t * (b.ct - a.ct);
      const cp = a.cp + t * (b.cp - a.cp);
      return ct > 0 && cp > 0 ? { ct, cp } : null;
    }
  }
  return null;
}

/**
 * Bilinear interpolation of Ct and Cp at equal J between adjacent RPM rows.
 * Matches independent audit methodology without extrapolating negative thrust.
 */
export function interpolatePropellerTable(
  table: PropellerPerformanceTable,
  rpm: number,
  j: number
): { ct: number; cp: number } | null {
  const rows = [...table.rows].sort((a, b) => a.rpm - b.rpm);
  if (!rows.length) return null;
  if (rpm <= rows[0].rpm) return interpolateRow(rows[0].points, j);
  if (rpm >= rows[rows.length - 1].rpm) {
    return interpolateRow(rows[rows.length - 1].points, j);
  }
  for (let i = 1; i < rows.length; i++) {
    const lo = rows[i - 1];
    const hi = rows[i];
    if (rpm <= hi.rpm) {
      const a = interpolateRow(lo.points, j);
      const b = interpolateRow(hi.points, j);
      if (!a || !b) return null;
      const t = (rpm - lo.rpm) / (hi.rpm - lo.rpm);
      return {
        ct: a.ct + t * (b.ct - a.ct),
        cp: a.cp + t * (b.cp - a.cp),
      };
    }
  }
  return null;
}

/**
 * Loaded back-EMF fraction at full-throttle static bench test, used to anchor
 * static Ct0 and Cp0 when no measured propeller table is bundled.
 */
const BENCH_BEMF_SHARE = 0.82;
/** Zero-thrust advance ratio multiplier over geometric pitch/diameter (P/D). */
const ZERO_THRUST_J_OVER_PD = 1.28;
/** Typical LiPo / Li-ion open-circuit cell voltages. */
const OCV_TAKEOFF_V_PER_CELL = 4.05;
const OCV_NOMINAL_V_PER_CELL = 3.7;
const OCV_LANDING_RESERVE_V_PER_CELL = 3.55;
/** Tail-sitter vertical takeoff thrust-to-weight target for margin check. */
export const TAILSITTER_TAKEOFF_THRUST_RATIO = 1.5;

export interface BenchAnchoredPolar {
  ct0: number;
  cp0: number;
  jZeroThrust: number;
  benchRpm: number;
  evalAt: (j: number) => { ct: number; cp: number } | null;
}

/**
 * Fixed-pitch propeller advance-ratio model anchored to the selected motor's
 * static bench test point (testV, testA, testThrustG, KV, diameter, pitch).
 */
export function benchAnchoredPolar(kit: Hardware): BenchAnchoredPolar {
  const dM = kit.propDiameterMm / 1000;
  const pM = kit.propPitchMm / 1000;
  const pitchRatio = dM > 0 ? pM / dM : 0.5;
  const benchRpm = BENCH_BEMF_SHARE * kit.motor.kv * kit.motor.testV;
  const nBench = benchRpm / 60;
  const thrustN = (kit.motor.testThrustG / 1000) * GRAVITY_MPS2;
  const shaftW = BENCH_BEMF_SHARE * kit.motor.testW;
  const ct0 =
    nBench > 0 && dM > 0
      ? thrustN / (SEA_LEVEL_DENSITY_KG_M3 * nBench ** 2 * dM ** 4)
      : 0.08;
  const cp0 =
    nBench > 0 && dM > 0
      ? shaftW / (SEA_LEVEL_DENSITY_KG_M3 * nBench ** 3 * dM ** 5)
      : 0.03;
  const jZeroThrust = Math.max(0.25, ZERO_THRUST_J_OVER_PD * pitchRatio);

  return {
    ct0,
    cp0,
    jZeroThrust,
    benchRpm,
    evalAt(j: number) {
      if (j < 0 || j >= jZeroThrust) return null;
      const u = j / jZeroThrust;
      const ct = ct0 * (1 - u) * (1 + 0.45 * u);
      // Profile blade drag leaves residual power absorption near zero thrust,
      // causing efficiency eta_p = J * Ct / Cp to fall sharply near pitch speed.
      const cp = Math.max(
        0.15 * cp0,
        cp0 * (1 + 0.15 * u - 0.81 * u ** 2.5)
      );
      return ct > 0 && cp > 0 ? { ct, cp } : null;
    },
  };
}

/**
 * Estimate pack internal resistance in ohms from cell count and capacity when
 * no cell impedance datasheet value is supplied.
 */
export function estimatePackResistanceOhm(
  volts: number,
  wh: number,
  modules = 1
): number {
  const cells = Math.max(1, packCells(volts));
  const capacityAh = wh > 0 && volts > 0 ? wh / volts : 5;
  const parallel = Math.max(1, modules);
  const perParallelAh = Math.max(0.5, capacityAh / parallel);
  // Typical 21700 / UAV LiPo cell resistance ~0.08 ohm-Ah / Ah, bounded cleanly.
  const cellOhm = Math.min(0.04, Math.max(0.003, 0.08 / perParallelAh));
  return (cells * cellOhm) / parallel;
}

export interface VoltageSagPoint {
  ocvV: number;
  loadedV: number | null;
  busCurrentA: number | null;
  voltageDropV: number | null;
  collapsed: boolean;
}

/**
 * Solve loaded battery terminal voltage V_bus for constant bus power P_bus:
 *   P_bus = V_bus * (V_ocv - V_bus) / R_pack.
 */
export function solveVoltageSag(
  ocvV: number,
  resistanceOhm: number,
  busPowerW: number
): VoltageSagPoint {
  if (busPowerW <= 0) {
    return {
      ocvV,
      loadedV: ocvV,
      busCurrentA: 0,
      voltageDropV: 0,
      collapsed: false,
    };
  }
  const disc = ocvV * ocvV - 4 * resistanceOhm * busPowerW;
  if (disc < 0) {
    return {
      ocvV,
      loadedV: null,
      busCurrentA: null,
      voltageDropV: null,
      collapsed: true,
    };
  }
  const loadedV = 0.5 * (ocvV + Math.sqrt(disc));
  const busCurrentA = busPowerW / loadedV;
  return {
    ocvV,
    loadedV,
    busCurrentA,
    voltageDropV: ocvV - loadedV,
    collapsed: false,
  };
}

export interface CruiseOperatingPoint {
  status: "solved" | "unsupported";
  reason?: string;
  propName: string;
  motorCount: number;
  method: "versioned-propeller-table" | "bench-anchored-advance-ratio";
  tableVersion: string | null;
  hasMeasuredTable: boolean;
  source: string;
  airspeedMps: number;
  densityKgM3: number;
  targetThrustPerMotorN: number;
  rpm: number | null;
  advanceRatioJ: number | null;
  zeroThrustJ: number;
  solvedPropEfficiencyPct: number | null;
  assumedPropEfficiencyPct: number;
  efficiencyGapPct: number | null;
  shaftPowerPerMotorW: number | null;
  totalElectricalPowerW: number | null;
  nominalBusV: number;
  sagNominal: VoltageSagPoint | null;
  sagLandingReserve: VoltageSagPoint | null;
  perEscCurrentA: number | null;
  maxAvailableRpmAtLandingV: number | null;
  withinMotorRpmLimit: boolean | null;
}

export interface VerticalOperatingPoint {
  label: string;
  thrustRatio: number;
  thrustPerMotorG: number;
  totalElectricalPowerW: number;
  sagTakeoff: VoltageSagPoint;
  sagLandingReserve: VoltageSagPoint;
  withinContinuousPackA: boolean;
  withinPulsePackA: boolean | null;
  withinEscA: boolean;
}

export interface VerticalPropulsionAnalysis {
  arrangement: "tail-sitter" | "separate" | "tilt";
  rotorCount: number;
  propDiameterMm: number;
  benchThrustToWeight: number;
  fullThrottleBenchPowerW: number;
  packContinuousW: number;
  packPulseW: number | null;
  packContinuousA: number;
  packPulseA: number | null;
  packResistanceOhm: number;
  hoverPoint: VerticalOperatingPoint;
  takeoffMarginPoint: VerticalOperatingPoint;
  fullThrottleExceedsPackContinuous: boolean;
  fullThrottleExceedsPackPulse: boolean;
  source: string;
}

export interface PropulsionOperatingAnalysis {
  status: "ok" | "unavailable";
  reason?: string;
  cruise: CruiseOperatingPoint | null;
  vertical: VerticalPropulsionAnalysis | null;
}

/**
 * Solve cruise propeller RPM, advance ratio J, efficiency, shaft/electrical
 * power, and voltage sag, plus VTOL hover and takeoff-margin operating points.
 */
export function analyzePropulsionOperatingPoints(
  draft: Draft,
  ev: Evaluation
): PropulsionOperatingAnalysis {
  if (isPetrol(draft)) {
    return {
      status: "unavailable",
      reason: "Electric propeller operating-point model applies to battery drives.",
      cruise: null,
      vertical: null,
    };
  }

  const installed = installedPower(draft);
  const kit = installed?.kit ?? selectedHardware(draft);
  const pack = installedPack(draft);
  const lift = selectedLift(draft);
  const isVtol = readChoice(draft, LAUNCH) === "vtol";
  const liftMode = readChoice(draft, LIFT);

  if (!kit && !lift) {
    return {
      status: "unavailable",
      reason: "Choose a power system or lift rotor set on Equipment to solve propeller operating points.",
      cruise: null,
      vertical: null,
    };
  }

  const motorEff = numberOrUsual(draft, MOTOR_EFFICIENCY) / 100;
  const escEff = numberOrUsual(draft, CONTROLLER_EFFICIENCY) / 100;
  const assumedPropEffPct = numberOrUsual(draft, PROPELLER_EFFICIENCY);
  const auxW = readNumber(draft, AUXILIARY_POWER);
  const auxiliaryW = auxW.status === "ok" ? auxW.value : 0;

  let cruise: CruiseOperatingPoint | null = null;
  if (kit) {
    const count = motorCount(draft);
    const speedKmh = readNumber(draft, CRUISE_SPEED);
    const airspeedMps =
      speedKmh.status === "ok" ? (speedKmh.value * 1000) / SECONDS_PER_HOUR : 0;
    const { elevationM, phases } = altitudeProfile(draft);
    const cruiseAltM =
      (elevationM ?? 0) + Math.max(0, ...phases.map((p) => p.heightM ?? 0));
    const rho = densityKgM3(cruiseAltM);
    const dM = kit.propDiameterMm / 1000;

    // Derive cruise thrust per motor from the governing level-flight phase drag.
    const allPhases = ev.energy.packs.flatMap((p) => p.phases);
    const cruisePhase =
      allPhases.find((p) => p.id === "station") ?? allPhases[0];
    const totalDragN =
      cruisePhase && cruisePhase.liftToDrag > 0
        ? (cruisePhase.massKg * GRAVITY_MPS2) / cruisePhase.liftToDrag
        : 0;
    const targetThrustPerMotorN = count > 0 ? totalDragN / count : 0;

    const table = findPropellerTable(
      kit.prop.name,
      kit.propDiameterMm,
      kit.propPitchMm
    );
    const anchored = benchAnchoredPolar(kit);
    const zeroThrustJ = table
      ? Math.max(
          ...table.rows.flatMap((r) =>
            r.points.filter((pt) => pt.ct > 0).map((pt) => pt.j)
          )
        )
      : anchored.jZeroThrust;

    const evalCoeff = (rpm: number, j: number) =>
      table
        ? interpolatePropellerTable(table, rpm, j)
        : anchored.evalAt(j);

    const cells = packCells(kit.battery.volts);
    const rPack = estimatePackResistanceOhm(
      kit.battery.volts,
      kit.battery.wh,
      kit.battery.modules
    );
    const nominalOcv = cells * OCV_NOMINAL_V_PER_CELL;
    const landingOcv = cells * OCV_LANDING_RESERVE_V_PER_CELL;

    // Bracket RPM above zero-thrust speed V / (J_max * D).
    const minN = airspeedMps > 0 && dM > 0 ? airspeedMps / (zeroThrustJ * dM) : 1;
    const maxRpm = Math.max(kit.motor.kv * kit.battery.volts * 1.15, anchored.benchRpm * 1.5);
    const maxN = maxRpm / 60;

    const thrustAtN = (n: number) => {
      const j = airspeedMps / (n * dM);
      const coeffs = evalCoeff(n * 60, j);
      if (!coeffs) return null;
      return {
        j,
        ct: coeffs.ct,
        cp: coeffs.cp,
        thrustN: coeffs.ct * rho * n * n * dM ** 4,
        shaftW: coeffs.cp * rho * n ** 3 * dM ** 5,
      };
    };

    let solvedPoint: ReturnType<typeof thrustAtN> = null;
    let solvedN: number | null = null;
    if (airspeedMps > 0 && targetThrustPerMotorN > 0 && maxN > minN) {
      let lo = minN * 1.002;
      let hi = maxN;
      const atHi = thrustAtN(hi);
      if (atHi && atHi.thrustN >= targetThrustPerMotorN) {
        // Ensure lo evaluates inside valid table/model domain.
        for (let step = 0; step < 30 && !thrustAtN(lo); step++) {
          lo = lo + (hi - lo) * 0.05;
        }
        for (let iter = 0; iter < 60; iter++) {
          const mid = 0.5 * (lo + hi);
          const sample = thrustAtN(mid);
          if (!sample || sample.thrustN < targetThrustPerMotorN) lo = mid;
          else hi = mid;
        }
        solvedN = 0.5 * (lo + hi);
        solvedPoint = thrustAtN(solvedN);
      }
    }

    if (solvedN !== null && solvedPoint) {
      const rpm = solvedN * 60;
      const etaP =
        solvedPoint.shaftW > 0
          ? (targetThrustPerMotorN * airspeedMps) / solvedPoint.shaftW
          : 0;
      const solvedPropEfficiencyPct = etaP * 100;
      const totalPropElecW =
        (count * solvedPoint.shaftW) / (motorEff * escEff);
      const totalElectricalPowerW = totalPropElecW + auxiliaryW;
      const sagNominal = solveVoltageSag(nominalOcv, rPack, totalElectricalPowerW);
      const sagLandingReserve = solveVoltageSag(
        landingOcv,
        rPack,
        totalElectricalPowerW
      );
      const perEscCurrentA =
        sagLandingReserve.loadedV && sagLandingReserve.loadedV > 0
          ? totalPropElecW / count / sagLandingReserve.loadedV
          : null;
      const maxAvailableRpmAtLandingV = sagLandingReserve.loadedV
        ? 0.9 * kit.motor.kv * sagLandingReserve.loadedV
        : null;
      cruise = {
        status: "solved",
        propName: kit.prop.name,
        motorCount: count,
        method: table
          ? "versioned-propeller-table"
          : "bench-anchored-advance-ratio",
        tableVersion: table ? `${table.version} (${table.datasetDate})` : null,
        hasMeasuredTable: Boolean(table),
        source: table
          ? `${table.source} (${table.datasetDate})`
          : `Static bench anchor (${kit.motor.name}, ${kit.prop.name}) with fixed-pitch advance-ratio polar (J0 = ${zeroThrustJ.toFixed(2)})`,
        airspeedMps,
        densityKgM3: rho,
        targetThrustPerMotorN,
        rpm,
        advanceRatioJ: solvedPoint.j,
        zeroThrustJ,
        solvedPropEfficiencyPct,
        assumedPropEfficiencyPct: assumedPropEffPct,
        efficiencyGapPct: assumedPropEffPct - solvedPropEfficiencyPct,
        shaftPowerPerMotorW: solvedPoint.shaftW,
        totalElectricalPowerW,
        nominalBusV: kit.battery.volts,
        sagNominal,
        sagLandingReserve,
        perEscCurrentA,
        maxAvailableRpmAtLandingV,
        withinMotorRpmLimit:
          maxAvailableRpmAtLandingV !== null
            ? rpm <= maxAvailableRpmAtLandingV
            : false,
      };
    } else {
      cruise = {
        status: "unsupported",
        reason: `Target thrust ${targetThrustPerMotorN.toFixed(2)} N at ${airspeedMps.toFixed(1)} m/s cannot be solved inside the propeller's positive-thrust advance-ratio domain (J0 = ${zeroThrustJ.toFixed(2)}).`,
        propName: kit.prop.name,
        motorCount: count,
        method: table
          ? "versioned-propeller-table"
          : "bench-anchored-advance-ratio",
        tableVersion: table ? `${table.version} (${table.datasetDate})` : null,
        hasMeasuredTable: Boolean(table),
        source: table ? table.source : kit.motor.source,
        airspeedMps,
        densityKgM3: rho,
        targetThrustPerMotorN,
        rpm: null,
        advanceRatioJ: null,
        zeroThrustJ,
        solvedPropEfficiencyPct: null,
        assumedPropEfficiencyPct: assumedPropEffPct,
        efficiencyGapPct: null,
        shaftPowerPerMotorW: null,
        totalElectricalPowerW: null,
        nominalBusV: kit.battery.volts,
        sagNominal: null,
        sagLandingReserve: null,
        perEscCurrentA: null,
        maxAvailableRpmAtLandingV: null,
        withinMotorRpmLimit: false,
      };
    }
  }

  // VTOL hover (1.0x W) and takeoff margin operating points with voltage sag.
  let vertical: VerticalPropulsionAnalysis | null = null;
  if (isVtol && pack) {
    const { elevationM } = altitudeProfile(draft);
    const launchRho = densityKgM3(elevationM ?? 0);
    const densityScale = Math.sqrt(SEA_LEVEL_DENSITY_KG_M3 / launchRho);
    const battery = pack.battery;
    const cells = packCells(battery.volts);
    const rPack = estimatePackResistanceOhm(
      battery.volts,
      battery.wh,
      battery.modules
    );
    const takeoffOcv = cells * OCV_TAKEOFF_V_PER_CELL;
    const landingOcv = cells * OCV_LANDING_RESERVE_V_PER_CELL;
    const packContinuousW = battery.volts * battery.maxA;
    const packPulseW = battery.pulseA ? battery.volts * battery.pulseA : null;

    if (liftMode === "tail-sitter" && kit) {
      const count = motorCount(draft);
      const benchThrustPerMotorKg = kit.motor.testThrustG / 1000;
      const benchPowerPerMotorW = kit.motor.testW;
      const benchThrustToWeight = (count * benchThrustPerMotorKg) / ev.takeoffKg;
      const fullThrottleBenchPowerW = count * benchPowerPerMotorW;

      // Static momentum scaling from bench test point: P_elec = P_bench * (T / T_bench)^1.5 * sqrt(rho0 / rho)
      const evalVerticalPoint = (
        label: string,
        thrustRatio: number
      ): VerticalOperatingPoint => {
        const thrustPerMotorKg = (ev.takeoffKg * thrustRatio) / count;
        const propElecPerMotorW =
          benchPowerPerMotorW *
          (thrustPerMotorKg / benchThrustPerMotorKg) ** 1.5 *
          densityScale;
        const totalElectricalPowerW = count * propElecPerMotorW + auxiliaryW;
        const sagTakeoff = solveVoltageSag(
          takeoffOcv,
          rPack,
          totalElectricalPowerW
        );
        const sagLandingReserve = solveVoltageSag(
          landingOcv,
          rPack,
          totalElectricalPowerW
        );
        const worstA =
          sagLandingReserve.busCurrentA ??
          sagTakeoff.busCurrentA ??
          Infinity;
        const perEscA = worstA / count;
        return {
          label,
          thrustRatio,
          thrustPerMotorG: thrustPerMotorKg * 1000,
          totalElectricalPowerW,
          sagTakeoff,
          sagLandingReserve,
          withinContinuousPackA:
            !sagTakeoff.collapsed &&
            (sagTakeoff.busCurrentA ?? Infinity) <= battery.maxA,
          withinPulsePackA: battery.pulseA
            ? !sagTakeoff.collapsed &&
              (sagTakeoff.busCurrentA ?? Infinity) <= battery.pulseA
            : null,
          withinEscA: perEscA <= kit.esc.maxA,
        };
      };

      const hoverPoint = evalVerticalPoint("Hover (1.0× weight)", 1.0);
      const takeoffMarginPoint = evalVerticalPoint(
        `Takeoff margin (${TAILSITTER_TAKEOFF_THRUST_RATIO}× weight)`,
        TAILSITTER_TAKEOFF_THRUST_RATIO
      );

      vertical = {
        arrangement: "tail-sitter",
        rotorCount: count,
        propDiameterMm: kit.propDiameterMm,
        benchThrustToWeight,
        fullThrottleBenchPowerW,
        packContinuousW,
        packPulseW,
        packContinuousA: battery.maxA,
        packPulseA: battery.pulseA ?? null,
        packResistanceOhm: rPack,
        hoverPoint,
        takeoffMarginPoint,
        fullThrottleExceedsPackContinuous:
          fullThrottleBenchPowerW > packContinuousW,
        fullThrottleExceedsPackPulse:
          packPulseW !== null && fullThrottleBenchPowerW > packPulseW,
        source: `${kit.motor.name} bench static row (${kit.motor.testThrustG} g at ${kit.motor.testV} V, ${kit.motor.testA} A) scaled by P ∝ T^(3/2) / √σ with estimated pack resistance ${rPack.toFixed(3)} Ω`,
      };
    } else if (lift) {
      const tilts = tiltsFront(draft);
      const rotors = rotorCount(draft);
      const liftCount = liftMotors(draft);
      const frontCount = tilts && kit ? motorCount(draft) : 0;
      const totalBenchKg =
        liftCount * lift.test.thrustKg +
        (tilts && kit ? frontCount * (kit.motor.testThrustG / 1000) : 0);
      const fullThrottleBenchPowerW =
        liftCount * lift.test.volts * lift.test.amps +
        (tilts && kit ? frontCount * kit.motor.testW : 0);
      const benchThrustToWeight = totalBenchKg / ev.takeoffKg;

      const evalVerticalPoint = (
        label: string,
        thrustRatio: number
      ): VerticalOperatingPoint => {
        const totalTargetKg = ev.takeoffKg * thrustRatio;
        const share = totalBenchKg > 0 ? totalTargetKg / totalBenchKg : Infinity;
        const totalPropElecW =
          fullThrottleBenchPowerW * share ** 1.5 * densityScale;
        const totalElectricalPowerW = totalPropElecW + auxiliaryW;
        const sagTakeoff = solveVoltageSag(
          takeoffOcv,
          rPack,
          totalElectricalPowerW
        );
        const sagLandingReserve = solveVoltageSag(
          landingOcv,
          rPack,
          totalElectricalPowerW
        );
        const escLimitA = Math.max(lift.test.amps, kit?.esc.maxA ?? 0);
        const perEscA = (sagTakeoff.busCurrentA ?? Infinity) / rotors;
        return {
          label,
          thrustRatio,
          thrustPerMotorG: (totalTargetKg / rotors) * 1000,
          totalElectricalPowerW,
          sagTakeoff,
          sagLandingReserve,
          withinContinuousPackA:
            !sagTakeoff.collapsed &&
            (sagTakeoff.busCurrentA ?? Infinity) <= battery.maxA,
          withinPulsePackA: battery.pulseA
            ? !sagTakeoff.collapsed &&
              (sagTakeoff.busCurrentA ?? Infinity) <= battery.pulseA
            : null,
          withinEscA: perEscA <= escLimitA,
        };
      };

      vertical = {
        arrangement: tilts ? "tilt" : "separate",
        rotorCount: rotors,
        propDiameterMm: lift.propDiameterMm,
        benchThrustToWeight,
        fullThrottleBenchPowerW,
        packContinuousW,
        packPulseW,
        packContinuousA: battery.maxA,
        packPulseA: battery.pulseA ?? null,
        packResistanceOhm: rPack,
        hoverPoint: evalVerticalPoint("Hover (1.0× weight)", 1.0),
        takeoffMarginPoint: evalVerticalPoint(
          `Recommended margin (${RECOMMENDED_HOVER_THRUST_RATIO}× weight)`,
          RECOMMENDED_HOVER_THRUST_RATIO
        ),
        fullThrottleExceedsPackContinuous:
          fullThrottleBenchPowerW > packContinuousW,
        fullThrottleExceedsPackPulse:
          packPulseW !== null && fullThrottleBenchPowerW > packPulseW,
        source: `${lift.name} bench static row (${lift.test.thrustKg} kg at ${lift.test.volts} V, ${lift.test.amps} A) scaled by P ∝ T^(3/2) / √σ with estimated pack resistance ${rPack.toFixed(3)} Ω`,
      };
    }
  }

  return { status: "ok", cruise, vertical };
}
