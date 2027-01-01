import { boomPairs, readBoom } from "./boom";
import { cgRange, cgReading } from "./balanceLimits";
import {
  constraintAnalysis,
  VTOL_BANKED_STALL_MARGIN,
  type BankedStallDiagnostic,
} from "./constraints";
import { controlAnalysis } from "./controls";
import { geometryOf, SPAN } from "./designFields";
import { dragBuildup, type ExposedEquipmentItem } from "./dragBuildup";
import { type EnergyAccounting, type TurnEnergySummary } from "./energy";
import {
  balance,
  BLADE_GAP_M,
  equipment,
  ROTOR_GAP,
  setupId,
} from "./equipment";
import { evaluate, LAUNCH_MARGIN, type Evaluation } from "./evaluate";
import { LAUNCH_SPEED, MAX_LIFT } from "./evidenceFields";
import { readChoice, readNumber } from "./fields";
import { landingOf, LAUNCH } from "./launchFields";
import { hasBooms, hasLiftRotors, selectedLift } from "./liftSystem";
import { MASS_LIMIT, SPAN_LIMIT } from "./limitFields";
import { ROLE } from "./missionFields";
import { clashes, insideWing } from "./packaging";
import { MOUNT, payloadPlan } from "./payloadFields";
import { airframeHits } from "./propellerClearance";
import {
  analyzePropulsionOperatingPoints,
  PROPULSION_MODEL_VERSION,
  type CruiseOperatingPoint,
  type VerticalPropulsionAnalysis,
} from "./propulsionModel";
import { COMPASS_GAP_M, nearestTo } from "./resting";
import { readRibs, ribSets } from "./ribs";
import { clearancesExport } from "./rotorClearance";
import { controlSurfaces } from "./controlSurfaces";
import { readSpar } from "./spar";
import { boomsExport, conflictsExport, ribsExport, sparExport } from "./studyExport";
import type { Draft } from "./study";
import { MM_PER_M } from "./tube";
import { wingClashes } from "./wingClashes";

export const RULES_SCHEMA_VERSION = 1;

export type RuleCategory =
  | "mission"
  | "performance"
  | "energy"
  | "propulsion"
  | "aerodynamics"
  | "controls"
  | "balance"
  | "packaging"
  | "structure"
  | "payload";

export type RuleSeverity = "error" | "warning" | "info";

export type RuleStatus =
  | "pass"
  | "warn"
  | "fail"
  | "unknown"
  | "not-applicable";

export interface RuleProvenance {
  source: string;
  reference?: string;
  method?: string;
  datasetVersion?: string;
}

export interface RuleMeasurement {
  quantity: string;
  actual: number | null;
  required: number | null;
  requiredMax?: number | null;
  /** Positive means within limit (margin), negative means violation. */
  margin: number | null;
  unit: string;
  comparison: ">=" | "<=" | "range" | "==" | "info";
}

export interface RuleDefinition {
  id: string;
  title: string;
  category: RuleCategory;
  description: string;
  defaultSeverity: RuleSeverity;
  blocksMissionPass: boolean;
  step: string;
  provenance: RuleProvenance;
}

export interface RuleResult {
  ruleId: string;
  title: string;
  category: RuleCategory;
  status: RuleStatus;
  severity: RuleSeverity;
  blocksMissionPass: boolean;
  parts: string[];
  measurement: RuleMeasurement | null;
  measurements?: RuleMeasurement[];
  summary: string;
  step: string;
  provenance: RuleProvenance;
}

export interface DiagnosticsSummaries {
  bankedStall: BankedStallDiagnostic | null;
  energy: {
    accounting: EnergyAccounting;
    hoverWh: number;
    hoverW: number | null;
    transitionWh: number;
    transitionW: number | null;
    unbudgetedTransitionEstimateWh: number | null;
    turns: TurnEnergySummary | null;
    gaps: string[];
  } | null;
  exposedDrag: {
    totalCd0: number;
    exposedEquipmentCd0: number;
    equivalentCfe: number;
    enteredCfe: number | null;
    exposedParts: ExposedEquipmentItem[];
  } | null;
  propulsion: {
    cruise: CruiseOperatingPoint | null;
    vertical: VerticalPropulsionAnalysis | null;
  } | null;
  trimAndBalance: {
    trimSurface: string | null;
    cruiseTrimDeflectionDeg: number | null;
    trimAlphaDeg: number | null;
    trimWithinLimits: boolean | null;
    elevonRollAuthorityRemainingDeg: number | null;
    transitionTrimStatus: "not-applicable" | "not-modelled";
    staticMarginLaunchPct: number | null;
    cgLaunchMm: number | null;
    cgLateralLaunchMm: number | null;
    cgLateralHalfSpanPct: number | null;
  } | null;
}

export interface DiagnosticsReport {
  schemaVersion: number;
  generatedBy: "ostrich-engineering-rules";
  missionVerdict: "pass" | "fail" | "incomplete";
  canClaimMissionPass: boolean;
  verdictSummary: string;
  counts: {
    pass: number;
    warn: number;
    fail: number;
    unknown: number;
    notApplicable: number;
  };
  blockingRuleIds: string[];
  failedRuleIds: string[];
  unknownBlockingRuleIds: string[];
  rules: RuleResult[];
  summaries: DiagnosticsSummaries;
}

/**
 * Canonical machine-readable rules registry used by both the app UI and
 * structured JSON exports / external agent packages.
 */
