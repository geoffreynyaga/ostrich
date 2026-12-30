/**
 * In-process calculation client: runs all sizing/cost engines and serves all
 * static reference catalogues directly in TypeScript so both the web app and
 * Tauri desktop shell compute locally.
 */

import { propellerCatalog } from "../data/propellerCatalog";
import { sectionAnalysisSchema } from "./neuralfoil";
import { aerodynamicsLabRequestSchema } from "./aerodynamicsLab";
import { analyzeAerodynamicsLab } from "../compute/aerodynamicsLab";
import { analyzeFlightStability } from "../compute/flightStability";
import { liftingLine } from "../compute/wingAerodynamics";
import { bladeElements } from "../compute/propulsion";
import { calculateCosts } from "../compute/costAnalysis";
import { calculateMtowSizing } from "../compute/mtowSizing";
import { analyzeAviationSensitivity } from "../compute/sensitivity";
import { calculateSref } from "../compute/srefSizing";
import { calculateUasSizing } from "../compute/uasSizing";
import { AERO_CLASSES } from "../data/aeroClasses";
import { AIRCRAFT_TYPE_CATALOG } from "../data/aircraftTypes";
import { getAirfoil, listAirfoils } from "../data/airfoils";
import { RUDDER_REFERENCE_CATALOG } from "../data/rudderReferences";
import { ENGINE_CATALOG } from "../data/srefEngines";
import { STALL_LIMITS } from "../data/stallLimits";
import type { CalculationClient } from "./client";

export const localCalculationClient: CalculationClient = {
  sectionAnalysis: async (input) => {
    const validated = sectionAnalysisSchema.parse(input);
    const { evaluateSection } = await import("../compute/neuralfoil");
    return evaluateSection(validated);
  },
  aerodynamicsLab: async (request) => {
    const validated = aerodynamicsLabRequestSchema.parse(request);
    return analyzeAerodynamicsLab(validated);
  },
  flightStability: async (request) => analyzeFlightStability(request),
  liftingLine: async (request) => liftingLine(request),
  bladeElements: async (...args) => bladeElements(...args),
  srefSizing: async (request) => calculateSref(request),
  optimizeAviationDesign: async (request) => {
    const { optimizeAviationDesign } = await import(
      "../compute/aviationOptimizer"
    );
    return optimizeAviationDesign(request);
  },
  propellers: propellerCatalog,
  srefEngines: async () => [...ENGINE_CATALOG],
  costAnalysis: async (request) => calculateCosts(request),
  mtowSizing: async (request) => calculateMtowSizing(request),
  aviationSensitivity: async (request) => analyzeAviationSensitivity(request),
  uasSizing: async (request) => calculateUasSizing(request),
  airfoilCatalog: async () => listAirfoils(),
  aircraftTypes: async () => [...AIRCRAFT_TYPE_CATALOG],
  aeroClasses: async () => [...AERO_CLASSES],
  stallLimits: async () => [...STALL_LIMITS],
  rudderReferences: async () => RUDDER_REFERENCE_CATALOG,
  airfoil: async (designation) => getAirfoil(designation),
};
