import { aileronSpan, boomBands, boomGapM } from "../model/aileronSpan";
import { boomPairs } from "../model/boom";
import { geometryOf } from "../model/designFields";
import {
  equipment,
  ROTOR_GAP,
  setupId,
  type Part,
} from "../model/equipment";
import {
  evaluate,
  type Evaluation,
  type EvaluationResult,
} from "../model/evaluate";
import { clashes, pointMass } from "../model/packaging";
import { missionConflicts, openSteps } from "../model/requirements";
import { COMPASS_GAP_M, nearestTo } from "../model/resting";
import { readRibs, ribSets } from "../model/ribs";
import { clearancesExport, rotorWarnings } from "../model/rotorClearance";
import { startsOf, roughMasses, type Starts } from "../model/starts";
import type { Draft } from "../model/study";
import {
  boomsExport,
  conflictsExport,
  notModelled,
  ribsExport,
  sparExport,
} from "../model/studyExport";
import { MM_PER_M } from "../model/tube";
import { controlSurfaces } from "../model/controlSurfaces";
import { frontWingOf } from "../model/designFields";
import { partsOn } from "../model/hover";
import {
  RULES_SCHEMA_VERSION,
  type RuleDefinition,
  type RuleEvaluation,
  type RulesDocument,
} from "./types";

export interface RulesAdapterInput {
  draft: Draft;
  starts?: Starts;
  evaluation?: EvaluationResult;
}

/**
 * Adapter contract between non-3D handoff/reporting and engineering rule
 * calculations. The engineering owner can register a provider with updated
 * calculations without changing handoff packaging, UI, or MCP code.
 */
export interface EngineeringRulesProvider {
  readonly id: string;
  readonly version: number;
  describeRules(): RuleDefinition[];
  evaluateRules(input: RulesAdapterInput): {
    evaluations: RuleEvaluation[];
    notModelled: string[];
  };
}

const DEFAULT_RULE_DEFINITIONS: RuleDefinition[] = [
  {
    id: "gps-compass-separation",
    title: "GPS and compass separation from high-current parts",
    category: "clearance",
    severity: "error",
    requiredGapMm: COMPASS_GAP_M * MM_PER_M,
    source: "ArduPilot compass separation guidance (resting.ts / packaging.ts)",
    implemented: true,
    description:
      "Keep the GPS/compass at least 100 mm from the battery, ESCs, motors, and power distribution hardware.",
  },
  {
    id: "boom-support-ribs",
    title: "Paired support ribs around motor and tail booms",
    category: "structure",
    severity: "warning",
    requiredGapMm: null,
    source: "Ostrich wing rib layout (ribs.ts / studyExport.ts)",
    implemented: true,
    description:
      "When ribs and booms are fitted, paired ribs should bracket each boom joint along the wing span.",
  },
  {
    id: "equipment-packaging-clashes",
    title: "Equipment containment, overlaps, and airframe clearances",
    category: "clearance",
    severity: "error",
    requiredGapMm: 0,
    source: "Ostrich packaging and propeller checks (packaging.ts / wingClashes.ts / propellerClearance.ts)",
    implemented: true,
    description:
      "Confirmed equipment boxes must stay inside the body or wing outer envelope without overlapping other parts, spars, booms, or swept propeller discs.",
  },
  {
    id: "lift-rotor-clearance",
    title: "Lift rotor clearance to airframe and control surfaces",
    category: "clearance",
    severity: "warning",
    requiredGapMm: null,
    source: "Ostrich rotor clearance checks (rotorClearance.ts / aileronSpan.ts)",
    implemented: true,
    description:
      "Level lift propeller discs should maintain recommended clearance to the wing, body, tailplane, and aileron/elevon span.",
  },
  {
    id: "structural-tube-intersections",
    title: "Spar and boom tube intersections",
    category: "structure",
    severity: "error",
    requiredGapMm: 0,
    source: "Ostrich structural tube check (studyExport.ts)",
    implemented: true,
    description:
      "Wing spars and lift or tail booms must not intersect inside the wing.",
  },
  {
    id: "mission-and-engineering-evidence",
    title: "Mission, energy, balance, propulsion, and gear evidence",
    category: "energy",
    severity: "error",
    requiredGapMm: null,
    source: "Ostrich flight and assembly evaluation (evaluate.ts)",
    implemented: true,
    description:
      "Every applicable engineering check from evaluate() must be met; unchecked items stay unknown rather than passing.",
  },
  {
    id: "joint-skin-intersection",
    title: "Joint-specific skin thickness and wall intersection",
    category: "structure",
    severity: "warning",
    requiredGapMm: null,
    source: "Engineering owner (not yet implemented in core model)",
    implemented: false,
    description:
      "Verifies internal parts, mounts, and wing-to-body joints against physical skin thickness and structural wall allowances.",
  },
  {
    id: "service-removal-path",
    title: "Battery and payload service removal path",
    category: "serviceability",
    severity: "warning",
    requiredGapMm: null,
    source: "Engineering owner (not yet implemented in core model)",
    implemented: false,
    description:
      "Checks that the battery and payload can be inserted and removed through an access opening without fouling structure or wiring.",
  },
  {
    id: "camera-field-of-view",
    title: "Camera field-of-view and optical window clearance",
    category: "payload",
    severity: "warning",
    requiredGapMm: null,
    source: "Engineering owner (not yet implemented in core model)",
    implemented: false,
    description:
      "Checks that the payload lens field of view is unobstructed by the airframe, propellers, or landing gear.",
  },
];

