/** Performance targets entered on Wing area, which the optimizer also meets. */
export interface PerformanceTargets {
  serviceCeiling: number;
  takeoffRun: number;
  rateOfClimb: number;
  ceilingRoc: number;
  takeoffSpeed: number;
}

export const PERFORMANCE_TARGETS_KEY = "kenya-one:sref:private:v1";

export const PERFORMANCE_TARGET_DEFAULTS: PerformanceTargets = {
  serviceCeiling: 18000,
  takeoffRun: 1500,
  rateOfClimb: 1600,
  ceilingRoc: 100,
  takeoffSpeed: 67.11577841941003,
};
