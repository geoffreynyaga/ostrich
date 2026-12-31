import type { AviationOptimizerRequest } from "../../api/aviationOptimizer";
import { calculateMtowSizing } from "../mtowSizing";

/** What the Takeoff weight sheet confirms for the mission below. */
const SIZED = calculateMtowSizing({
  aircraft_type: "GA_Twin",
  altitude: 10000,
  pax: 4,
  crew: 2,
  range: 1200,
  propellerEfficiency: 0.8,
  ldMax: Math.sqrt((Math.PI * 0.76 * 7.8) / 0.0252) / 2,
  aspectRatio: 7.8,
  xAxisLimits: [3000, 6000],
});

export const GA_TWIN_REQUEST: AviationOptimizerRequest = {
  mission: {
    aircraftType: "GA_Twin",
    pax: 4,
    crew: 2,
    payloadLb: 0,
    rangeKm: 1200,
    altitudeFt: 10000,
    serviceCeilingFt: 18000,
    cruiseSpeedKnots: 140,
    engineCount: 2,
  },
  requirements: {
    stallSpeedKcas: 61,
    vmaxKnots: 170,
    takeoffRunFt: 1500,
    takeoffSpeedKnots: 67.1,
    rateOfClimbFpm: 1600,
    ceilingRateOfClimbFpm: 100,
  },
  baseline: {
    mtowLb: SIZED.raymerIntersect![0],
    emptyWeightFraction: SIZED.emptyWeightFraction!.raymer,
    fuelFraction: SIZED.fuelFraction!.raymer,
    wingLoadingLbPerFt2: 22.0,
    aspectRatio: 7.8,
    taperRatio: 0.45,
    sweepQuarterChordDeg: 0,
    powerToWeightHpPerLb: 1 / 10.0,
    airfoil: "2412",
    clMax: 1.8,
    cd0: 0.0252,
    oswaldEfficiency: 0.76,
    propEfficiencyCruise: 0.8,
    propEfficiencyClimb: 0.7,
    propEfficiencyTakeoff: 0.58,
    takeoffGearDrag: 0.005,
    rollingFriction: 0.04,
    taxiFraction: 0.98,
    climbFraction: 0.97,
  },
  airfoilCandidates: ["2412", "4412", "23012", "2415", "0012"],
  evaluations: 80,
  seed: 42,
};