function mapFindingStatus(
  finding: "met" | "warning" | "not-met" | "not-checked"
): RuleEvaluation["status"] {
  if (finding === "met") return "pass";
  if (finding === "warning") return "warning";
  if (finding === "not-met") return "fail";
  return "unknown";
}

function mapEvidenceCategory(id: string): RuleEvaluation["category"] {
  if (id.includes("cg") || id.includes("balance")) return "balance";
  if (id.includes("lift") || id.includes("motor") || id.includes("prop") || id.includes("vertical"))
    return "propulsion";
  if (id.includes("payload")) return "payload";
  if (id.includes("control") || id.includes("trim")) return "control";
  if (id.includes("structure")) return "structure";
  if (id.includes("packaging") || id.includes("gear") || id.includes("tank"))
    return "clearance";
  return "energy";
}

function evaluateGpsSeparation(known: Part[]): RuleEvaluation[] {
  const gps = known.find(({ kind }) => kind === "gps");
  const requiredGapMm = COMPASS_GAP_M * MM_PER_M;
  const source =
    "ArduPilot compass separation guidance (resting.ts / packaging.ts)";

  if (!gps) {
    return [
      {
        ruleId: "gps-compass-separation",
        title: "GPS and compass separation from high-current parts",
        category: "clearance",
        status: "unknown",
        severity: "info",
        parts: [],
        actualGapMm: null,
        requiredGapMm,
        message:
          "GPS position is not confirmed yet, so compass separation cannot be checked.",
        source,
      },
    ];
  }

  const hits: RuleEvaluation[] = [];
  let closestGapMm: number | null = null;
  let closestPartName: string | null = null;

  for (const power of known) {
    const near = nearestTo(gps, [power]);
    if (!near) continue;
    const gapMm = Math.round(near.apart * MM_PER_M * 10) / 10;
    if (closestGapMm === null || gapMm < closestGapMm) {
      closestGapMm = gapMm;
      closestPartName = power.name;
    }
    if (near.apart < COMPASS_GAP_M - 1e-6) {
      hits.push({
        ruleId: "gps-compass-separation",
        title: "GPS and compass separation from high-current parts",
        category: "clearance",
        status: "fail",
        severity: "error",
        parts: [gps.id, power.id],
        actualGapMm: gapMm,
        requiredGapMm,
        message: `${gps.name} is ${gapMm.toFixed(1)} mm from ${power.name}; keep at least ${requiredGapMm} mm apart.`,
        source,
      });
    }
  }

  if (hits.length > 0) return hits;

  return [
    {
      ruleId: "gps-compass-separation",
      title: "GPS and compass separation from high-current parts",
      category: "clearance",
      status: closestGapMm === null ? "unknown" : "pass",
      severity: "info",
      parts: closestPartName ? [gps.id] : [gps.id],
      actualGapMm: closestGapMm,
      requiredGapMm,
      message:
        closestGapMm === null
          ? "No confirmed high-current parts were present to measure against the GPS."
          : `${gps.name} clears ${closestPartName} by ${closestGapMm.toFixed(1)} mm (at least ${requiredGapMm} mm required).`,
      source,
    },
  ];
}

