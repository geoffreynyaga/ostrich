import * as fc from "fast-check";

import { analyzeFlightStability, LARGEST_SWING_DEG } from "../flightStability";
import { aircraft } from "./stabilityAircraft";

const motionsOf = (result: ReturnType<typeof analyzeFlightStability>) => [
  ...result.pitchMotions,
  ...result.sideways!.motions,
];

test("a trimmed aircraft carries its weight and moves alike at any size", () => {
  fc.assert(
    fc.property(
      fc.record({
        massKg: fc.integer({ min: 900, max: 1500 }),
        balancePercent: fc.integer({ min: 20, max: 60 }),
        scaleTenths: fc.integer({ min: 2, max: 40 }),
      }),
      ({ massKg, balancePercent, scaleTenths }) => {
        const fly = (scale: number) => {
          const request = aircraft(scale);
          return analyzeFlightStability({
            ...request,
            massKg: massKg * scale ** 3,
            aerodynamics: {
              ...request.aerodynamics,
              cgX: (balancePercent / 100) * scale,
            },
          });
        };
        const full = fly(1);
        expect(full.solution.liftN / (massKg * 9.80665)).toBeCloseTo(1, 5);
        // Slower flight needs the trailing edge further up.
        const angles = full.elevator!.map(({ deflectionDeg }) => deflectionDeg);
        expect(angles).toEqual([...angles].sort((a, b) => a - b));

        // Speed as the root of size keeps the lift coefficient, so time does too.
        const scale = scaleTenths / 10;
        const scaled = fly(scale);
        const others = motionsOf(scaled);
        motionsOf(full).forEach((motion, i) => {
          expect(others[i].id).toBe(motion.id);
          if (motion.dampingRatio !== null)
            expect(others[i].dampingRatio).toBeCloseTo(motion.dampingRatio, 5);
          expect(
            others[i].halfOrDoubleS / motion.halfOrDoubleS / Math.sqrt(scale)
          ).toBeCloseTo(1, 4);
          const peak = Math.max(
            ...motion.history.flatMap((at) =>
              [at.alphaDeg, at.pitchDeg, at.bankDeg, at.sideslipDeg].map(Math.abs)
            )
          );
          expect(peak).toBeCloseTo(LARGEST_SWING_DEG, 8);
        });
        scaled.elevator!.forEach(({ deflectionDeg }, i) =>
          expect(deflectionDeg).toBeCloseTo(angles[i], 7)
        );
      }
    ),
    { numRuns: 20 }
  );
}, 60_000);
