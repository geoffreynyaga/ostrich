import { geometryOf } from "../model/designFields";
import { solveLattice } from "../model/vortexLattice";
import { testStudy } from "./renderDrones";

const wing = (choices: Record<string, string>) =>
  geometryOf(
    testStudy({
      layout: "flying-wing",
      outline: "straight",
      sweep: "0",
      dihedral: "0",
      thickness: "12",
      ...choices,
    }).draft
  );

// Bertin and Cummings, Aerodynamics for Engineers, the swept wing example:
// aspect ratio 5, 45 degrees of sweep, no taper, four uniform panels on each
// half and one along the chord give a lift slope of 3.443 per radian.
test("four panels on a swept wing repeat the published worked example", () => {
  const swept = wing({ span: "5", rootChord: "1", tipChord: "1", sweep: "45" });
  expect(solveLattice(swept, 4, 1, "uniform")!.liftSlope).toBeCloseTo(3.443, 2);
});

test("a slender wing approaches lifting-line theory", () => {
  const slender = wing({ span: "40", rootChord: "1", tipChord: "1" });
  const { liftSlope, neutralX, spanEfficiency } = solveLattice(slender)!;
  expect(liftSlope / ((2 * Math.PI) / (1 + 2 / 40))).toBeGreaterThan(0.93);
  expect(liftSlope / ((2 * Math.PI) / (1 + 2 / 40))).toBeLessThan(1.01);
  expect(neutralX).toBeCloseTo(0.25, 1);
  expect(spanEfficiency).toBeLessThan(1);
  expect(spanEfficiency).toBeGreaterThan(0.75);
});

test("dihedral Trefftz-plane drag integrates over wake arc length", () => {
  const flat = solveLattice(
    wing({ span: "3", rootChord: "0.4", tipChord: "0.2", dihedral: "0" })
  )!;
  const moderate = solveLattice(
    wing({ span: "3", rootChord: "0.4", tipChord: "0.2", dihedral: "20" })
  )!;
  const steep = solveLattice(
    wing({ span: "3", rootChord: "0.4", tipChord: "0.2", dihedral: "30" })
  )!;

  expect(flat.spanEfficiency).toBeLessThan(1);
  expect(moderate.spanEfficiency).toBeGreaterThan(flat.spanEfficiency);
  expect(steep.spanEfficiency).toBeGreaterThan(moderate.spanEfficiency);
  // 30 deg dihedral raises non-planar span efficiency by ~5%, well below the
  // ~15.5% (1 / cos 30 deg) inflation from omitting wake-sheet arc length.
  expect(steep.spanEfficiency / flat.spanEfficiency).toBeGreaterThan(1.04);
  expect(steep.spanEfficiency / flat.spanEfficiency).toBeLessThan(1.06);
});
