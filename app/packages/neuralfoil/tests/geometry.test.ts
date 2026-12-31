/**
 * Geometry fitting compared with upstream NeuralFoil v0.4.3.
 *
 * Adapted from upstream NeuralFoil v0.4.3 (https://github.com/peterdsharpe/NeuralFoil,
 * commit 8c6a6ed31d0c0cf5e20ea82e0ca624cea593e81c, MIT License, Copyright (c) 2023 Peter Sharpe),
 * tests/inference/test_entry_points.py. Invariance and malformed input are in neuralfoil.pbt.test.ts.
 *
 * See ../LICENSE.txt.
 */

import { describe, it } from "vitest";
import fixture from "./fixtures/upstream-v0.4.3-small.json";
import {
  CAMBERED_KULFAN,
  type Coordinates,
  expectAllClose,
  expectPredictionClose,
  getSmallModel,
  kulfanToCoordinates,
  linspace,
  makeCondition,
  rotateCoordinates,
  scaleCoordinates,
} from "./helpers";

const ALPHA = 4.0;
const RE = 2e6;
const MACH = 0.4;

describe("NeuralFoil v0.4.3 small — geometry fitting", () => {
  const small = getSmallModel();

  describe("named airfoil parity against upstream get_aero_from_coordinates (small)", () => {
    // The other fixture sections are checked repaneled below.
    const names = ["naca2412", "clarky", "atr72sm"] as const;

    for (const name of names) {
      it(`matches upstream scalar outputs for ${name}`, () => {
        const actual = small(fixture.airfoils[name])(
          makeCondition({ alphaDeg: ALPHA, reynolds: RE, mach: MACH }),
        );
        expectPredictionClose(actual, fixture.airfoilOracles[name], {
          rtol: 1e-10,
          atol: 1e-12,
          context: name,
        });
      });
    }
  });

  it("a scaled and rotated section matches upstream at every flow condition", () => {
    // Upstream: test_entry_points.py::test_every_entry_point_passes_on_every_condition
    const drawn = scaleCoordinates(
      rotateCoordinates(fixture.airfoils.naca4412, -3, 0, 0),
      2,
      0,
      0,
    );
    const cond = {
      alphaDeg: ALPHA,
      reynolds: RE,
      mach: 0.5,
      nCrit: 5.0,
      xtrUpper: 0.3,
      xtrLower: 0.2,
    };
    const actual = small(drawn)(cond);
    expectPredictionClose(actual, fixture.drawnNaca4412Oracle, {
      rtol: 1e-10,
      atol: 1e-12,
      context: "drawn naca4412 vs upstream",
    });
  });

  it("leading edge can lie between two sampled points without degrading predictions", () => {
    // Upstream: test_entry_points.py::test_leading_edge_can_lie_between_two_points
    const dense = kulfanToCoordinates(fixture.e387Kulfan, 1000);
    // Reconstruct the closed loop TE -> upper -> LE -> lower -> TE (1999 pts)
    const loopX = [...dense.upperX.slice().reverse(), ...dense.lowerX.slice(1)];
    const loopY = [...dense.upperY.slice().reverse(), ...dense.lowerY.slice(1)];
    const n = loopX.length;

    const cond = makeCondition({ alphaDeg: ALPHA, reynolds: RE, mach: MACH });
    const expected = small(dense)(cond);

    for (const start of [0, 10, 20, 30]) {
      const idxSet = new Set<number>([0, n - 1]);
      for (let i = start; i < n; i += 40) idxSet.add(i);
      const indices = [...idxSet].sort((a, b) => a - b);

      const subX = indices.map((i) => loopX[i]);
      const subY = indices.map((i) => loopY[i]);
      const teX = (subX[0] + subX[subX.length - 1]) / 2;
      const teY = (subY[0] + subY[subY.length - 1]) / 2;

      // Split at the interior point farthest from TE to supply nose-to-TE upper/lower arrays
      let split = 1;
      let maxD2 = -1;
      for (let i = 1; i < subX.length - 1; i++) {
        const d2 = (subX[i] - teX) ** 2 + (subY[i] - teY) ** 2;
        if (d2 > maxD2) {
          maxD2 = d2;
          split = i;
        }
      }
      const subCoords: Coordinates = {
        upperX: subX.slice(0, split + 1).reverse(),
        upperY: subY.slice(0, split + 1).reverse(),
        lowerX: subX.slice(split),
        lowerY: subY.slice(split),
      };

      const actual = small(subCoords)(cond);
      expectAllClose(actual.cl, expected.cl, {
        rtol: 1e-2,
        atol: 5e-3,
        label: `e387 start=${start} cl`,
      });
      expectAllClose(actual.cd, expected.cd, {
        rtol: 2e-2,
        atol: 5e-4,
        label: `e387 start=${start} cd`,
      });
      expectAllClose(actual.cm, expected.cm, {
        rtol: 1e-2,
        atol: 5e-3,
        label: `e387 start=${start} cm`,
      });
    }
  });

  it("20 points per side recover the upstream result for an asymmetric nose", () => {
    // Upstream: test_entry_points.py::test_points_from_kulfan_parameters_give_them_back
    const coords = kulfanToCoordinates(
      {
        upperWeights: linspace(0.3, 0.2, 8),
        lowerWeights: linspace(-0.1, 0.05, 8),
        leadingEdgeWeight: 0.1,
        teThickness: 0.002,
      },
      20,
    );
    const actual = small(coords)(
      makeCondition({ alphaDeg: ALPHA, reynolds: RE, mach: 0.3 }),
    );
    expectPredictionClose(actual, fixture.kulfanRoundtripOracle, {
      rtol: 5e-3,
      atol: 2e-3,
      context: "kulfan roundtrip",
    });
  });

  it("a leading edge at a sharp corner matches upstream", () => {
    // Upstream: test_entry_points.py::test_leading_edge_at_a_corner, at 12 points per side
    const upperX = linspace(0, 1, 30);
    const upperY = upperX.map((x) => 0.4 * x * (1 - x));
    const lowerX = linspace(0, 1, 12);
    const lowerY = lowerX.map(() => 0);

    const actual = small({ upperX, upperY, lowerX, lowerY })(
      makeCondition({ alphaDeg: ALPHA, reynolds: RE }),
    );
    expectPredictionClose(actual, fixture.cornerOracles["12"], {
      rtol: 1e-10,
      atol: 1e-12,
      context: "corner",
    });
  });

  it("refits a Kulfan airfoil generated with non-standard exponent N1=1.0 and matches upstream", () => {
    // Upstream: test_entry_points.py::test_kulfan_airfoil_with_other_exponents
    const coords = kulfanToCoordinates(CAMBERED_KULFAN, 100, 1.0, 1.0);
    const actual = small(coords)(
      makeCondition({ alphaDeg: ALPHA, reynolds: RE }),
    );
    expectPredictionClose(actual, fixture.nonStandardN1Oracle, {
      rtol: 1e-10,
      atol: 1e-12,
      context: "non-standard N1=1.0",
    });
  });

  describe("the coarsest accepted paneling matches upstream", () => {
    // Upstream: test_entry_points.py::test_fit_matches_aerosandbox, at 12 points per side
    for (const name of ["naca4412", "e387", "s1223", "naca0012"] as const) {
      it(name, () => {
        const { coords, oracle } = fixture.repanelCases[name].panels["12"];
        const actual = small(coords)(
          makeCondition({ alphaDeg: ALPHA, reynolds: RE, mach: 0.0 }),
        );
        expectPredictionClose(actual, oracle, {
          rtol: 1e-10,
          atol: 1e-12,
          context: name,
        });
      });
    }
  });
});
