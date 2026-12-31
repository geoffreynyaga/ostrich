import * as fc from "fast-check";

import { cruise } from "../cruise/cruiseCompute";
import { WORKBOOK_INPUTS as CRUISE } from "../cruise/tests/fixture";
import { landing, landingStallSpeedKcas } from "../landing/landingCompute";
import { WORKBOOK_INPUTS as LANDING } from "../landing/tests/fixture";
import { range } from "../range/rangeCompute";
import { ENGINEERING_INPUTS as RANGE } from "../range/tests/fixture";
import { takeoff } from "../takeOff/takeoffCompute";
import { WORKBOOK_INPUTS as TAKEOFF } from "../takeOff/tests/fixture";

const FPS = 1.688;
const FT2_PER_M2 = 10.7639;
const SEA_LEVEL_DENSITY = 0.002378;

// Bounds describe the test domain, from a light single to a turboprop twin.
const designs = fc
  .record({
    mtowLb: fc.integer({ min: 2000, max: 12500 }),
    wingLoading: fc.integer({ min: 14, max: 40 }),
    powerLoading: fc.integer({ min: 6, max: 14 }),
    clMax: fc.integer({ min: 14, max: 22 }),
    cdMin: fc.integer({ min: 20, max: 35 }),
    altitudeFt: fc.integer({ min: 0, max: 20000 }),
    engineCount: fc.integer({ min: 1, max: 4 }),
  })
  .map((d) => ({
    ...d,
    clMax: d.clMax / 10,
    cdMin: d.cdMin / 1000,
    wingAreaFt2: d.mtowLb / d.wingLoading,
    maxRatedPowerBhp: d.mtowLb / d.powerLoading,
  }));

type Design = typeof designs extends fc.Arbitrary<infer T> ? T : never;

const options = {
  numRuns: 200,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};

/** Drag of a parabolic polar in level flight, from first principles. */
function drag(
  weightLb: number,
  density: number,
  areaFt2: number,
  cdMin: number,
  k: number,
  speedKtas: number
) {
  const qS = 0.5 * density * (speedKtas * FPS) ** 2 * areaFt2;
  return qS * cdMin + (k * weightLb ** 2) / qS;
}

const cruiseOf = (d: Design, cruiseSpeedKtas = CRUISE.cruiseSpeedKtas) =>
  cruise({
    ...CRUISE,
    mtowLb: d.mtowLb,
    wingAreaFt2: d.wingAreaFt2,
    cdMin: d.cdMin,
    clMax: d.clMax,
    clAtMinimumDrag: 0,
    maxRatedPowerBhp: d.maxRatedPowerBhp,
    cruiseAltitudeFt: d.altitudeFt,
    cruiseSpeedKtas,
  });

test("the cruise envelope runs from the stall to where power runs out", () => {
  fc.assert(
    fc.property(designs, (d) => {
      const result = cruiseOf(d);
      const thrustPower =
        550 *
        CRUISE.propEfficiencyCruise *
        CRUISE.cruisePowerFraction *
        d.maxRatedPowerBhp;
      const excess = (ktas: number) =>
        thrustPower -
        drag(
          d.mtowLb,
          result.density,
          d.wingAreaFt2,
          d.cdMin,
          CRUISE.inducedDragFactor,
          ktas
        ) *
          ktas *
          FPS;
      const stallKtas =
        Math.sqrt(
          (2 * d.mtowLb) / (result.density * d.wingAreaFt2 * d.clMax)
        ) / FPS;

      if (!result.polar.length) {
        for (let ktas = stallKtas; ktas < 400; ktas += 2)
          expect(excess(ktas) / thrustPower).toBeLessThan(0.01);
        return;
      }
      const top = result.polar.at(-1)!.speedKtas;
      expect(result.polar[0].speedKtas).toBeCloseTo(stallKtas, 6);
      expect(excess(top) / thrustPower).toBeCloseTo(0, 6);
      expect(excess(top * 1.01)).toBeLessThan(0);
      for (const point of result.polar)
        expect(
          (point.thrustAvailableLbf * point.speedKtas * FPS) / thrustPower
        ).toBeCloseTo(1, 9);
      expect(cruiseOf(d, top * 0.99).cruiseConditionSupported).toBe(true);
      expect(cruiseOf(d, top * 1.01).cruiseConditionSupported).toBe(false);
      expect(
        cruiseOf({ ...d, maxRatedPowerBhp: d.maxRatedPowerBhp / 20 }).polar
      ).toEqual([]);
    }),
    options
  );
});

