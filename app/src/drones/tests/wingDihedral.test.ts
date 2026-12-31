import { analyzeAerodynamicsLab } from "../../compute/aerodynamicsLab";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { writeChoices } from "../model/fields";
import { latticeShape } from "../model/geometry";
import { meshOf } from "../model/mesh";
import { partSkins } from "../model/skins";
import { solveLattice } from "../model/vortexLattice";
import { testStudy } from "./renderDrones";

const { choices } = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const root = Number(choices.rootChord);
const tip = Number(choices.tipChord);
/** The survey design with a break halfway, on the straight edges it had. */
const draftOf = (changes: Record<string, string> = {}) =>
  writeChoices(testStudy(choices).draft, {
    outline: "cranked",
    breakShare: "50",
    breakChord: String((root + tip) / 2),
    outerSweep: choices.sweep,
    ...changes,
  });
const shapeOf = (changes?: Record<string, string>) =>
  geometryOf(draftOf(changes));

const BENT = { dihedral: "2", outerDihedral: "25" };

test("the drawn and exported wing both reach the raised tip", () => {
  const flat = shapeOf({ dihedral: "2" });
  const bent = shapeOf(BENT);
  const rise = (degrees: number) => Math.tan((degrees * Math.PI) / 180);
  const lift = (bent.spanM! / 4) * (rise(25) - rise(2));
  const { y } = bent.wing!.stations[2];
  const topAtTip = (points: number[][]) =>
    Math.max(...points.filter((at) => at[1] > y - 1e-9).map((at) => at[2]));
  const drawn = (shape: typeof bent) =>
    topAtTip(meshOf(shape, shape.thickness!).flat());
  const exported = (shape: typeof bent) =>
    topAtTip(
      partSkins(shape, shape.thickness!).flatMap(({ patches }) =>
        patches.flatMap(({ points }) => points.flat())
      )
    );
  expect(drawn(bent) - drawn(flat)).toBeCloseTo(lift, 6);
  expect(exported(bent) - exported(flat)).toBeCloseTo(lift, 6);
});

/** Lift slope of the same wing alone from both solvers. */
function solvers(changes: Record<string, string>) {
  const shape = shapeOf(changes);
  const wing = shape.wing!;
  const lab = analyzeAerodynamicsLab({
    surfaces: [
      {
        id: "wing",
        label: "Wing",
        role: "wing",
        ...latticeShape(wing.stations),
        rootZ: 0,
        incidenceDeg: 0,
        twistDeg: 0,
        zeroLiftAlphaDeg: 0,
      },
    ],
    alphaDeg: 4,
    airspeedMps: 20,
    altitudeM: 0,
    spanwisePanels: 24,
    chordwisePanels: 6,
    twistDeg: 0,
    zeroLiftAlphaDeg: 0,
  });
  return {
    drones: solveLattice({ ...shape, surfaces: [] }, 24, 6)!.liftSlope,
    lab: lab.baseline.liftSlopePerRad,
  };
}

test("raised outer panels lift less, by the same share in both solvers", () => {
  const flat = solvers({ dihedral: "0", outerDihedral: "0" });
  const bent = solvers({ dihedral: "0", outerDihedral: "40" });
  expect(bent.drones / flat.drones).toBeLessThan(0.97);
  expect(bent.drones / flat.drones).toBeCloseTo(bent.lab / flat.lab, 2);
});
