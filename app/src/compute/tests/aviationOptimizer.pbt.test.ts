import * as fc from "fast-check";

import { optimizeAviationDesign } from "../aviationOptimizer";
import { evaluatePoint, DEFAULT_SENSE_STATE } from "../srefFeasibility";
import { calculateSref } from "../srefSizing";
import { GA_TWIN_REQUEST } from "./optimizerRequest";

const { mission, requirements, baseline } = GA_TWIN_REQUEST;

type Result = ReturnType<typeof optimizeAviationDesign>;
type Candidate = Result["candidates"][number];

const beats = ({ metrics: a }: Candidate, { metrics: b }: Candidate) => {
  const gains = [
    b.mtowLb - a.mtowLb,
    b.requiredPowerHp - a.requiredPowerHp,
    b.fuelWeightLb - a.fuelWeightLb,
    a.ldMax - b.ldMax,
    b.wingspanFt - a.wingspanFt,
  ];
  return gains.every((d) => d >= -1e-9) && gains.some((d) => d > 1e-6);
};

/** Sizes the candidate on the wing sheet, without the optimizer's margins. */
function onWingSheet({ design, metrics }: Candidate) {
  const { curves } = calculateSref({
    atmosphere: {
      altitude_ft: mission.altitudeFt,
      service_ceiling_ft: mission.serviceCeilingFt,
    },
    requirements: {
      cl_max: metrics.clMax,
      stall_speed_kcas: requirements.stallSpeedKcas,
      vmax_knots: requirements.vmaxKnots,
      takeoff_run_ft: requirements.takeoffRunFt,
      rate_of_climb_fpm: requirements.rateOfClimbFpm,
      ceiling_rate_of_climb_fpm: requirements.ceilingRateOfClimbFpm,
    },
    aerodynamics: {
      cd0: metrics.cd0,
      aspect_ratio: design.aspectRatio,
      oswald_efficiency: metrics.oswaldEfficiency,
      induced_drag_factor_override: null,
      ld_max: metrics.ldMax,
      prop_efficiency_cruise: baseline.propEfficiencyCruise,
      prop_efficiency_climb: baseline.propEfficiencyClimb,
      prop_efficiency_takeoff: baseline.propEfficiencyTakeoff,
      // Lift-off at 1.1 times the stall speed.
      cl_takeoff: (2 * metrics.clMax) / 1.556 ** 2,
      takeoff_speed_knots: requirements.takeoffSpeedKnots,
      takeoff_gear_drag: baseline.takeoffGearDrag,
      rolling_friction: baseline.rollingFriction,
    },
    weights: {
      design_weight_lb: metrics.mtowLb,
      taxi_fraction: baseline.taxiFraction,
      climb_fraction: baseline.climbFraction,
      cruise_fraction: metrics.cruiseFraction,
      cruise_speed_knots: mission.cruiseSpeedKnots,
    },
    design_point: {
      wing_loading_lb_per_ft2: design.wingLoadingLbPerFt2,
      power_loading_lb_per_hp: 1 / design.powerToWeightHpPerLb,
      engine_count: mission.engineCount,
    },
  });
  const stallLimit =
    0.5 * 0.002378 * metrics.clMax * (requirements.stallSpeedKcas * 1.688) ** 2;
  return evaluatePoint(
    curves,
    stallLimit * (1 + 1e-6),
    DEFAULT_SENSE_STATE,
    design.wingLoadingLbPerFt2,
    1 / design.powerToWeightHpPerLb - 1e-6
  );
}

test("every search is repeatable, meets the wing sheet's limits and returns all unbeaten designs", () => {
  fc.assert(
    fc.property(
      fc.record({
        seed: fc.nat({ max: 100_000 }),
        evaluations: fc.integer({ min: 60, max: 100 }),
        aspectRatio: fc.integer({ min: 7, max: 10 }),
        varyAirfoil: fc.boolean(),
      }),
      ({ aspectRatio, ...options }) => {
        const request = {
          ...GA_TWIN_REQUEST,
          ...options,
          baseline: { ...baseline, aspectRatio },
        };
        const result = optimizeAviationDesign(request);
        expect(optimizeAviationDesign(request)).toEqual(result);

        const { candidates, pareto, refused, tried } = result;
        expect(candidates.length).toBeGreaterThan(0);
        expect(tried).toBe(options.evaluations);
        expect(
          Object.values(refused).reduce(
            (sum, count) => sum + count,
            result.feasibleCount
          )
        ).toBe(tried);

        for (const candidate of candidates) {
          expect(onWingSheet(candidate).violations).toEqual([]);
          // The search may move the current design by 40% either way.
          const reach = candidate.design.aspectRatio / aspectRatio;
          expect(reach).toBeGreaterThanOrEqual(0.6 - 1e-9);
          expect(reach).toBeLessThanOrEqual(1.4 + 1e-9);
          if (!options.varyAirfoil)
            expect(candidate.design.airfoil).toBe(baseline.airfoil);
        }

        const ids = (items: Candidate[]) => items.map(({ id }) => id).sort();
        expect(ids(pareto)).toEqual(
          ids(candidates.filter((c) => !candidates.some((o) => beats(o, c))))
        );
      }
    ),
    { numRuns: 10 }
  );
}, 60_000);