test("range and endurance equal the fuel burned step by step", () => {
  fc.assert(
    fc.property(
      designs,
      fc.integer({ min: 70, max: 97 }),
      fc.integer({ min: 20, max: 95 }),
      (d, cruisePercent, speedPercent) => {
        const envelope = cruiseOf(d);
        fc.pre(envelope.polar.length > 0);
        const low = Math.max(
          envelope.simpleLimits.minKtas,
          envelope.polar[0].speedKtas
        );
        const speedKtas =
          low + ((envelope.simpleLimits.maxKtas - low) * speedPercent) / 100;
        const inputs = {
          ...RANGE,
          mtowLb: d.mtowLb,
          wingAreaFt2: d.wingAreaFt2,
          cdMin: d.cdMin,
          clMax: d.clMax,
          maxRatedPowerBhp: d.maxRatedPowerBhp,
          cruiseAltitudeFt: d.altitudeFt,
          cruiseSpeedKtas: speedKtas,
          cruiseFraction: cruisePercent / 100,
        };
        const result = range(inputs);

        // Hours = fuel over (SFC × power required), summed over the burn.
        const steps = 400;
        const start = d.mtowLb * inputs.taxiFraction * inputs.climbFraction;
        const step = (start * (1 - inputs.cruiseFraction)) / steps;
        let hours = 0;
        for (let i = 0; i < steps; i += 1) {
          const force = drag(
            start - (i + 0.5) * step,
            result.density,
            d.wingAreaFt2,
            d.cdMin,
            inputs.inducedDragFactor,
            speedKtas
          );
          const bhp =
            (force * speedKtas * FPS) / (550 * inputs.propEfficiencyCruise);
          hours += step / (inputs.cruiseSfc * bhp);
        }
        expect(result.enduranceHours / hours).toBeCloseTo(1, 4);
        expect(
          result.ranges.speedAndAltitude.nm / (hours * speedKtas)
        ).toBeCloseTo(1, 3);
        for (const { nm } of Object.values(result.ranges))
          expect(nm).toBeLessThanOrEqual(
            result.ranges.bestLiftToDrag.nm * (1 + 1e-9)
          );

        const faster = range({
          ...inputs,
          maxRatedPowerBhp: d.maxRatedPowerBhp * 1.2,
        });
        expect(faster.rangeBySpeed.at(-1)!.speedKtas).toBeGreaterThan(
          result.rangeBySpeed.at(-1)!.speedKtas
        );
      }
    ),
    options
  );
});

test("less power never shortens the takeoff run, and too little gives no distance", () => {
  fc.assert(
    fc.property(designs, fc.integer({ min: 10, max: 90 }), (d, percent) => {
      const stallSpeedKcas =
        Math.sqrt(
          (2 * d.mtowLb) / (SEA_LEVEL_DENSITY * d.wingAreaFt2 * d.clMax)
        ) / FPS;
      const at = (maxRatedPowerBhp: number) =>
        takeoff({
          ...TAKEOFF,
          mtowLb: d.mtowLb,
          wingAreaM2: d.wingAreaFt2 / FT2_PER_M2,
          clMax: d.clMax,
          cdMin: d.cdMin,
          rollingCl: 0.4,
          engineCount: d.engineCount,
          stallSpeedKcas,
          cruiseSpeedKcas: stallSpeedKcas * 2.3,
          maxSpeedKcas: stallSpeedKcas * 2.8,
          maxRatedPowerBhp,
        });
      const strong = at(d.maxRatedPowerBhp);
      const weak = at((d.maxRatedPowerBhp * percent) / 100);

      if (weak.reachesLiftOff) {
        expect(strong.reachesLiftOff).toBe(true);
        expect(weak.groundRunIntegratedFt).toBeGreaterThan(
          strong.groundRunIntegratedFt
        );
        const last = weak.groundRun.at(-1)!;
        expect(last.speedFps).toBeGreaterThanOrEqual(
          weak.liftOffSpeedFps * (1 - 1e-9)
        );
        expect(weak.totalDistanceFt).toBeGreaterThan(
          weak.groundRunIntegratedFt
        );
      } else {
        expect(weak.groundRunIntegratedFt).toBeNaN();
        expect(weak.totalDistanceFt).toBeNaN();
      }
      expect(at(d.maxRatedPowerBhp / 100).totalDistanceFt).toBeNaN();
    }),
    options
  );
});

test("the landing roll absorbs the touchdown energy", () => {
  fc.assert(
    fc.property(
      designs,
      fc.integer({ min: 15, max: 40 }),
      fc.integer({ min: 1, max: 40 }),
      (d, frictionPercent, fuelPercent) => {
        const weight = d.mtowLb * (1 - fuelPercent / 100);
        const stallKcas =
          Math.sqrt(
            (2 * weight) / (SEA_LEVEL_DENSITY * d.wingAreaFt2 * d.clMax)
          ) / FPS;
        expect(
          landingStallSpeedKcas(weight, d.wingAreaFt2, d.clMax)
        ).toBeCloseTo(stallKcas, 6);
        const at = (brakingFriction: number) =>
          landing({
            ...LANDING,
            mtowLb: d.mtowLb,
            fuelFraction: fuelPercent / 100,
            wingAreaFt2: d.wingAreaFt2,
            clMaxLanding: d.clMax,
            landingLiftCoefficient: 0.4,
            stallSpeedLandingKcas: stallKcas,
            maxRatedPowerBhp: d.maxRatedPowerBhp,
            idlePowerBhp: null,
            idlePropEfficiency: null,
            brakingFriction,
          });
        const friction = frictionPercent / 100;
        const result = at(friction);
        const { brakingUsed, liftLbf, dragLbf } = result;
        const stoppingForce =
          friction * (weight - liftLbf) + dragLbf - brakingUsed.thrustLbf;
        const touchdownFps =
          result.speeds.find(({ key }) => key === "touchdown")!.kcas * FPS;
        expect(
          (stoppingForce * brakingUsed.distanceFt) /
            ((weight * touchdownFps ** 2) / (2 * 32.174))
        ).toBeCloseTo(1, 2);
        expect(at(friction + 0.05).groundRollFt).toBeLessThan(
          result.groundRollFt
        );
      }
    ),
    options
  );
});