function evaluateBoomSupportRibs(
  preview: Draft,
  geometry: ReturnType<typeof geometryOf>,
  parts: Part[]
): RuleEvaluation {
  const source = "Ostrich wing rib layout (ribs.ts / studyExport.ts)";
  const pairs = boomPairs(parts, geometry.booms);

  if (pairs.length === 0) {
    return {
      ruleId: "boom-support-ribs",
      title: "Paired support ribs around motor and tail booms",
      category: "structure",
      status: "pass",
      severity: "info",
      parts: [],
      actualGapMm: null,
      requiredGapMm: null,
      message: "This layout has no lift or tail booms requiring paired support ribs.",
      source,
    };
  }

  const reading = readRibs(preview);
  if (!geometry.wing || geometry.thickness === null || reading.status !== "ok") {
    return {
      ruleId: "boom-support-ribs",
      title: "Paired support ribs around motor and tail booms",
      category: "structure",
      status: "unknown",
      severity: "warning",
      parts: pairs.flatMap(([front, rear]) => [front.id, rear.id]),
      actualGapMm: null,
      requiredGapMm: null,
      message:
        "Booms are present, but wing rib settings are not confirmed so paired boom support ribs cannot be verified.",
      source,
    };
  }

  const controls = controlSurfaces(preview, geometry, parts);
  const [main] = ribSets(preview, geometry, parts, reading.ribs, controls);
  const exported = main
    ? ribsExport(
        preview,
        main,
        geometry.thickness,
        parts,
        reading.ribs,
        geometry.booms
      )
    : null;

  if (!exported) {
    return {
      ruleId: "boom-support-ribs",
      title: "Paired support ribs around motor and tail booms",
      category: "structure",
      status: "unknown",
      severity: "warning",
      parts: pairs.flatMap(([front, rear]) => [front.id, rear.id]),
      actualGapMm: null,
      requiredGapMm: null,
      message: "Wing rib placement did not resolve for this boom layout.",
      source,
    };
  }

  const uniqueBoomStations = new Set(
    pairs.map(([front]) => Math.round(Math.abs(front.point[1]) * MM_PER_M))
  ).size;
  const expectedRibsPerSide = uniqueBoomStations * 2;
  const actualRibsPerSide = exported.boomRibIndexes.length;

  return {
    ruleId: "boom-support-ribs",
    title: "Paired support ribs around motor and tail booms",
    category: "structure",
    status: actualRibsPerSide >= expectedRibsPerSide ? "pass" : "warning",
    severity: actualRibsPerSide >= expectedRibsPerSide ? "info" : "warning",
    parts: pairs.flatMap(([front, rear]) => [front.id, rear.id]),
    actualGapMm: null,
    requiredGapMm: null,
    message:
      actualRibsPerSide >= expectedRibsPerSide
        ? `${actualRibsPerSide} support ribs per side bracket ${uniqueBoomStations} boom station(s).`
        : `Expected ${expectedRibsPerSide} paired support ribs per side around booms, found ${actualRibsPerSide}.`,
    source,
  };
}

