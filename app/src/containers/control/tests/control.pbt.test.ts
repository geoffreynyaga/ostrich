import * as fc from "fast-check";

import {
  chordRatioForTau,
  tauAtChordRatio,
} from "../../../domain/controlEffectiveness";
import { aileron } from "../aileron/aileronCompute";
import { WORKBOOK_INPUTS as AILERON } from "../aileron/tests/fixture";
import { elevator } from "../elevator/elevatorCompute";
import { WORKBOOK_INPUTS as ELEVATOR } from "../elevator/tests/fixture";
import { rudder } from "../rudder/rudderCompute";
import { WORKBOOK_INPUTS as RUDDER } from "../rudder/tests/fixture";

const between = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true });

test("aileron authority is the integral of chord times arm over the span it covers", () => {
  fc.assert(
    fc.property(
      between(10, 60),
      between(5, 14),
      between(0.2, 1),
      between(0.4, 0.7),
      between(0.1, 0.3),
      between(15, 60),
      (wingAreaM2, aspectRatio, taperRatio, inner, extent, bankDeg) => {
        const wingspanM = Math.sqrt(wingAreaM2 * aspectRatio);
        const inputs = {
          ...AILERON,
          wingAreaM2,
          aspectRatio,
          wingspanM,
          meanChordM: wingAreaM2 / wingspanM,
          taperRatio,
          innerSpanFraction: inner,
          outerSpanFraction: inner + extent,
          requiredBankDeg: bankDeg,
        };
        const result = aileron(inputs);
        expect(
          ((result.rootChordM * (1 + taperRatio)) / 2) * wingspanM
        ).toBeCloseTo(wingAreaM2, 8);

        // Simpson's rule is exact here, because chord times arm is a quadratic.
        const strip = (y: number) =>
          result.rootChordM * (1 - (1 - taperRatio) * ((2 * y) / wingspanM)) * y;
        const from = (inner * wingspanM) / 2;
        const to = ((inner + extent) * wingspanM) / 2;
        const integral =
          ((to - from) / 6) *
          (strip(from) + 4 * strip((from + to) / 2) + strip(to));
        const expected =
          (2 * inputs.wingLiftSlopePerRad * inputs.tauEffectiveness * integral) /
          (wingAreaM2 * wingspanM);
        expect(result.rollMomentDerivative / expected).toBeCloseTo(1, 9);

        const last = result.bankCurve.at(-1)!;
        expect(last.bankDeg).toBeCloseTo(2 * bankDeg, 9);
        expect(last.timeS / result.timeToBankS).toBeCloseTo(Math.SQRT2, 9);
      }
    )
  );
});

test("the elevator balances lift and pitching moment at every trim speed", () => {
  fc.assert(
    fc.property(
      between(1500, 9000),
      between(4, 8),
      between(45, 90),
      between(1.8, 3.5),
      between(0, 25000),
      (mtowLb, tailAcXM, stallSpeedKcas, speedRatio, cruiseAltitudeFt) => {
        const inputs = {
          ...ELEVATOR,
          mtowLb,
          tailAcXM,
          stallSpeedKcas,
          maxSpeedKcas: stallSpeedKcas * speedRatio,
          cruiseAltitudeFt,
        };
        const result = elevator(inputs);
        for (const curve of [result.trimSeaLevel, result.trimCruise]) {
          expect(curve[0].speedKtas).toBeCloseTo(stallSpeedKcas, 9);
          expect(curve.at(-1)!.speedKtas).toBeCloseTo(inputs.maxSpeedKcas, 9);
          for (const { aftDeg, cl, dynamicPressurePa } of curve) {
            const elevatorRad = (aftDeg * Math.PI) / 180;
            const alpha =
              (cl -
                inputs.liftAtZeroIncidence -
                result.liftPerElevatorRad * elevatorRad) /
              inputs.wingLiftSlopePerRad;
            const thrustMoment =
              (inputs.thrustN * (inputs.cgZM - inputs.thrustZM)) /
              (dynamicPressurePa * inputs.wingAreaM2 * inputs.meanChordM);
            expect(
              thrustMoment +
                inputs.wingMomentCoefficient +
                result.momentSlopePerRad * alpha +
                result.momentPerElevatorRad * elevatorRad
            ).toBeCloseTo(0, 9);
          }
        }
      }
    )
  );
});

test("a solved crosswind balances side force and yaw, and engine failure scales with separation", () => {
  fc.assert(
    fc.property(
      between(5, 40),
      between(3, 7),
      between(3, 6),
      between(1, 6),
      (crosswindKnots, verticalTailAreaM2, finArmM, engineOffsetM) => {
        const inputs = {
          ...RUDDER,
          crosswindKnots,
          verticalTailAreaM2,
          finArmM,
          engineOffsetM,
        };
        const result = rudder(inputs);
        fc.pre(Number.isFinite(result.solvedCrabRad));
        const rudderRad = (result.crosswindRudderDeg * Math.PI) / 180;
        const relative = result.crosswindSideslipRad - result.solvedCrabRad;
        const force =
          0.5 * 1.225 * result.resultantSpeedMps ** 2 * inputs.wingAreaM2;
        // Sadraey, Eqs. (12.114) and (12.115).
        const side =
          force *
          (result.sideForcePerSideslipRad * relative +
            result.sideForcePerRudderRad * rudderRad);
        const yaw =
          force *
          inputs.wingspanM *
          (inputs.yawMomentAtZero +
            result.yawStiffnessPerRad * relative +
            result.yawMomentPerRudderRad * rudderRad);
        const windYaw =
          result.crosswindForceN *
          inputs.crosswindArmM *
          Math.cos(result.solvedCrabRad);
        expect(side / result.crosswindForceN).toBeCloseTo(1, 2);
        expect(yaw / windYaw).toBeCloseTo(-1, 2);

        const wider = rudder({ ...inputs, engineOffsetM: 2 * engineOffsetM });
        expect(wider.engineOutRudderDeg / result.engineOutRudderDeg).toBeCloseTo(
          2,
          9
        );
      }
    )
  );
});

test("the published control effectiveness curve rises, reads both ways and stops at its ends", () => {
  // Sadraey, Fig. 12.12, at the chord ratio of the worked rudder.
  expect(tauAtChordRatio(0.3)).toBeCloseTo(0.51, 2);
  fc.assert(
    fc.property(between(0.05, 0.674), between(0.0001, 0.001), (ratio, step) => {
      const tau = tauAtChordRatio(ratio)!;
      expect(chordRatioForTau(tau)).toBeCloseTo(ratio, 9);
      expect(tauAtChordRatio(ratio + step)!).toBeGreaterThan(tau);
      expect(tauAtChordRatio(0.05 - step)).toBeNull();
      expect(tauAtChordRatio(0.675 + step)).toBeNull();
    })
  );
});
