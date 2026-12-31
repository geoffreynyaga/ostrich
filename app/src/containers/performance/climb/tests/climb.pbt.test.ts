import * as fc from "fast-check";

import { climb } from "../climbCompute";
import { WORKBOOK_INPUTS } from "./fixture";

const between = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true });

test("a climb envelope runs from stall to zero excess power, or does not exist", () => {
  fc.assert(
    fc.property(
      between(1500, 9000),
      between(12, 30),
      between(0.01, 0.12),
      between(6, 12),
      between(0.6, 0.85),
      (mtowLb, wingLoading, hpPerLb, aspectRatio, propEfficiencyClimb) => {
        const inputs = {
          ...WORKBOOK_INPUTS,
          mtowLb,
          wingAreaFt2: mtowLb / wingLoading,
          maxRatedPowerBhp: mtowLb * hpPerLb,
          aspectRatio,
          propEfficiencyClimb,
        };
        // Level-flight power over power available, for a parabolic drag polar.
        const powerShare = (speedKtas: number) => {
          const fps = speedKtas * 1.6878;
          const q = 0.5 * inputs.seaLevelDensity * fps ** 2;
          const cl = wingLoading / q;
          const cd =
            inputs.cdMin +
            cl ** 2 / (Math.PI * aspectRatio * inputs.oswaldEfficiency);
          return (
            (q * inputs.wingAreaFt2 * cd * fps) /
            (550 * propEfficiencyClimb * inputs.maxRatedPowerBhp)
          );
        };
        const atStall = powerShare(inputs.stallSpeedKcas);
        fc.pre(Math.abs(atStall - 1) > 0.01);

        const result = climb(inputs);
        expect(result.hasClimbSolution).toBe(atStall < 1);
        if (atStall > 1) {
          expect(result.powerCurve).toEqual([]);
          expect(result.rateSweepSeaLevel).toEqual([]);
          return;
        }
        expect(result.powerCurve[0].speedKtas).toBe(inputs.stallSpeedKcas);
        expect(powerShare(result.powerCurve.at(-1)!.speedKtas)).toBeCloseTo(1, 2);
        const rates = result.rateSweepSeaLevel.map((p) => p.rateSeaLevelFpm);
        expect(rates.at(-1)).toBeCloseTo(0, 4);
        expect(Math.min(...rates)).toBeGreaterThan(-1e-4);
      }
    )
  );
});