function evaluateRotorAndAileronClearances(
  draft: Draft,
  geometry: ReturnType<typeof geometryOf>,
  parts: Part[]
): RuleEvaluation[] {
  const source = "Ostrich rotor clearance checks (rotorClearance.ts / aileronSpan.ts)";
  const warnings = rotorWarnings(geometry, parts, draft);
  const clearances = clearancesExport(geometry, parts);
  const results: RuleEvaluation[] = [];

  for (const warning of warnings) {
    results.push({
      ruleId: "lift-rotor-clearance",
      title: "Lift rotor clearance to airframe and control surfaces",
      category: "clearance",
      status: "warning",
      severity: "warning",
      parts: [warning.parts],
      actualGapMm: null,
      requiredGapMm: null,
      message: `${warning.parts}: ${warning.problem}.`,
      source,
    });
  }

  if (geometry.wing && boomBands(parts, geometry.booms).length > 0) {
    const half = geometry.wing.stations.at(-1)!.y;
    const [inner, outer] = aileronSpan(draft, geometry, parts).map(
      (pct) => (pct * half) / 100
    );
    const targetGapMm = Math.round(boomGapM(draft) * MM_PER_M * 10) / 10;
    for (const { side, span: [lo, hi] } of boomBands(parts, geometry.booms)) {
      const gapMm = Math.round(Math.max(inner - hi, lo - outer) * MM_PER_M * 10) / 10;
      if (gapMm >= targetGapMm) {
        results.push({
          ruleId: "lift-rotor-clearance",
          title: "Boom fitting clearance to aileron or elevon",
          category: "clearance",
          status: "pass",
          severity: "info",
          parts: [`${side} boom fitting`],
          actualGapMm: gapMm,
          requiredGapMm: targetGapMm,
          message: `${side} boom fitting clears the aileron/elevon by ${gapMm.toFixed(1)} mm (${targetGapMm.toFixed(1)} mm required).`,
          source,
        });
      }
    }
  }

  if (clearances?.liftPropeller && warnings.length === 0) {
    const { wing, body, tail } = clearances.liftPropeller;
    const values = [wing, body, tail].filter(
      (value): value is number => typeof value === "number" && Number.isFinite(value)
    );
    const minGapMm = values.length
      ? Math.round(Math.min(...values) * 10) / 10
      : null;
    const firstLift = parts.find((part) => part.kind === "lift");
    const propDiameterMm =
      firstLift?.propDiameterMm ?? firstLift?.estimate?.propDiameterMm ?? null;
    const requiredGapMm =
      propDiameterMm !== null
        ? Math.round((propDiameterMm / 2) * ROTOR_GAP * 10) / 10
        : null;
    results.push({
      ruleId: "lift-rotor-clearance",
      title: "Lift rotor clearance to airframe",
      category: "clearance",
      status: "pass",
      severity: "info",
      parts: parts.filter((part) => part.kind === "lift").map((part) => part.id),
      actualGapMm: minGapMm,
      requiredGapMm,
      message:
        minGapMm !== null
          ? `Minimum projected lift propeller clearance is ${minGapMm.toFixed(1)} mm.`
          : "Projected lift propeller clearances passed.",
      source,
    });
  }

  return results;
}

/**
 * Default adapter that delegates every engineering calculation to Ostrich's
 * existing model functions and reports unmodelled checks explicitly as unknown.
 */
