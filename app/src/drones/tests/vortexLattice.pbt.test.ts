import * as fc from "fast-check";

import { geometryOf } from "../model/designFields";
import { createStudy } from "../model/study";
import { loadIn, solveLattice } from "../model/vortexLattice";

const options = {
  numRuns: 60,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};

const planforms = fc
  .record({
    spanCm: fc.integer({ min: 150, max: 500 }),
    rootCm: fc.integer({ min: 20, max: 50 }),
    taperPercent: fc.integer({ min: 30, max: 100 }),
    sweep: fc.integer({ min: -15, max: 30 }),
  })
  .map(({ spanCm, rootCm, taperPercent, sweep }) => ({
    span: String(spanCm / 100),
    rootChord: String(rootCm / 100),
    tipChord: String((rootCm * taperPercent) / 1e4),
    sweep: String(sweep),
  }));

test("a flat wing never beats an elliptic one, and its strips carry the weight", () => {
  fc.assert(
    fc.property(
      planforms,
      fc.integer({ min: 20, max: 300 }),
      (planform, weightN) => {
        const wing = geometryOf(
          createStudy("Wing", {
            layout: "flying-wing",
            outline: "straight",
            dihedral: "0",
            thickness: "12",
            ...planform,
          }).draft
        );
        const lattice = solveLattice(wing)!;
        expect(lattice.spanEfficiency).toBeGreaterThan(0.75);
        expect(lattice.spanEfficiency).toBeLessThan(1);
        expect(lattice.liftSlope).toBeGreaterThan(0);
        expect(lattice.liftSlope).toBeLessThan(2 * Math.PI);

        const { newtonsPerMetre } = loadIn(lattice, wing.areaM2!, weightN, 0.5);
        const lift = lattice.strips.reduce(
          (sum, { width }, i) => sum + 2 * width * newtonsPerMetre[i],
          0
        );
        expect(lift).toBeCloseTo(weightN, 6);
      }
    ),
    options
  );
}, 60_000);
