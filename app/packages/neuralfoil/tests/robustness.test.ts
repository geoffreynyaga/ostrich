/**
 * Mach, limiting conditions and model file checks compared with upstream NeuralFoil v0.4.3.
 *
 * Adapted from upstream NeuralFoil v0.4.3 (https://github.com/peterdsharpe/NeuralFoil,
 * commit 8c6a6ed31d0c0cf5e20ea82e0ca624cea593e81c, MIT License, Copyright (c) 2023 Peter Sharpe),
 * tests/inference/test_robustness.py and test_encode_decode.py.
 *
 * See ../LICENSE.txt.
 */

import { describe, expect, it } from "vitest";
import { loadSmall } from "../src/neuralfoil";
import fixture from "./fixtures/upstream-v0.4.3-small.json";
import {
  CAMBERED_KULFAN,
  expectPredictionClose,
  getSmallModel,
  kulfanToCoordinates,
  makeCondition,
  readModelBytes,
} from "./helpers";

describe("NeuralFoil v0.4.3 small — robustness", () => {
  const small = getSmallModel();
  const camberedCoords = kulfanToCoordinates(CAMBERED_KULFAN, 100);
  const predictCambered = small(camberedCoords);

  it("matches upstream Mach sweep and applies post-0.7 confidence decay", () => {
    // Upstream: test_encode_decode.py + test_robustness.py Mach decay behavior
    const confidences: Record<number, number> = {};
    for (const entry of fixture.machSweep) {
      const aero = predictCambered(
        makeCondition({ alphaDeg: 3.0, reynolds: 1e6, mach: entry.mach }),
      );
      expectPredictionClose(aero, entry.oracle, {
        rtol: 1e-10,
        atol: 1e-12,
        context: `mach=${entry.mach}`,
      });
      confidences[entry.mach] = aero.confidence;
    }

    // Confidence decays sharply above the 0.7 training-Mach cutoff
    expect(confidences[0.7]).toBeGreaterThan(0.5);
    expect(confidences[0.93]).toBeLessThan(confidences[0.7]);
    expect(confidences[1.2]).toBeLessThan(0.02);
    expect(confidences[2.0]).toBeLessThan(1e-10);
  });

  it("crossed trailing edges are fitted as closed, as upstream does", () => {
    const crossed = kulfanToCoordinates(
      { ...CAMBERED_KULFAN, teThickness: -0.001 },
      150,
    );
    const actual = small(crossed)(
      makeCondition({ alphaDeg: 3.0, reynolds: 1e6, mach: 0.0 }),
    );
    expectPredictionClose(actual, fixture.crossedTeOracle, {
      rtol: 1e-10,
      atol: 1e-12,
      context: "crossed TE",
    });
  });

  it("conditions at the edge of their limits match upstream", () => {
    for (const { label, oracle, ...condition } of fixture.boundaryConditions) {
      expectPredictionClose(predictCambered(condition), oracle, {
        rtol: 1e-10,
        atol: 1e-12,
        context: label,
      });
    }
  });

  it("a model file that is another file or incomplete is rejected", () => {
    const valid = readModelBytes();
    const other = valid.slice(0);
    new Uint8Array(other)[0] = 0x58;
    expect(() => loadSmall(other)).toThrow();
    expect(() => loadSmall(valid.slice(0, valid.byteLength - 8))).toThrow();
  });
});