export const defaultEngineeringRulesProvider: EngineeringRulesProvider = {
  id: "ostrich-core-adapter",
  version: 1,
  describeRules() {
    return DEFAULT_RULE_DEFINITIONS;
  },
  evaluateRules({ draft, starts: providedStarts, evaluation: providedEval }) {
    const starts = providedStarts ?? startsOf(draft);
    const result = providedEval ?? evaluate(draft);
    const ok: Evaluation | null = result.status === "ok" ? result : null;
    const geometry = geometryOf(draft);
    const previewGeometry = geometryOf(starts.preview);
    const rough = roughMasses(starts);
    const parts = equipment(draft, geometry, ok, false, starts.preview, rough);
    const previewParts = equipment(
      draft,
      previewGeometry,
      ok,
      false,
      starts.preview,
      rough
    );
    const known = parts.filter(
      (part) => !part.invalid && !part.provisional && part.sizeMm && !pointMass(part)
    );

    const evaluations: RuleEvaluation[] = [];

    // 1. Mission conflicts & unresolved entries
    for (const conflict of missionConflicts(draft)) {
      evaluations.push({
        ruleId: "mission-and-engineering-evidence",
        title: `Mission conflict on ${conflict.step}`,
        category: "mission",
        status: "fail",
        severity: "error",
        parts: [],
        actualGapMm: null,
        requiredGapMm: null,
        message: conflict.message,
        source: "Ostrich mission checks (requirements.ts)",
      });
    }

    // 2. GPS/compass 100 mm separation rule
    evaluations.push(...evaluateGpsSeparation(known));

    // 3. Paired support ribs around booms
    evaluations.push(
      evaluateBoomSupportRibs(starts.preview, previewGeometry, previewParts)
    );

    // 4. Packaging clashes (excluding GPS duplicates already reported with exact gap)
    const packagingClashes = clashes(draft, geometry, parts).filter(
      (clash) => !clash.message.includes("Keep at least")
    );
    if (packagingClashes.length > 0) {
      for (const clash of packagingClashes) {
        evaluations.push({
          ruleId: "equipment-packaging-clashes",
          title: "Equipment containment, overlaps, and airframe clearances",
          category: "clearance",
          status: "fail",
          severity: "error",
          parts: clash.ids,
          actualGapMm: 0,
          requiredGapMm: 0,
          message: clash.message,
          source: "Ostrich packaging checks (packaging.ts / wingClashes.ts / propellerClearance.ts)",
        });
      }
    } else if (draft.choices.equipmentSetup === setupId(draft) && known.length > 0) {
      evaluations.push({
        ruleId: "equipment-packaging-clashes",
        title: "Equipment containment, overlaps, and airframe clearances",
        category: "clearance",
        status: "pass",
        severity: "info",
        parts: known.map((part) => part.id),
        actualGapMm: null,
        requiredGapMm: 0,
        message:
          "No outer-envelope containment clashes or box overlaps found across confirmed equipment.",
        source: "Ostrich packaging checks (packaging.ts)",
      });
    } else {
      evaluations.push({
        ruleId: "equipment-packaging-clashes",
        title: "Equipment containment, overlaps, and airframe clearances",
        category: "clearance",
        status: "unknown",
        severity: "warning",
        parts: [],
        actualGapMm: null,
        requiredGapMm: 0,
        message:
          "Equipment positions and setup are not fully confirmed, so packaging clearance checks are incomplete.",
        source: "Ostrich packaging checks (packaging.ts)",
      });
    }

    // 5. Structural tube intersections (spar vs booms)
    if (previewGeometry.wing && previewGeometry.thickness !== null) {
      const front = frontWingOf(previewGeometry);
      const spar = sparExport(
        starts.preview,
        previewGeometry.wing,
        previewGeometry.thickness
      );
      const frontSpar = front
        ? sparExport(starts.preview, front, previewGeometry.thickness)
        : null;
      const booms = boomsExport(
        starts.preview,
        previewGeometry.wing,
        previewGeometry.body,
        previewGeometry.thickness,
        previewParts,
        front,
        previewGeometry.booms
      );
      const tubeHits = [
        ...conflictsExport(spar, booms),
        ...conflictsExport(
          frontSpar,
          front ? boomsExport(starts.preview, front, previewGeometry.body, previewGeometry.thickness, partsOn(front, previewParts), undefined, previewGeometry.booms) : []
        ),
      ];
      for (const hit of tubeHits) {
        evaluations.push({
          ruleId: "structural-tube-intersections",
          title: "Spar and boom tube intersections",
          category: "structure",
          status: "fail",
          severity: "error",
          parts: [...hit.between],
          actualGapMm: 0,
          requiredGapMm: 0,
          message: `Structural intersection between ${hit.between.join(" and ")} at (${hit.at.map((n) => (n * MM_PER_M).toFixed(1)).join(", ")}) mm.`,
          source: "Ostrich structural tube check (studyExport.ts)",
        });
      }
    }

    // 6. Rotor & boom-to-aileron clearances
    evaluations.push(
      ...evaluateRotorAndAileronClearances(draft, previewGeometry, previewParts)
    );

    // 7. Engineering evidence from evaluate()
    if (result.status === "ok") {
      for (const item of result.evidence) {
        const status = mapFindingStatus(item.finding);
        let severity: RuleEvaluation["severity"] = "info";
        if (status === "fail") severity = "error";
        else if (status === "warning" || status === "unknown")
          severity = "warning";
        evaluations.push({
          ruleId: `evidence.${item.id}`,
          title: item.label,
          category: mapEvidenceCategory(item.id),
          status,
          severity,
          parts: [],
          actualGapMm: null,
          requiredGapMm: null,
          message: item.detail,
          source: "Ostrich evaluation evidence (evaluate.ts)",
        });
      }
    } else {
      const openCount = openSteps(draft).size;
      let message = `Flight evaluation waits on ${openCount} open step(s).`;
      if (result.status === "failed") message = result.message;
      else if (result.status === "not-converged")
        message = `Mass iteration did not converge after ${result.rounds} rounds.`;
      evaluations.push({
        ruleId: "mission-and-engineering-evidence",
        title: "Flight and mass closure",
        category: "energy",
        status: result.status === "failed" ? "fail" : "unknown",
        severity: result.status === "failed" ? "error" : "warning",
        parts: [],
        actualGapMm: null,
        requiredGapMm: null,
        message,
        source: "Ostrich evaluation evidence (evaluate.ts)",
      });
    }

    // 8. Explicitly unmodelled rules — always surfaced as unknown, never pass
    const unimplemented: RuleEvaluation[] = [
      {
        ruleId: "joint-skin-intersection",
        title: "Joint-specific skin thickness and wall intersection",
        category: "structure",
        status: "unknown",
        severity: "warning",
        parts: known.map((part) => part.id),
        actualGapMm: null,
        requiredGapMm: null,
        message:
          "Not modelled yet: outer-envelope checks do not account for physical skin thickness, joints, or structural walls. Inspect visually in Fuselage and Equipment.",
        source: "Engineering owner (not yet implemented in core model)",
      },
      {
        ruleId: "service-removal-path",
        title: "Battery and payload service removal path",
        category: "serviceability",
        status: "unknown",
        severity: "warning",
        parts: known
          .filter((part) => part.kind === "battery" || part.group === "Payload")
          .map((part) => part.id),
        actualGapMm: null,
        requiredGapMm: null,
        message:
          "Not modelled yet: hatches, battery extraction travel, and service access paths require engineering and visual review.",
        source: "Engineering owner (not yet implemented in core model)",
      },
      {
        ruleId: "camera-field-of-view",
        title: "Camera field-of-view and optical window clearance",
        category: "payload",
        status: "unknown",
        severity: "warning",
        parts: known
          .filter((part) => part.group === "Payload")
          .map((part) => part.id),
        actualGapMm: null,
        requiredGapMm: null,
        message:
          "Not modelled yet: camera field of view, lens opening, and propeller/gear obstruction checks are not computed.",
        source: "Engineering owner (not yet implemented in core model)",
      },
    ];
    evaluations.push(...unimplemented);

    return {
      evaluations,
      notModelled: notModelled(parts),
    };
  },
};