export const RULE_DEFINITIONS: readonly RuleDefinition[] = [
  {
    id: "performance.vtol-banked-stall",
    title: "VTOL banked-turn stall margin",
    category: "performance",
    description:
      "Cruise speed must stay at least 1.30× above banked stall speed at cruise altitude for the active bank load factor.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "constraints",
    provenance: {
      source: "Gudmundsson, General Aviation Aircraft Design, Ch. 3",
      reference: "V_s,bank = sqrt(2*m*g*n / (rho*S*CLmax)), V_cruise / V_s,bank >= 1.30",
    },
  },
  {
    id: "performance.hot-high-banked-stall",
    title: "Hot-and-high banked stall diagnostic (5,500 ft, 30 °C)",
    category: "performance",
    description:
      "Diagnostic check of banked stall speed ratio at 5,500 ft (1,676 m) and 30 °C air density (~0.95 kg/m³).",
    defaultSeverity: "warning",
    blocksMissionPass: false,
    step: "constraints",
    provenance: {
      source: "Ostrich VTOL survey diagnostic benchmark",
      reference: "5,500 ft ISA pressure at 30 °C, minimum speed ratio 1.30",
    },
  },
  {
    id: "performance.launch-stall-margin",
    title: "Launch airspeed above stall",
    category: "performance",
    description:
      "Non-VTOL launch airspeed must be at least 1.10× the 1 g stall speed at launch elevation.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "evidence",
    provenance: {
      source: "Keane et al., Small Unmanned Fixed-wing Aircraft Design, Ch. 11",
      reference: "V_launch >= 1.10 * V_s",
    },
  },
  {
    id: "performance.cruise-lift-limit",
    title: "Cruise lift coefficient below CLmax",
    category: "performance",
    description:
      "Maximum lift coefficient required across mission phases must not exceed the confirmed wing CLmax.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "evidence",
    provenance: {
      source: "Gundlach, Designing Unmanned Aircraft Systems, Ch. 4",
      reference: "CL_phase <= CL_max",
    },
  },
  {
    id: "energy.hover-budget",
    title: "VTOL hover energy budget",
    category: "energy",
    description:
      "Vertical takeoff and landing hover power and energy must be budgeted using the active hovering rotors (lift rotors or tail-sitter propellers).",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "energy",
    provenance: {
      source: "Gundlach, Designing Unmanned Aircraft Systems, Eq. 8.10",
      reference: "Actuator-disc momentum theory with hover figure of merit",
    },
  },
  {
    id: "energy.transition-budget",
    title: "VTOL transition energy budget",
    category: "energy",
    description:
      "Forward and reverse transition energy between hover and wing-borne flight must be explicitly budgeted before claiming a VTOL mission pass.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "energy",
    provenance: {
      source: "Ostrich VTOL mission energy budget",
      reference: "Combined forward + reverse transition duration (transitionTimeS)",
    },
  },
  {
    id: "energy.survey-turns",
    title: "Survey banked turns budgeted",
    category: "energy",
    description:
      "Survey missions should include 180° banked turn duration and induced-drag energy.",
    defaultSeverity: "warning",
    blocksMissionPass: false,
    step: "energy",
    provenance: {
      source: "Steady level turn kinematics",
      reference: "t_turn = N * pi * V / (g * tan(phi)), CD_turn = CD0 + K * (n * CL)^2",
    },
  },
  {
    id: "energy.reserve-accounting",
    title: "Landing energy reserve and cutoff clarity",
    category: "energy",
    description:
      "Remaining deliverable battery energy at landing must meet the required policy reserve across all mission phases without double-counting cutoff and reserve.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "energy",
    provenance: {
      source: "Gundlach, Designing Unmanned Aircraft Systems, Ch. 3",
      reference: "Deliverable Wh = Nominal Wh * usableShare; Reserve = Deliverable Wh * reserveShare",
    },
  },
  {
    id: "energy.pack-power-limit",
    title: "Peak electrical power within battery limit",
    category: "energy",
    description:
      "Maximum mission bus power (climb, cruise, hover, and transition) must stay within the battery's continuous power allowance.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "energy",
    provenance: {
      source: "Battery continuous current specification",
      reference: "P_peak <= V_nom * I_continuous",
    },
  },
  {
    id: "propulsion.cruise-operating-point",
    title: "Cruise propeller operating point and efficiency",
    category: "propulsion",
    description:
      "Cruise thrust per motor must be achievable inside the propeller's positive-thrust advance-ratio domain, with realistic efficiency and verified propeller data.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "equipment",
    provenance: {
      source: "Propeller advance-ratio operating-point solver",
      reference: "T = Ct(J, rpm)*rho*n^2*D^4, P = Cp(J, rpm)*rho*n^3*D^5",
      datasetVersion: PROPULSION_MODEL_VERSION,
    },
  },
  {
    id: "propulsion.hover-takeoff-operating-point",
    title: "VTOL hover and takeoff thrust under voltage sag",
    category: "propulsion",
    description:
      "VTOL hover (1.0× weight) and vertical takeoff margin (1.5× tail-sitter / 2.0× separate lift) must remain within battery current limits under loaded voltage sag.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "equipment",
    provenance: {
      source: "Motor static bench test and battery voltage-sag model",
      reference: "V_bus = 0.5*(V_ocv + sqrt(V_ocv^2 - 4*R_pack*P_bus))",
      datasetVersion: PROPULSION_MODEL_VERSION,
    },
  },
  {
    id: "propulsion.esc-current",
    title: "Controller current rating under sagged voltage",
    category: "propulsion",
    description:
      "Per-motor ESC current at sagged battery voltage must stay below the controller's continuous current rating.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "equipment",
    provenance: {
      source: "ESC continuous current specification",
      reference: "I_esc <= I_esc,max",
    },
  },
  {
    id: "aerodynamics.exposed-equipment-drag",
    title: "Exposed equipment drag reflected in sizing",
    category: "aerodynamics",
    description:
      "Confirmed equipment protruding outside the wing or body skin adds bluff-body parasite drag that must be reflected in the Sizing equivalent friction Cfe.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "drag",
    provenance: {
      source: "Raymer, Aircraft Design, 6th ed., Table 12.6; Hoerner, Fluid-Dynamic Drag",
      reference: "Delta CD0 = sum(Q * CD_pi * A_exposed / S_ref)",
    },
  },
  {
    id: "aerodynamics.cfe-drag-consistency",
    title: "Sizing Cfe consistency with component drag build-up",
    category: "aerodynamics",
    description:
      "Equivalent skin-friction coefficient entered in Sizing should stay within 10% of the component drag build-up.",
    defaultSeverity: "warning",
    blocksMissionPass: false,
    step: "drag",
    provenance: {
      source: "Raymer, Aircraft Design, 6th ed., §12.5",
      reference: "Cfe_entered >= 0.90 * Cfe_buildup",
    },
  },
  {
    id: "controls.pitch-trim",
    title: "Cruise longitudinal pitch trim",
    category: "controls",
    description:
      "Elevator, foreplane, or flying-wing elevon deflection required to trim at cruise must stay within deflection limits while preserving maneuvering authority.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "controls",
    provenance: {
      source: "Sadraey §12.4 (tailed); VLM + Raymer Fig. 16.9 (tailless elevons)",
      reference: "|delta_trim| <= limit (15° elevator, <=10° elevon with >=10° roll travel left)",
    },
  },
  {
    id: "controls.transition-authority",
    title: "VTOL transition control authority",
    category: "controls",
    description:
      "Pitch, roll, and yaw control authority through forward and reverse VTOL transitions requires dedicated dynamic simulation beyond cruise trim.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "controls",
    provenance: {
      source: "Ostrich VTOL flight control verification boundary",
      reference: "Static margin and cruise trim do not verify hover-to-cruise transition",
    },
  },
  {
    id: "controls.roll-authority",
    title: "Roll authority (time to 45° bank)",
    category: "controls",
    description:
      "Ailerons or elevons should bank the aircraft through 45° in at most 1.5 s at approach speed.",
    defaultSeverity: "warning",
    blocksMissionPass: false,
    step: "controls",
    provenance: {
      source: "Sadraey, Aircraft Design, §12.3",
      reference: "t_45 <= 1.5 s",
    },
  },
  {
    id: "balance.cg-longitudinal",
    title: "Longitudinal centre of gravity within limits",
    category: "balance",
    description:
      "Launch and landing longitudinal CG must lie between the forward trim limit and aft static-margin limit.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "equipment",
    provenance: {
      source: "Keane et al. Table 11.2; Gundlach Ch. 4; Sadraey Eq. 12.90",
      reference: "x_fwd <= x_cg <= x_aft",
    },
  },
  {
    id: "balance.cg-lateral",
    title: "Lateral centre of gravity symmetry",
    category: "balance",
    description:
      "Lateral CG offset must stay within 1% of half-span (warning) and 2% of half-span (error) across launch and landing loads.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "equipment",
    provenance: {
      source: "Lateral trim and roll-balance criterion",
      reference: "|y_cg| / (b / 2) <= 2% (warn > 1%)",
    },
  },
  {
    id: "packaging.gps-compass-separation",
    title: "GPS and compass separation from power electronics",
    category: "packaging",
    description:
      "GPS/compass module must keep at least 100 mm clear of batteries, ESCs, and power distribution boards.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "equipment",
    provenance: {
      source: "ArduPilot compass installation guidance",
      reference: "https://ardupilot.org/copter/docs/common-installing-3dr-ublox-gps-compass-module.html (gap >= 100 mm)",
    },
  },
  {
    id: "packaging.equipment-containment",
    title: "Internal equipment fits inside airframe envelope",
    category: "packaging",
    description:
      "Confirmed internal payload, battery, avionics, and wing-mounted servos must lie inside the outer body or wing airfoil envelope.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "equipment",
    provenance: {
      source: "Ostrich spatial envelope check (packaging.ts)",
      reference: "Axis-aligned box containment inside outer body/wing loft",
    },
  },
  {
    id: "packaging.part-overlap",
    title: "No equipment, spar, or rack collisions",
    category: "packaging",
    description:
      "Confirmed equipment boxes, structural spars, and printed racks must not intersect each other.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "equipment",
    provenance: {
      source: "Ostrich spatial clash check (packaging.ts)",
      reference: "3D bounding-box and tube clearance >= 0 mm",
    },
  },
  {
    id: "packaging.propeller-clearance",
    title: "Propeller clearance to airframe and adjacent discs",
    category: "packaging",
    description:
      "Swept propeller discs must clear the airframe by at least 12.7 mm (0.5 in), clear other discs, and lift rotors must clear the wing by 10% of rotor radius.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "equipment",
    provenance: {
      source: "14 CFR 23.925(d) blade clearance; Ostrich rotor clearance check",
      reference: "Cruise blade gap >= 12.7 mm; lift rotor gap >= 10% radius",
    },
  },
  {
    id: "structure.boom-support-ribs",
    title: "Paired support ribs flanking motor and tail booms",
    category: "structure",
    description:
      "Each wing-mounted lift or tail boom arm must be flanked by paired wing support ribs on both sides of the boom.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "equipment",
    provenance: {
      source: "Ostrich rib layout and boom load-transfer rule (ribs.ts / studyExport.ts)",
      reference: "2 support ribs per boom station (y ± (boom_od/2 + rib_t/2))",
    },
  },
  {
    id: "structure.skin-and-spar-joints",
    title: "Boom-to-spar and wing skin joint clearances",
    category: "structure",
    description:
      "Booms must not intersect the wing spar or cut through wing skins improperly; joint pieces must have spanwise room.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "equipment",
    provenance: {
      source: "Ostrich wing clash and joint geometry checks (wingClashes.ts)",
      reference: "Tube-to-tube separation >= (r_spar + r_boom); skin thickness remains unmodelled",
    },
  },
  {
    id: "packaging.service-access-path",
    title: "Battery and payload service extraction path",
    category: "packaging",
    description:
      "Battery and payload removal paths through hatches or bays must be checked separately from static containment.",
    defaultSeverity: "warning",
    blocksMissionPass: false,
    step: "equipment",
    provenance: {
      source: "Ostrich physical fit and maintainability rule",
      reference: "Requires modelled hatches, trays, and swept removal volume (currently unmodelled)",
    },
  },
  {
    id: "payload.camera-visibility",
    title: "Camera sensor field-of-view clearance",
    category: "payload",
    description:
      "Survey or inspection camera lenses must have an unobstructed field of view (reference 70° × 50° cone) clear of structure, gear, and propellers.",
    defaultSeverity: "warning",
    blocksMissionPass: false,
    step: "payload",
    provenance: {
      source: "Ostrich optical visibility rule",
      reference: "Reference 70° × 50° optical cone ray-trace (currently unmodelled)",
    },
  },
  {
    id: "mission.limits",
    title: "Wingspan and takeoff mass limits",
    category: "mission",
    description:
      "Aircraft wingspan and takeoff mass must not exceed the user-specified mission limits.",
    defaultSeverity: "error",
    blocksMissionPass: true,
    step: "objectives",
    provenance: {
      source: "Study mission requirements (limitFields.ts)",
      reference: "span <= spanLimit; takeoffKg <= massLimit",
    },
  },
] as const;

const RULE_MAP = new Map<string, RuleDefinition>(
  RULE_DEFINITIONS.map((def) => [def.id, def])
);

function defOf(id: string): RuleDefinition {
  const found = RULE_MAP.get(id);
  if (!found) throw new Error(`Unknown rule ID: ${id}`);
  return found;
}

/** Machine-readable manifest of all rule definitions (for `rules.json` exports). */
export function rulesManifest() {
  return {
    schemaVersion: RULES_SCHEMA_VERSION,
    generatedBy: "ostrich-engineering-rules" as const,
    count: RULE_DEFINITIONS.length,
    rules: RULE_DEFINITIONS,
  };
}

function makeResult(
  id: string,
  status: RuleStatus,
  summary: string,
  options: {
    severity?: RuleSeverity;
    blocksMissionPass?: boolean;
    parts?: string[];
    measurement?: RuleMeasurement | null;
    measurements?: RuleMeasurement[];
    provenanceOverride?: Partial<RuleProvenance>;
  } = {}
): RuleResult {
  const def = defOf(id);
  return {
    ruleId: def.id,
    title: def.title,
    category: def.category,
    status,
    severity: options.severity ?? def.defaultSeverity,
    blocksMissionPass: options.blocksMissionPass ?? def.blocksMissionPass,
    parts: options.parts ?? [],
    measurement: options.measurement ?? null,
    ...(options.measurements ? { measurements: options.measurements } : {}),
    summary,
    step: def.step,
    provenance: { ...def.provenance, ...options.provenanceOverride },
  };
}

const fmt = (n: number, digits = 1) => Number(n.toFixed(digits));

/**
 * Evaluate every rule in the machine-readable registry against actual
 * engineering calculations and existing spatial checks (zero 3D changes).
 */
export function evaluateRules(
  draft: Draft,
  providedEvaluation?: Evaluation | null
): DiagnosticsReport {
  const evResult =
    providedEvaluation !== undefined ? providedEvaluation : evaluate(draft);
  const ev =
    evResult && "status" in evResult && evResult.status === "ok"
      ? evResult
      : null;

  const geometry = geometryOf(draft);
  const parts = geometry.wing ? equipment(draft, geometry, ev, false) : [];
  const landingParts = geometry.wing ? equipment(draft, geometry, ev, true) : [];
  const isVtol =
    readChoice(draft, LAUNCH) === "vtol" || landingOf(draft) === "vertical";

  const constraints = constraintAnalysis(draft);
  const constraintsOk = constraints.status === "ok" ? constraints : null;
  const drag = dragBuildup(draft, ev);
  const dragOk = drag.status === "ok" ? drag : null;
  const controls = controlAnalysis(draft);
  const controlsOk = controls.status === "ok" ? controls : null;
  const propulsion = ev ? analyzePropulsionOperatingPoints(draft, ev) : null;

  const rules: RuleResult[] = [];

  // 1. performance.vtol-banked-stall
  if (!isVtol) {
    rules.push(
      makeResult(
        "performance.vtol-banked-stall",
        "not-applicable",
        "Applies to VTOL aircraft only.",
        { blocksMissionPass: false }
      )
    );
  } else if (constraints.status !== "ok") {
    rules.push(
      makeResult(
        "performance.vtol-banked-stall",
        "unknown",
        constraints.message
      )
    );
  } else {
    const bs = constraints.bankedStall;
    const status: RuleStatus = !bs.satisfied
      ? "fail"
      : bs.clMaxMarginPct < 5
        ? "warn"
        : "pass";
    rules.push(
      makeResult(
        "performance.vtol-banked-stall",
        status,
        `At ${bs.bankAngleDeg.toFixed(0)}° bank (${bs.loadFactorG.toFixed(2)} g) and ${Math.round(bs.cruiseAltitudeM)} m, banked stall is ${bs.bankedStallMps.toFixed(2)} m/s, giving V_cruise/V_s,bank = ${bs.speedRatio.toFixed(2)}× (minimum ${VTOL_BANKED_STALL_MARGIN.toFixed(2)}×). Wing loading ${constraints.currentWingLoadingKgM2.toFixed(2)} vs ${bs.wingLoadingLimitKgM2.toFixed(2)} kg/m² limit; required CLmax ${bs.requiredClMax.toFixed(3)} vs assumed ${bs.assumedClMax.toFixed(2)} (${bs.clMaxMarginPct.toFixed(1)}% headroom).`,
        {
          severity: status === "fail" ? "error" : status === "warn" ? "warning" : "info",
          parts: ["wing"],
          measurement: {
            quantity: "Cruise speed / banked stall speed",
            actual: fmt(bs.speedRatio, 3),
            required: VTOL_BANKED_STALL_MARGIN,
            margin: fmt(bs.speedRatio - VTOL_BANKED_STALL_MARGIN, 3),
            unit: "×",
            comparison: ">=",
          },
          measurements: [
            {
              quantity: "Wing loading",
              actual: fmt(constraints.currentWingLoadingKgM2, 2),
              required: fmt(bs.wingLoadingLimitKgM2, 2),
              margin: fmt(
                bs.wingLoadingLimitKgM2 - constraints.currentWingLoadingKgM2,
                2
              ),
              unit: "kg/m²",
              comparison: "<=",
            },
            {
              quantity: "Required CLmax for 1.30× banked margin",
              actual: fmt(bs.requiredClMax, 3),
              required: fmt(bs.assumedClMax, 3),
              margin: fmt(bs.assumedClMax - bs.requiredClMax, 3),
              unit: "",
              comparison: "<=",
            },
          ],
        }
      )
    );
  }

  // 2. performance.hot-high-banked-stall
  if (!constraintsOk) {
    rules.push(
      makeResult(
        "performance.hot-high-banked-stall",
        "unknown",
        "Requires completed sizing and wing geometry."
      )
    );
  } else {
    const hh = constraintsOk.bankedStall.hotHigh;
    const status: RuleStatus = hh.satisfied ? "pass" : "warn";
    rules.push(
      makeResult(
        "performance.hot-high-banked-stall",
        status,
        `At 5,500 ft and ${hh.temperatureC} °C (ρ = ${hh.densityKgM3.toFixed(3)} kg/m³), banked stall rises to ${hh.bankedStallMps.toFixed(2)} m/s, giving speed ratio ${hh.speedRatio.toFixed(2)}× against ${VTOL_BANKED_STALL_MARGIN.toFixed(2)}×.`,
        {
          severity: status === "warn" ? "warning" : "info",
          parts: ["wing"],
          measurement: {
            quantity: "Hot-and-high V_cruise / V_s,bank",
            actual: fmt(hh.speedRatio, 3),
            required: VTOL_BANKED_STALL_MARGIN,
            margin: fmt(hh.speedRatio - VTOL_BANKED_STALL_MARGIN, 3),
            unit: "×",
            comparison: ">=",
          },
        }
      )
    );
  }

  // 3. performance.launch-stall-margin
  if (isVtol) {
    rules.push(
      makeResult(
        "performance.launch-stall-margin",
        "not-applicable",
        "VTOL aircraft launch vertically rather than at a forward launch airspeed.",
        { blocksMissionPass: false }
      )
    );
  } else if (!ev) {
    rules.push(
      makeResult(
        "performance.launch-stall-margin",
        "unknown",
        "Flight sizing is not yet resolved."
      )
    );
  } else {
    const launchSpeed = readNumber(draft, LAUNCH_SPEED);
    if (launchSpeed.status !== "ok") {
      rules.push(
        makeResult(
          "performance.launch-stall-margin",
          "unknown",
          "Launch airspeed is not confirmed."
        )
      );
    } else {
      const required = LAUNCH_MARGIN * ev.stallKmh;
      const passed = launchSpeed.value >= required;
      rules.push(
        makeResult(
          "performance.launch-stall-margin",
          passed ? "pass" : "fail",
          `Launch speed ${launchSpeed.value.toFixed(1)} km/h vs ${required.toFixed(1)} km/h minimum (${LAUNCH_MARGIN}× stall).`,
          {
            parts: ["wing"],
            measurement: {
              quantity: "Launch airspeed",
              actual: fmt(launchSpeed.value, 1),
              required: fmt(required, 1),
              margin: fmt(launchSpeed.value - required, 1),
              unit: "km/h",
              comparison: ">=",
            },
          }
        )
      );
    }
  }

  // 4. performance.cruise-lift-limit
  if (!ev) {
    rules.push(
      makeResult(
        "performance.cruise-lift-limit",
        "unknown",
        "Flight evaluation is not yet resolved."
      )
    );
  } else {
    const maxLift = readNumber(draft, MAX_LIFT);
    const phases = ev.energy.packs.flatMap((p) => p.phases);
    const peakCl = Math.max(...phases.map((p) => p.liftCoefficient));
    if (maxLift.status !== "ok") {
      rules.push(
        makeResult(
          "performance.cruise-lift-limit",
          "unknown",
          "Maximum lift coefficient is not confirmed."
        )
      );
    } else {
      const passed = peakCl <= maxLift.value;
      rules.push(
        makeResult(
          "performance.cruise-lift-limit",
          passed ? "pass" : "fail",
          `Peak phase lift coefficient ${peakCl.toFixed(2)} against CLmax ${maxLift.value.toFixed(2)}.`,
          {
            parts: ["wing"],
            measurement: {
              quantity: "Peak cruise CL",
              actual: fmt(peakCl, 3),
              required: fmt(maxLift.value, 3),
              margin: fmt(maxLift.value - peakCl, 3),
              unit: "",
              comparison: "<=",
            },
          }
        )
      );
    }
  }

  // 5. energy.hover-budget
  if (!isVtol) {
    rules.push(
      makeResult(
        "energy.hover-budget",
        "not-applicable",
        "Applies to vertical takeoff or landing missions only.",
        { blocksMissionPass: false }
      )
    );
  } else if (!ev) {
    rules.push(
      makeResult(
        "energy.hover-budget",
        "unknown",
        "Energy model is not yet resolved."
      )
    );
  } else if (ev.energy.hoverWh > 0 && ev.energy.hoverW !== null) {
    rules.push(
      makeResult(
        "energy.hover-budget",
        "pass",
        `Hover energy budgeted: ${ev.energy.hoverWh.toFixed(1)} Wh at ${Math.round(ev.energy.hoverW)} W bus power.`,
        {
          parts: ["battery"],
          measurement: {
            quantity: "Hover energy budgeted",
            actual: fmt(ev.energy.hoverWh, 1),
            required: 0.1,
            margin: fmt(ev.energy.hoverWh, 1),
            unit: "Wh",
            comparison: ">=",
          },
        }
      )
    );
  } else {
    rules.push(
      makeResult(
        "energy.hover-budget",
        "unknown",
        "Vertical hover energy is omitted (confirm hover time, figure of merit, and hovering rotors or tail-sitter power system)."
      )
    );
  }

  // 6. energy.transition-budget
  if (!isVtol) {
    rules.push(
      makeResult(
        "energy.transition-budget",
        "not-applicable",
        "Applies to VTOL aircraft only.",
        { blocksMissionPass: false }
      )
    );
  } else if (!ev) {
    rules.push(
      makeResult(
        "energy.transition-budget",
        "unknown",
        "Energy model is not yet resolved."
      )
    );
  } else if (ev.energy.transitionWh > 0 && ev.energy.transitionW !== null) {
    rules.push(
      makeResult(
        "energy.transition-budget",
        "pass",
        `Forward and reverse transition energy budgeted: ${ev.energy.transitionWh.toFixed(1)} Wh at ${Math.round(ev.energy.transitionW)} W.`,
        {
          parts: ["battery"],
          measurement: {
            quantity: "Transition energy budgeted",
            actual: fmt(ev.energy.transitionWh, 1),
            required: 0.1,
            margin: fmt(ev.energy.transitionWh, 1),
            unit: "Wh",
            comparison: ">=",
          },
        }
      )
    );
  } else {
    const est = ev.energy.unbudgetedTransitionEstimateWh;
    rules.push(
      makeResult(
        "energy.transition-budget",
        "unknown",
        est !== null
          ? `Hover-to-cruise and reverse transitions are not budgeted (a reference 30 s transition adds ~${est.toFixed(1)} Wh). Enter Transition time on Energy to budget them.`
          : "Hover-to-cruise and reverse transitions are not budgeted.",
        {
          parts: ["battery"],
          measurement:
            est !== null
              ? {
                  quantity: "Unbudgeted reference transition energy (30 s)",
                  actual: 0,
                  required: fmt(est, 1),
                  margin: fmt(-est, 1),
                  unit: "Wh",
                  comparison: ">=",
                }
              : null,
        }
      )
    );
  }

  // 7. energy.survey-turns
  if (readChoice(draft, ROLE) !== "survey") {
    rules.push(
      makeResult(
        "energy.survey-turns",
        "not-applicable",
        "Applies to survey missions.",
        { blocksMissionPass: false }
      )
    );
  } else if (!ev || !ev.energy.turns) {
    rules.push(
      makeResult(
        "energy.survey-turns",
        "unknown",
        "Survey energy evaluation is not yet resolved."
      )
    );
  } else {
    const t = ev.energy.turns;
    rules.push(
      makeResult(
        "energy.survey-turns",
        t.budgeted ? "pass" : "warn",
        t.budgeted
          ? `${t.turnCount} banked 180° turns at ${t.bankAngleDeg.toFixed(0)}° bank budgeted (${t.turnTimeS.toFixed(1)} s, ${t.extraWh.toFixed(1)} Wh).`
          : `Survey turns are not budgeted yet; ${t.turnCount} reference 180° turns at ${t.bankAngleDeg.toFixed(0)}° bank add ${t.turnTimeS.toFixed(1)} s and ${t.extraWh.toFixed(1)} Wh.`,
        {
          severity: t.budgeted ? "info" : "warning",
          parts: ["battery"],
          measurement: {
            quantity: "Banked turn time",
            actual: t.budgeted ? fmt(t.turnTimeS, 1) : 0,
            required: fmt(t.turnTimeS, 1),
            margin: t.budgeted ? 0 : fmt(-t.turnTimeS, 1),
            unit: "s",
            comparison: ">=",
          },
        }
      )
    );
  }

  // 8. energy.reserve-accounting
  if (!ev) {
    rules.push(
      makeResult(
        "energy.reserve-accounting",
        "unknown",
        "Energy balance is not yet resolved."
      )
    );
  } else {
    const acc = ev.energy.accounting;
    const reserveMet = acc.remainingWh >= acc.reserveWh - acc.usableWh * 1e-6;
    const hasGaps = ev.energy.gaps.length > 0;
    let status: RuleStatus = "pass";
    if (!reserveMet) status = "fail";
    else if (hasGaps) status = "unknown";
    else if (acc.possibleDoubleReserve) status = "warn";
    const cutoffPct = Math.round((1 - acc.usableShare) * 100);
    const reservePct = Math.round(acc.reserveShare * 100);
    const doubleNote = acc.possibleDoubleReserve
      ? ` Cutoff (${cutoffPct}% = ${acc.cutoffHoldbackWh.toFixed(1)} Wh) plus policy reserve (${reservePct}% of deliverable = ${acc.reserveWh.toFixed(1)} Wh) withholds ${Math.round(acc.totalHoldbackShare * 100)}% of nominal ${acc.nominalWh.toFixed(1)} Wh; verify reserve is not double-counted.`
      : "";
    const gapNote = hasGaps
      ? ` Cannot verify landing reserve while ${ev.energy.gaps.join(" and ").toLowerCase()} remain unmodelled.`
      : "";
    rules.push(
      makeResult(
        "energy.reserve-accounting",
        status,
        `${acc.drawnWh.toFixed(1)} Wh drawn of ${acc.missionAllowanceWh.toFixed(1)} Wh mission allowance (${acc.usableWh.toFixed(1)} Wh deliverable from ${acc.nominalWh.toFixed(1)} Wh nominal, ${acc.reserveWh.toFixed(1)} Wh policy reserve). Remaining: ${acc.remainingWh.toFixed(1)} Wh.${gapNote}${doubleNote}`,
        {
          severity: status === "fail" ? "error" : status === "warn" ? "warning" : "error",
          parts: ["battery"],
          measurement: {
            quantity: "Landing deliverable energy remaining",
            actual: fmt(acc.remainingWh, 1),
            required: fmt(acc.reserveWh, 1),
            margin: fmt(acc.remainingWh - acc.reserveWh, 1),
            unit: "Wh",
            comparison: ">=",
          },
        }
      )
    );
  }

  // 9. energy.pack-power-limit
  if (!ev) {
    rules.push(
      makeResult(
        "energy.pack-power-limit",
        "unknown",
        "Energy balance is not yet resolved."
      )
    );
  } else {
    const check = ev.energy.checks.find((c) => c.id === "pack-power");
    const peakW = Math.max(
      ...ev.energy.packs.flatMap((p) => p.phases.map((ph) => ph.peakW)),
      ev.energy.hoverW ?? 0,
      ev.energy.transitionW ?? 0
    );
    const limitW =
      (propulsion?.vertical?.packContinuousW ??
        (ev.batteryKg *
          (Number(draft.choices.packPower) || 0)));
    const actualLimitW = limitW > 0 ? limitW : null;
    rules.push(
      makeResult(
        "energy.pack-power-limit",
        check ? (check.passed ? "pass" : "fail") : "unknown",
        check?.detail ?? "Battery power check unavailable.",
        {
          parts: ["battery"],
          measurement:
            actualLimitW !== null
              ? {
                  quantity: "Peak mission bus power",
                  actual: fmt(peakW, 1),
                  required: fmt(actualLimitW, 1),
                  margin: fmt(actualLimitW - peakW, 1),
                  unit: "W",
                  comparison: "<=",
                }
              : null,
        }
      )
    );
  }

  // 10. propulsion.cruise-operating-point
  if (!propulsion || propulsion.status === "unavailable" || !propulsion.cruise) {
    rules.push(
      makeResult(
        "propulsion.cruise-operating-point",
        "unknown",
        propulsion?.reason ??
          "Select a matched power system on Equipment to evaluate cruise propeller operating points."
      )
    );
  } else {
    const c = propulsion.cruise;
    if (c.status === "unsupported" || c.solvedPropEfficiencyPct === null) {
      rules.push(
        makeResult(
          "propulsion.cruise-operating-point",
          "fail",
          c.reason ?? "Cruise propeller operating point could not be solved.",
          {
            parts: ["motor0"],
            provenanceOverride: { source: c.source, method: c.method },
          }
        )
      );
    } else {
      const gap = c.efficiencyGapPct ?? 0;
      const effOverstated = gap > 10;
      const rpmExceeded = c.withinMotorRpmLimit === false;
      const sagCollapsed = Boolean(c.sagLandingReserve?.collapsed);
      let status: RuleStatus = "pass";
      if (effOverstated || rpmExceeded || sagCollapsed) status = "fail";
      else if (!c.hasMeasuredTable) status = "unknown";
      const tableNote = c.hasMeasuredTable
        ? ` Table: ${c.tableVersion}.`
        : " No measured/versioned propeller map is loaded for this propeller (bench-anchored advance-ratio estimate only).";
      const effNote = effOverstated
        ? ` Assumed propeller efficiency (${c.assumedPropEfficiencyPct.toFixed(0)}%) exceeds solved efficiency (${c.solvedPropEfficiencyPct.toFixed(1)}%) by ${gap.toFixed(1)} percentage points, understating cruise electrical power (solved ${c.totalElectricalPowerW?.toFixed(1)} W).`
        : "";
      rules.push(
        makeResult(
          "propulsion.cruise-operating-point",
          status,
          `${c.motorCount}× ${c.propName} at ${c.airspeedMps.toFixed(1)} m/s (${c.targetThrustPerMotorN.toFixed(2)} N/motor): ${Math.round(c.rpm!)} rpm, J = ${c.advanceRatioJ!.toFixed(3)} (J0 = ${c.zeroThrustJ.toFixed(2)}), ηp = ${c.solvedPropEfficiencyPct.toFixed(1)}% vs ${c.assumedPropEfficiencyPct.toFixed(0)}% assumed, shaft ${c.shaftPowerPerMotorW!.toFixed(1)} W/motor, total electrical ${c.totalElectricalPowerW!.toFixed(1)} W.${effNote}${tableNote}`,
          {
            parts: Array.from({ length: c.motorCount }, (_, i) => `motor${i}`),
            measurement: {
              quantity: "Solved cruise propeller efficiency",
              actual: fmt(c.solvedPropEfficiencyPct, 1),
              required: fmt(c.assumedPropEfficiencyPct, 1),
              margin: fmt(c.solvedPropEfficiencyPct - c.assumedPropEfficiencyPct, 1),
              unit: "%",
              comparison: ">=",
            },
            measurements: [
              {
                quantity: "Cruise advance ratio J",
                actual: fmt(c.advanceRatioJ!, 3),
                required: fmt(c.zeroThrustJ, 3),
                margin: fmt(c.zeroThrustJ - c.advanceRatioJ!, 3),
                unit: "",
                comparison: "<=",
              },
              {
                quantity: "Solved cruise electrical power",
                actual: fmt(c.totalElectricalPowerW!, 1),
                required: null,
                margin: null,
                unit: "W",
                comparison: "info",
              },
            ],
            provenanceOverride: {
              source: c.source,
              method: c.method,
              datasetVersion: c.tableVersion ?? PROPULSION_MODEL_VERSION,
            },
          }
        )
      );
    }
  }

  // 11. propulsion.hover-takeoff-operating-point
  if (!isVtol) {
    rules.push(
      makeResult(
        "propulsion.hover-takeoff-operating-point",
        "not-applicable",
        "Applies to VTOL aircraft only.",
        { blocksMissionPass: false }
      )
    );
  } else if (!propulsion || !propulsion.vertical) {
    rules.push(
      makeResult(
        "propulsion.hover-takeoff-operating-point",
        "unknown",
        "Confirm VTOL hovering power system and battery on Equipment to check hover and takeoff operating points under voltage sag."
      )
    );
  } else {
    const v = propulsion.vertical;
    const h = v.hoverPoint;
    const t = v.takeoffMarginPoint;
    const hoverA = h.sagTakeoff.busCurrentA;
    const takeoffA = t.sagTakeoff.busCurrentA;
    const hoverLandingCollapsed = h.sagLandingReserve.collapsed;
    const takeoffExceedsPulse =
      t.withinPulsePackA === false ||
      (t.withinPulsePackA === null && !t.withinContinuousPackA);
    let status: RuleStatus = "pass";
    if (
      h.sagTakeoff.collapsed ||
      hoverLandingCollapsed ||
      !h.withinContinuousPackA ||
      t.sagTakeoff.collapsed ||
      takeoffExceedsPulse ||
      v.benchThrustToWeight <= 1.0
    ) {
      status = "fail";
    } else if (
      !t.withinContinuousPackA ||
      v.fullThrottleExceedsPackPulse ||
      v.benchThrustToWeight < t.thrustRatio
    ) {
      status = "warn";
    }
    const pulseNote = v.packPulseA
      ? ` (pulse rating ${v.packPulseA} A)`
      : "";
    const benchNote = v.fullThrottleExceedsPackContinuous
      ? ` Full bench throttle (${Math.round(v.fullThrottleBenchPowerW)} W) exceeds the pack's ${Math.round(v.packContinuousW)} W continuous rating${v.fullThrottleExceedsPackPulse ? " and pulse rating" : ""}; throttle must stay limited.`
      : "";
    rules.push(
      makeResult(
        "propulsion.hover-takeoff-operating-point",
        status,
        `Hover (1.0× W, ${Math.round(h.thrustPerMotorG)} g/motor): ${Math.round(h.totalElectricalPowerW)} W, ${hoverA?.toFixed(1) ?? "collapse"} A at ${h.sagTakeoff.loadedV?.toFixed(1) ?? "0"} V takeoff / ${h.sagLandingReserve.loadedV?.toFixed(1) ?? "0"} V landing reserve. ${t.label} (${Math.round(t.thrustPerMotorG)} g/motor): ${Math.round(t.totalElectricalPowerW)} W, ${takeoffA?.toFixed(1) ?? "collapse"} A vs ${v.packContinuousA} A continuous${pulseNote}.${benchNote}`,
        {
          severity: status === "fail" ? "error" : status === "warn" ? "warning" : "info",
          parts: ["battery", v.arrangement === "tail-sitter" ? "motor0" : "lift0"],
          measurement: {
            quantity: `${t.label} bus current (sagged)`,
            actual: takeoffA !== null ? fmt(takeoffA, 1) : null,
            required: fmt(v.packContinuousA, 1),
            margin: takeoffA !== null ? fmt(v.packContinuousA - takeoffA, 1) : null,
            unit: "A",
            comparison: "<=",
          },
          measurements: [
            {
              quantity: "Hover (1.0× W) bus current (sagged)",
              actual: hoverA !== null ? fmt(hoverA, 1) : null,
              required: fmt(v.packContinuousA, 1),
              margin: hoverA !== null ? fmt(v.packContinuousA - hoverA, 1) : null,
              unit: "A",
              comparison: "<=",
            },
            {
              quantity: "Static bench thrust-to-weight",
              actual: fmt(v.benchThrustToWeight, 2),
              required: fmt(t.thrustRatio, 2),
              margin: fmt(v.benchThrustToWeight - t.thrustRatio, 2),
              unit: "",
              comparison: ">=",
            },
          ],
          provenanceOverride: { source: v.source },
        }
      )
    );
  }

  // 12. propulsion.esc-current
  if (!ev) {
    rules.push(
      makeResult(
        "propulsion.esc-current",
        "unknown",
        "Flight evaluation is not yet resolved."
      )
    );
  } else {
    const escCheck = ev.energy.checks.find((c) => c.id === "esc-current");
    const vertEscFail =
      propulsion?.vertical &&
      (!propulsion.vertical.hoverPoint.withinEscA ||
        !propulsion.vertical.takeoffMarginPoint.withinEscA);
    if (!escCheck && !propulsion?.vertical) {
      rules.push(
        makeResult(
          "propulsion.esc-current",
          "not-applicable",
          "No electric hardware kit selected.",
          { blocksMissionPass: false }
        )
      );
    } else {
      const passed = (escCheck ? escCheck.passed : true) && !vertEscFail;
      rules.push(
        makeResult(
          "propulsion.esc-current",
          passed ? "pass" : "fail",
          vertEscFail
            ? "Vertical hover or takeoff current exceeds per-motor ESC rating under sagged voltage."
            : (escCheck?.detail ?? "ESC current within continuous rating."),
          { parts: ["esc0"] }
        )
      );
    }
  }

  // 13. aerodynamics.exposed-equipment-drag
  if (drag.status !== "ok") {
    rules.push(
      makeResult(
        "aerodynamics.exposed-equipment-drag",
        "unknown",
        drag.message
      )
    );
  } else if (drag.exposedParts.length === 0) {
    rules.push(
      makeResult(
        "aerodynamics.exposed-equipment-drag",
        "pass",
        "No confirmed internal equipment protrudes outside the airframe skin.",
        {
          measurement: {
            quantity: "Exposed equipment ΔCD0",
            actual: 0,
            required: 0,
            margin: 0,
            unit: "",
            comparison: "<=",
          },
        }
      )
    );
  } else {
    const cfeCovers =
      drag.enteredCfe !== null &&
      drag.enteredCfe >= drag.equivalentCfe * 0.9;
    const status: RuleStatus = cfeCovers ? "warn" : "fail";
    const worstProt = Math.max(
      ...drag.exposedParts.map((p) => p.maxProtrusionMm)
    );
    const totalFrontal = drag.exposedParts.reduce(
      (s, p) => s + p.exposedFrontalCm2,
      0
    );
    rules.push(
      makeResult(
        "aerodynamics.exposed-equipment-drag",
        status,
        `${drag.exposedParts.length} confirmed part(s) protrude up to ${Math.round(worstProt)} mm outside the airframe (${totalFrontal.toFixed(1)} cm² exposed frontal area, ΔCD0 = ${drag.exposedEquipmentCd0.toFixed(4)}). Component build-up Cfe is ${drag.equivalentCfe.toFixed(5)} vs Sizing Cfe ${drag.enteredCfe?.toFixed(5) ?? "unset"}.`,
        {
          severity: status === "fail" ? "error" : "warning",
          parts: drag.exposedParts.map((p) => p.id),
          measurement: {
            quantity: "Exposed equipment ΔCD0",
            actual: fmt(drag.exposedEquipmentCd0, 4),
            required: 0,
            margin: fmt(-drag.exposedEquipmentCd0, 4),
            unit: "",
            comparison: "<=",
          },
          measurements: [
            {
              quantity: "Maximum protrusion outside skin",
              actual: fmt(worstProt, 1),
              required: 0,
              margin: fmt(-worstProt, 1),
              unit: "mm",
              comparison: "<=",
            },
            {
              quantity: "Exposed frontal area",
              actual: fmt(totalFrontal, 1),
              required: 0,
              margin: fmt(-totalFrontal, 1),
              unit: "cm²",
              comparison: "<=",
            },
          ],
        }
      )
    );
  }

  // 14. aerodynamics.cfe-drag-consistency
  if (!dragOk || dragOk.enteredCfe === null) {
    rules.push(
      makeResult(
        "aerodynamics.cfe-drag-consistency",
        "unknown",
        "Component drag build-up or Sizing friction Cfe is not yet confirmed."
      )
    );
  } else {
    const ratio = dragOk.enteredCfe / dragOk.equivalentCfe;
    const ok = ratio >= 0.9;
    rules.push(
      makeResult(
        "aerodynamics.cfe-drag-consistency",
        ok ? "pass" : "warn",
        `Sizing Cfe ${dragOk.enteredCfe.toFixed(5)} is ${(ratio * 100).toFixed(0)}% of component build-up Cfe ${dragOk.equivalentCfe.toFixed(5)} (total CD0 = ${dragOk.totalCd0.toFixed(4)}).`,
        {
          severity: ok ? "info" : "warning",
          measurement: {
            quantity: "Entered Cfe / build-up Cfe",
            actual: fmt(dragOk.enteredCfe, 5),
            required: fmt(dragOk.equivalentCfe * 0.9, 5),
            margin: fmt(dragOk.enteredCfe - dragOk.equivalentCfe * 0.9, 5),
            unit: "",
            comparison: ">=",
          },
        }
      )
    );
  }

  // 15. controls.pitch-trim
  if (controls.status !== "ok") {
    rules.push(
      makeResult(
        "controls.pitch-trim",
        "unknown",
        controls.message
      )
    );
  } else if (controls.cruiseTrimDeflectionDeg === null) {
    rules.push(
      makeResult(
        "controls.pitch-trim",
        "unknown",
        controls.trimNeedsAirfoil
          ? "Confirm the wing airfoil to solve cruise pitch trim."
          : "Confirm equipment positions on Equipment to solve cruise pitch trim."
      )
    );
  } else {
    const absDefl = Math.abs(controls.cruiseTrimDeflectionDeg);
    const passed = controls.trimWithinLimits === true;
    const remNote =
      controls.elevonRollAuthorityRemainingDeg !== null
        ? ` (${controls.elevonRollAuthorityRemainingDeg.toFixed(1)}° travel remaining for roll/pitch; cruise α = ${controls.trimAlphaDeg?.toFixed(1)}°).`
        : ".";
    rules.push(
      makeResult(
        "controls.pitch-trim",
        passed ? "pass" : "fail",
        `Cruise pitch trim via ${controls.trimSurface ?? "control surface"} requires ${controls.cruiseTrimDeflectionDeg.toFixed(1)}° (limit ±${controls.trimLimitDeg.toFixed(0)}°)${remNote}`,
        {
          parts: [controls.trimSurface ?? "wing"],
          measurement: {
            quantity: "Cruise trim deflection magnitude",
            actual: fmt(absDefl, 2),
            required: fmt(controls.trimLimitDeg, 1),
            margin: fmt(controls.trimLimitDeg - absDefl, 2),
            unit: "deg",
            comparison: "<=",
          },
        }
      )
    );
  }

  // 16. controls.transition-authority
  if (!isVtol) {
    rules.push(
      makeResult(
        "controls.transition-authority",
        "not-applicable",
        "Applies to VTOL aircraft only.",
        { blocksMissionPass: false }
      )
    );
  } else {
    rules.push(
      makeResult(
        "controls.transition-authority",
        "unknown",
        "Hover-to-cruise and reverse transition pitch/yaw control authority is not yet dynamically simulated; static margin and cruise trim do not establish transition clearance."
      )
    );
  }

  // 17. controls.roll-authority
  if (controls.status !== "ok") {
    rules.push(
      makeResult("controls.roll-authority", "unknown", controls.message)
    );
  } else {
    rules.push(
      makeResult(
        "controls.roll-authority",
        controls.rollTargetMet ? "pass" : "warn",
        `Time to 45° bank is ${controls.timeTo45DegS.toFixed(2)} s (target <= 1.50 s, steady roll rate ${Math.round(controls.steadyRollRateDegS)} °/s).`,
        {
          severity: controls.rollTargetMet ? "info" : "warning",
          parts: ["wing"],
          measurement: {
            quantity: "Time to 45° bank",
            actual: fmt(controls.timeTo45DegS, 2),
            required: 1.5,
            margin: fmt(1.5 - controls.timeTo45DegS, 2),
            unit: "s",
            comparison: "<=",
          },
        }
      )
    );
  }

  // 18. balance.cg-longitudinal & 19. balance.cg-lateral
  const layoutConfirmed =
    Boolean(geometry.wing) && draft.choices.equipmentSetup === setupId(draft);
  const cgLaunch = parts.length ? balance(parts) : null;
  const cgLanding = landingParts.length ? balance(landingParts) : null;

  if (!layoutConfirmed || !cgLaunch || !cgLanding || !geometry.wing) {
    rules.push(
      makeResult(
        "balance.cg-longitudinal",
        "unknown",
        "Confirm equipment positions on Equipment to evaluate longitudinal CG."
      )
    );
    rules.push(
      makeResult(
        "balance.cg-lateral",
        "unknown",
        "Confirm equipment positions on Equipment to evaluate lateral CG symmetry."
      )
    );
  } else {
    const range = cgRange(draft, geometry, parts);
    const cgXs = [cgLaunch[0] * MM_PER_M, cgLanding[0] * MM_PER_M];
    const reading = cgReading(range, cgXs);
    const cgStatus: RuleStatus =
      reading.status === "inside"
        ? "pass"
        : reading.status === "outside"
          ? "fail"
          : "unknown";
    const worstX =
      range.forwardMm !== null && cgXs[1] < range.forwardMm
        ? cgXs[1]
        : cgXs[0];
    const marginMm =
      range.forwardMm !== null && range.aftMm !== null
        ? Math.min(
            ...cgXs.flatMap((x) => [x - range.forwardMm!, range.aftMm! - x])
          )
        : null;
    rules.push(
      makeResult(
        "balance.cg-longitudinal",
        cgStatus,
        `Launch / landing CG: ${cgXs[0].toFixed(1)} / ${cgXs[1].toFixed(1)} mm aft root LE. Limits: ${range.forwardMm?.toFixed(1) ?? "?"} to ${range.aftMm?.toFixed(1) ?? "?"} mm.${reading.label ? ` ${reading.label}.` : ""}`,
        {
          measurement: {
            quantity: "Longitudinal CG",
            actual: fmt(worstX, 1),
            required: range.forwardMm !== null ? fmt(range.forwardMm, 1) : null,
            requiredMax: range.aftMm !== null ? fmt(range.aftMm, 1) : null,
            margin: marginMm !== null ? fmt(marginMm, 1) : null,
            unit: "mm",
            comparison: "range",
          },
        }
      )
    );

    const halfSpanMm = (geometry.spanM ?? 0) * 500;
    const latLaunchMm = cgLaunch[1] * MM_PER_M;
    const latLandingMm = cgLanding[1] * MM_PER_M;
    const worstLatMm = Math.max(Math.abs(latLaunchMm), Math.abs(latLandingMm));
    const latPct = halfSpanMm > 0 ? (worstLatMm / halfSpanMm) * 100 : 0;
    const limitMm = halfSpanMm * 0.02;
    const latStatus: RuleStatus =
      latPct > 2 ? "fail" : latPct > 1 ? "warn" : "pass";
    rules.push(
      makeResult(
        "balance.cg-lateral",
        latStatus,
        `Lateral CG offset is ${worstLatMm.toFixed(1)} mm (${latPct.toFixed(2)}% of ${halfSpanMm.toFixed(0)} mm half-span; warn > 1%, fail > 2%).`,
        {
          severity:
            latStatus === "fail"
              ? "error"
              : latStatus === "warn"
                ? "warning"
                : "info",
          measurement: {
            quantity: "Lateral CG offset",
            actual: fmt(worstLatMm, 1),
            required: fmt(limitMm, 1),
            margin: fmt(limitMm - worstLatMm, 1),
            unit: "mm",
            comparison: "<=",
          },
        }
      )
    );
  }

  // Spatial / packaging checks backed by existing packaging.ts / resting.ts / ribs.ts / wingClashes.ts
  const knownParts = parts.filter(
    (p) => !p.invalid && !p.provisional && p.sizeMm
  );
  const allClashes = geometry.wing ? clashes(draft, geometry, parts) : [];

  // 20. packaging.gps-compass-separation
  const gps = knownParts.find((p) => p.kind === "gps");
  if (!gps) {
    rules.push(
      makeResult(
        "packaging.gps-compass-separation",
        "unknown",
        "Confirm GPS/compass position and size on Equipment to check 100 mm separation from power electronics."
      )
    );
  } else {
    const near = nearestTo(gps, knownParts);
    const reqMm = COMPASS_GAP_M * MM_PER_M;
    if (!near) {
      rules.push(
        makeResult(
          "packaging.gps-compass-separation",
          "pass",
          "No confirmed DC power parts placed near GPS/compass.",
          { parts: [gps.id] }
        )
      );
    } else {
      const actualMm = near.apart * MM_PER_M;
      const passed = actualMm >= reqMm - 1e-3;
      rules.push(
        makeResult(
          "packaging.gps-compass-separation",
          passed ? "pass" : "fail",
          `GPS/compass is ${actualMm.toFixed(1)} mm from ${near.part.name} (required >= ${reqMm.toFixed(0)} mm).`,
          {
            parts: [gps.id, near.part.id],
            measurement: {
              quantity: "GPS/compass separation gap",
              actual: fmt(actualMm, 1),
              required: reqMm,
              margin: fmt(actualMm - reqMm, 1),
              unit: "mm",
              comparison: ">=",
            },
          }
        )
      );
    }
  }

  // 21. packaging.equipment-containment
  const containmentHits = allClashes.filter(
    (c) =>
      c.message.includes("extends outside the body") ||
      c.message.includes("extends outside the wing")
  );
  const payloadFitEv = ev?.evidence.find((e) => e.id === "payload-fit");
  if (!knownParts.length && !payloadFitEv) {
    rules.push(
      makeResult(
        "packaging.equipment-containment",
        "unknown",
        "Confirm equipment sizes and positions on Equipment to verify airframe containment."
      )
    );
  } else if (containmentHits.length > 0 || payloadFitEv?.finding === "not-met") {
    const hitIds = [
      ...new Set([
        ...containmentHits.flatMap((c) => c.ids),
        ...(payloadFitEv?.finding === "not-met" ? ["payload"] : []),
      ]),
    ];
    const maxProtrusion =
      dragOk && dragOk.exposedParts.length
        ? Math.max(...dragOk.exposedParts.map((p) => p.maxProtrusionMm))
        : null;
    rules.push(
      makeResult(
        "packaging.equipment-containment",
        "fail",
        [
          ...containmentHits.map((c) => c.message),
          ...(payloadFitEv?.finding === "not-met" ? [payloadFitEv.detail] : []),
        ].join(" "),
        {
          parts: hitIds,
          measurement:
            maxProtrusion !== null
              ? {
                  quantity: "Maximum protrusion outside outer skin",
                  actual: fmt(maxProtrusion, 1),
                  required: 0,
                  margin: fmt(-maxProtrusion, 1),
                  unit: "mm",
                  comparison: "<=",
                }
              : null,
        }
      )
    );
  } else {
    // Check if any confirmed internal parts remain unmodelled for skin thickness
    const checkedAny = knownParts.some((p) => insideWing(geometry, p) !== null || geometry.body);
    rules.push(
      makeResult(
        "packaging.equipment-containment",
        checkedAny ? "pass" : "unknown",
        checkedAny
          ? "Confirmed equipment boxes fit inside the outer body/wing envelope (skin thickness and mounting brackets still require review)."
          : "Equipment containment could not be checked.",
        {
          parts: knownParts.map((p) => p.id),
          measurement: {
            quantity: "Protrusion outside outer envelope",
            actual: 0,
            required: 0,
            margin: 0,
            unit: "mm",
            comparison: "<=",
          },
        }
      )
    );
  }

  // 22. packaging.part-overlap
  const overlapHits = allClashes.filter(
    (c) =>
      c.message.includes("overlaps ") ||
      c.message.includes("in the way of the ") ||
      c.message.includes("rack for ")
  );
  if (!knownParts.length) {
    rules.push(
      makeResult(
        "packaging.part-overlap",
        "unknown",
        "Confirm equipment positions on Equipment to check part, spar, and rack intersections."
      )
    );
  } else {
    rules.push(
      makeResult(
        "packaging.part-overlap",
        overlapHits.length ? "fail" : "pass",
        overlapHits.length
          ? overlapHits.map((c) => c.message).join(" ")
          : "No confirmed equipment boxes, spars, or racks intersect.",
        {
          parts: [...new Set(overlapHits.flatMap((c) => c.ids))],
          measurement: {
            quantity: "Part and spar collisions",
            actual: overlapHits.length,
            required: 0,
            margin: -overlapHits.length,
            unit: "count",
            comparison: "<=",
          },
        }
      )
    );
  }

  // 23. packaging.propeller-clearance
  if (!geometry.wing || !knownParts.some((p) => p.propDiameterMm)) {
    rules.push(
      makeResult(
        "packaging.propeller-clearance",
        "unknown",
        "Confirm propeller sizes and motor positions on Equipment to verify blade clearances."
      )
    );
  } else {
    const discHits = allClashes.filter((c) =>
      c.message.includes("overlapping propeller discs")
    );
    const airHits = airframeHits(geometry, knownParts);
    const liftClear = clearancesExport(geometry, parts)?.liftPropeller ?? null;
    const minLiftGapMm = liftClear
      ? Math.min(
          ...[liftClear.wing, liftClear.body, liftClear.tail].filter(
            (v): v is number => v !== null && Number.isFinite(v)
          )
        )
      : null;
    const lift = selectedLift(draft);
    const reqLiftGapMm = lift
      ? (lift.propDiameterMm / 2) * ROTOR_GAP
      : BLADE_GAP_M * MM_PER_M;
    const liftTooClose =
      minLiftGapMm !== null && minLiftGapMm < reqLiftGapMm - 1e-3;
    const allPropHits = [...discHits, ...airHits];
    const failed = allPropHits.length > 0 || liftTooClose;
    rules.push(
      makeResult(
        "packaging.propeller-clearance",
        failed ? "fail" : "pass",
        failed
          ? [
              ...allPropHits.map((h) => h.message),
              ...(liftTooClose
                ? [
                    `Minimum lift rotor clearance ${minLiftGapMm!.toFixed(1)} mm is below ${reqLiftGapMm.toFixed(1)} mm required.`,
                  ]
                : []),
            ].join(" ")
          : minLiftGapMm !== null
            ? `Propeller discs clear the airframe and each other (minimum lift rotor gap ${minLiftGapMm.toFixed(1)} mm vs ${reqLiftGapMm.toFixed(1)} mm required).`
            : `Propeller discs clear the airframe by at least ${(BLADE_GAP_M * MM_PER_M).toFixed(1)} mm and do not overlap.`,
        {
          parts: [
            ...new Set([
              ...allPropHits.flatMap((h) => h.ids),
              ...knownParts
                .filter((p) => p.propDiameterMm)
                .map((p) => p.id),
            ]),
          ],
          measurement: {
            quantity:
              minLiftGapMm !== null
                ? "Minimum lift rotor clearance"
                : "Propeller clearance violations",
            actual:
              minLiftGapMm !== null
                ? fmt(minLiftGapMm, 1)
                : allPropHits.length,
            required: minLiftGapMm !== null ? fmt(reqLiftGapMm, 1) : 0,
            margin:
              minLiftGapMm !== null
                ? fmt(minLiftGapMm - reqLiftGapMm, 1)
                : -allPropHits.length,
            unit: minLiftGapMm !== null ? "mm" : "count",
            comparison: minLiftGapMm !== null ? ">=" : "<=",
          },
        }
      )
    );
  }

  // 24. structure.boom-support-ribs
  if (!hasBooms(draft)) {
    rules.push(
      makeResult(
        "structure.boom-support-ribs",
        "not-applicable",
        "Aircraft layout has no wing-mounted lift or tail booms.",
        { blocksMissionPass: false }
      )
    );
  } else {
    const ribsReading = readRibs(draft);
    const boomReading = readBoom(draft);
    if (
      !geometry.wing ||
      geometry.thickness === null ||
      ribsReading.status !== "ok" ||
      boomReading.status !== "ok"
    ) {
      rules.push(
        makeResult(
          "structure.boom-support-ribs",
          "unknown",
          "Confirm boom and wing rib parameters to verify paired support ribs around motor/tail booms."
        )
      );
    } else {
      const pairs = boomPairs(parts, geometry.booms);
      const uniqueStations = new Set(
        pairs.map(([front]) => Math.round(Math.abs(front.point[1]) * 1000))
      );
      const expectedPerSide = uniqueStations.size * 2;
      const ctrlSurf = controlSurfaces(draft, geometry, parts);
      const [mainSet] = ribSets(
        draft,
        geometry,
        parts,
        ribsReading.ribs,
        ctrlSurf
      );
      const exported = mainSet
        ? ribsExport(
            draft,
            mainSet,
            geometry.thickness,
            parts,
            ribsReading.ribs,
            geometry.booms
          )
        : null;
      const actualCount = exported?.boomRibIndexes.length ?? 0;
      const passed = expectedPerSide > 0 && actualCount >= expectedPerSide;
      rules.push(
        makeResult(
          "structure.boom-support-ribs",
          passed ? "pass" : "fail",
          passed
            ? `${actualCount} paired support ribs per half-wing flank the ${uniqueStations.size} boom station(s).`
            : `Expected ${expectedPerSide} paired boom support ribs per half-wing, found ${actualCount}.`,
          {
            parts: pairs.flatMap(([front, rear]) => [front.id, rear.id]),
            measurement: {
              quantity: "Boom support ribs per half-wing",
              actual: actualCount,
              required: expectedPerSide,
              margin: actualCount - expectedPerSide,
              unit: "ribs",
              comparison: ">=",
            },
          }
        )
      );
    }
  }

  // 25. structure.skin-and-spar-joints
  if (!geometry.wing || geometry.thickness === null) {
    rules.push(
      makeResult(
        "structure.skin-and-spar-joints",
        "unknown",
        "Complete wing geometry to check skin and spar joint clearances."
      )
    );
  } else {
    const wClashes = wingClashes(draft, geometry, knownParts);
    const splitAtBoom =
      draft.choices.wingParts === "two" &&
      draft.choices.boomMount === "between";
    const spar = sparExport(draft, geometry.wing, geometry.thickness);
    const booms = boomsExport(
      draft,
      geometry.wing,
      geometry.body,
      geometry.thickness,
      parts,
      undefined,
      geometry.booms
    );
    // wingClashes already checks segmented spar tubes; only fall back to
    // continuous sparLine tube conflicts when the wing is not split at the boom.
    const tubeConflicts = splitAtBoom ? [] : conflictsExport(spar, booms);
    const totalIssues = wClashes.length + tubeConflicts.length;
    const sparStatus = readSpar(draft);
    if (totalIssues > 0) {
      rules.push(
        makeResult(
          "structure.skin-and-spar-joints",
          "fail",
          [
            ...wClashes.map((c) => c.message),
            ...tubeConflicts.map(
              (c) =>
                `${c.between[0]} intersects ${c.between[1]} at (${(c.at[0] * 1000).toFixed(0)}, ${(c.at[1] * 1000).toFixed(0)}, ${(c.at[2] * 1000).toFixed(0)}) mm.`
            ),
          ].join(" "),
          {
            parts: [
              ...new Set([
                ...wClashes.flatMap((c) => c.ids),
                ...tubeConflicts.flatMap((c) => c.between),
              ]),
            ],
            measurement: {
              quantity: "Skin/spar joint intersections",
              actual: totalIssues,
              required: 0,
              margin: -totalIssues,
              unit: "count",
              comparison: "<=",
            },
          }
        )
      );
    } else if (!hasBooms(draft) && sparStatus.status === "none") {
      rules.push(
        makeResult(
          "structure.skin-and-spar-joints",
          "not-applicable",
          "No tubular spar or boom joints configured.",
          { blocksMissionPass: false }
        )
      );
    } else {
      rules.push(
        makeResult(
          "structure.skin-and-spar-joints",
          "pass",
          "No boom-to-spar or boom-to-skin clashes detected in nominal geometry (skin thickness and bonded joint strength remain unmodelled).",
          {
            parts: ["spar"],
            measurement: {
              quantity: "Skin/spar joint intersections",
              actual: 0,
              required: 0,
              margin: 0,
              unit: "count",
              comparison: "<=",
            },
          }
        )
      );
    }
  }

  // 26. packaging.service-access-path
  rules.push(
    makeResult(
      "packaging.service-access-path",
      "unknown",
      "Hatches, trays, and battery/payload removal sweep volumes are not yet modelled; static containment does not establish physical service access.",
      {
        parts: ["battery", ...(payloadPlan(draft).carriesLoad ? ["payload"] : [])],
      }
    )
  );

  // 27. payload.camera-visibility
  const carriesPayload = payloadPlan(draft).carriesLoad;
  const isImaging =
    carriesPayload &&
    (draft.choices.payloadShape === "camera" ||
      readChoice(draft, ROLE) === "survey" ||
      readChoice(draft, ROLE) === "inspection");
  if (!isImaging) {
    rules.push(
      makeResult(
        "payload.camera-visibility",
        "not-applicable",
        "Study does not specify a survey/inspection camera payload.",
        { blocksMissionPass: false }
      )
    );
  } else {
    const mount = readChoice(draft, MOUNT) ?? "unspecified";
    rules.push(
      makeResult(
        "payload.camera-visibility",
        "unknown",
        `Camera/sensor payload (mount: ${mount}) has no 3D optical cone (70° × 50° reference) obstruction check yet; verify clear view of propellers, gear, and airframe.`,
        { parts: ["payload"] }
      )
    );
  }

  // 28. mission.limits
  const spanLim = readNumber(draft, SPAN_LIMIT);
  const massLim = readNumber(draft, MASS_LIMIT);
  const spanVal = readNumber(draft, SPAN);
  if (spanLim.status !== "ok" && massLim.status !== "ok") {
    rules.push(
      makeResult(
        "mission.limits",
        "not-applicable",
        "No span or takeoff mass limits entered.",
        { blocksMissionPass: false }
      )
    );
  } else {
    const violations: string[] = [];
    const measurements: RuleMeasurement[] = [];
    if (spanLim.status === "ok" && spanVal.status === "ok") {
      measurements.push({
        quantity: "Wingspan",
        actual: fmt(spanVal.value, 3),
        required: fmt(spanLim.value, 3),
        margin: fmt(spanLim.value - spanVal.value, 3),
        unit: "m",
        comparison: "<=",
      });
      if (spanVal.value > spanLim.value) {
        violations.push(
          `Span ${spanVal.value.toFixed(2)} m exceeds ${spanLim.value.toFixed(2)} m limit`
        );
      }
    }
    if (massLim.status === "ok" && ev) {
      measurements.push({
        quantity: "Takeoff mass",
        actual: fmt(ev.takeoffKg, 2),
        required: fmt(massLim.value, 2),
        margin: fmt(massLim.value - ev.takeoffKg, 2),
        unit: "kg",
        comparison: "<=",
      });
      if (ev.takeoffKg > massLim.value) {
        violations.push(
          `Takeoff mass ${ev.takeoffKg.toFixed(2)} kg exceeds ${massLim.value.toFixed(2)} kg limit`
        );
      }
    }
    const status: RuleStatus =
      violations.length > 0
        ? "fail"
        : measurements.length > 0
          ? "pass"
          : "unknown";
    rules.push(
      makeResult(
        "mission.limits",
        status,
        violations.length > 0
          ? violations.join(". ") + "."
          : measurements.length > 0
            ? "Wingspan and takeoff mass are within entered mission limits."
            : "Waiting on mass or span evaluation.",
        {
          measurement: measurements[0] ?? null,
          measurements,
        }
      )
    );
  }

  // Aggregate mission verdict — never claim a pass if any rule failed OR any blocking rule is unknown.
  const counts = {
    pass: rules.filter((r) => r.status === "pass").length,
    warn: rules.filter((r) => r.status === "warn").length,
    fail: rules.filter((r) => r.status === "fail").length,
    unknown: rules.filter((r) => r.status === "unknown").length,
    notApplicable: rules.filter((r) => r.status === "not-applicable").length,
  };
  const failedRuleIds = rules
    .filter((r) => r.status === "fail")
    .map((r) => r.ruleId);
  const unknownBlockingRuleIds = rules
    .filter((r) => r.status === "unknown" && r.blocksMissionPass)
    .map((r) => r.ruleId);
  const blockingRuleIds = [...failedRuleIds, ...unknownBlockingRuleIds];

  let missionVerdict: DiagnosticsReport["missionVerdict"] = "pass";
  if (failedRuleIds.length > 0) missionVerdict = "fail";
  else if (unknownBlockingRuleIds.length > 0) missionVerdict = "incomplete";

  const canClaimMissionPass = missionVerdict === "pass";
  let verdictSummary = "All applicable engineering rules passed.";
  if (missionVerdict === "fail") {
    verdictSummary =
      unknownBlockingRuleIds.length > 0
        ? `Mission cannot pass: ${failedRuleIds.length} check${failedRuleIds.length === 1 ? "" : "s"} failed and ${unknownBlockingRuleIds.length} required check${unknownBlockingRuleIds.length === 1 ? "" : "s"} remain unverified.`
        : `Mission cannot pass: ${failedRuleIds.length} check${failedRuleIds.length === 1 ? "" : "s"} failed.`;
  } else if (missionVerdict === "incomplete") {
    verdictSummary = `Mission incomplete: ${unknownBlockingRuleIds.length} required check${unknownBlockingRuleIds.length === 1 ? "" : "s"} remain unverified.`;
  }

  const summaries: DiagnosticsSummaries = {
    bankedStall: constraintsOk?.bankedStall ?? null,
    energy: ev
      ? {
          accounting: ev.energy.accounting,
          hoverWh: ev.energy.hoverWh,
          hoverW: ev.energy.hoverW,
          transitionWh: ev.energy.transitionWh,
          transitionW: ev.energy.transitionW,
          unbudgetedTransitionEstimateWh:
            ev.energy.unbudgetedTransitionEstimateWh,
          turns: ev.energy.turns,
          gaps: ev.energy.gaps,
        }
      : null,
    exposedDrag: dragOk
      ? {
          totalCd0: dragOk.totalCd0,
          exposedEquipmentCd0: dragOk.exposedEquipmentCd0,
          equivalentCfe: dragOk.equivalentCfe,
          enteredCfe: dragOk.enteredCfe,
          exposedParts: dragOk.exposedParts,
        }
      : null,
    propulsion: propulsion
      ? {
          cruise: propulsion.cruise,
          vertical: propulsion.vertical,
        }
      : null,
    trimAndBalance: controlsOk
      ? {
          trimSurface: controlsOk.trimSurface,
          cruiseTrimDeflectionDeg: controlsOk.cruiseTrimDeflectionDeg,
          trimAlphaDeg: controlsOk.trimAlphaDeg,
          trimWithinLimits: controlsOk.trimWithinLimits,
          elevonRollAuthorityRemainingDeg:
            controlsOk.elevonRollAuthorityRemainingDeg,
          transitionTrimStatus: controlsOk.transitionTrimStatus,
          staticMarginLaunchPct: controlsOk.staticMarginLaunchPct,
          cgLaunchMm: controlsOk.cgLaunchMm,
          cgLateralLaunchMm: controlsOk.cgLateralLaunchMm,
          cgLateralHalfSpanPct: controlsOk.cgLateralHalfSpanPct,
        }
      : null,
  };

  return {
    schemaVersion: RULES_SCHEMA_VERSION,
    generatedBy: "ostrich-engineering-rules",
    missionVerdict,
    canClaimMissionPass,
    verdictSummary,
    counts,
    blockingRuleIds,
    failedRuleIds,
    unknownBlockingRuleIds,
    rules,
    summaries,
  };
}