let activeProvider: EngineeringRulesProvider = defaultEngineeringRulesProvider;

/** Registers a custom engineering rules provider (for engineering owner integration). */
export function setEngineeringRulesProvider(
  provider: EngineeringRulesProvider | null
): void {
  activeProvider = provider ?? defaultEngineeringRulesProvider;
}

export function getEngineeringRulesProvider(): EngineeringRulesProvider {
  return activeProvider;
}

/** Builds the versioned `rules.json` document via the active engineering adapter. */
export function buildRulesDocument(
  input: RulesAdapterInput,
  now = new Date()
): RulesDocument {
  const provider = getEngineeringRulesProvider();
  const definitions = provider.describeRules();
  const { evaluations, notModelled: gaps } = provider.evaluateRules(input);

  const summary = {
    pass: evaluations.filter((item) => item.status === "pass").length,
    warning: evaluations.filter((item) => item.status === "warning").length,
    fail: evaluations.filter((item) => item.status === "fail").length,
    unknown: evaluations.filter((item) => item.status === "unknown").length,
    total: evaluations.length,
  };

  return {
    format: "ostrich-rules",
    version: RULES_SCHEMA_VERSION,
    provider: {
      id: provider.id,
      version: provider.version,
    },
    generatedAt: now.toISOString(),
    summary,
    definitions,
    evaluations,
    notModelled: gaps,
  };
}
