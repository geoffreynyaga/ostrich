import { analyzeAerodynamicsLab } from "../../compute/aerodynamicsLab";
import { cadAssembly } from "../model/cad";
import { bendOnAileron, controlSurfaces } from "../model/controlSurfaces";
import {
  designFields,
  exposedArea,
  geometryOf,
  OUTER_DIHEDRAL,
} from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { bendsOf, latticeShape, panelTiltsDeg } from "../model/geometry";
import { meshOf } from "../model/mesh";
import { ribHasSparHole } from "../model/ribs";
import { partSkins } from "../model/skins";
import { lengthOf, sparAt, sparAxis, sparLine } from "../model/spar";
import { solveLattice } from "../model/vortexLattice";
import { sparTubes } from "../model/wingBuild";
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
const wingOf = (changes?: Record<string, string>) => shapeOf(changes).wing!;

const BENT = { dihedral: "2", outerDihedral: "25" };
const rise = (degrees: number) => Math.tan((degrees * Math.PI) / 180);

test("each panel rises at its own angle", () => {
  const { stations } = wingOf(BENT);
  const half = stations[2].y / 2;
  expect(stations[1].z).toBeCloseTo(half * rise(2), 12);
  expect(stations[2].z).toBeCloseTo(half * (rise(2) + rise(25)), 12);
  expect(panelTiltsDeg(stations)).toEqual([
    expect.closeTo(2, 9),
    expect.closeTo(25, 9),
  ]);
  expect(bendsOf(stations)).toEqual([stations[1]]);
});

test("a blank outer dihedral keeps the inner angle", () => {
  const blank = wingOf({ dihedral: "4" });
  expect(blank.stations).toEqual(
    wingOf({ dihedral: "4", outerDihedral: "4" }).stations
  );
  expect(bendsOf(blank.stations)).toEqual([]);
  expect(sparAxis(blank)).toHaveLength(2);
});

test("an invalid outer dihedral leaves the wetted area unavailable", () => {
  expect(shapeOf(BENT).wettedM2).toBeGreaterThan(0);
  expect(shapeOf({ outerDihedral: "90" }).wettedM2).toBeNull();
});

test("the entry belongs to cranked wings and blended wing bodies", () => {
  const asks = (changes: Record<string, string>) =>
    designFields(draftOf(changes)).includes(OUTER_DIHEDRAL);
  expect(asks({})).toBe(true);
  expect(asks({ layout: "bwb" })).toBe(true);
  expect(asks({ outline: "straight" })).toBe(false);
});

test("true area follows the angle of each panel", () => {
  const { stations } = wingOf(BENT);
  const [inner, outer] = [0, 1].map(
    (i) =>
      ((stations[i].chord + stations[i + 1].chord) / 2) *
      (stations[i + 1].y - stations[i].y)
  );
  const cos = (degrees: number) => Math.cos((degrees * Math.PI) / 180);
  expect(exposedArea(wingOf(BENT), null)).toBeCloseTo(
    2 * (inner / cos(2) + outer / cos(25)),
    12
  );
});

test("the drawn and exported wing both reach the raised tip", () => {
  const flat = shapeOf({ dihedral: "2" });
  const bent = shapeOf(BENT);
  const lift = bent.wing!.stations[2].z - flat.wing!.stations[2].z;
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

test("the spar bends at the break and keeps its true length", () => {
  const wing = wingOf(BENT);
  const line = sparLine(wing);
  const [, at] = wing.stations;
  expect(line).toHaveLength(3);
  expect(line[1][1]).toBe(at.y);
  expect(sparAt(wing, at.y)).toEqual(line[1]);
  expect(lengthOf(line)).toBeGreaterThan(
    lengthOf(sparLine(wingOf({ dihedral: "2" })))
  );
  const tubes = sparTubes({ ...shapeOf(BENT) }, [], 10);
  expect(tubes.map(({ name }) => name)).toEqual([
    "Inner wing spar, left",
    "Outer wing spar, left",
    "Inner wing spar, right",
    "Outer wing spar, right",
  ]);
  expect(tubes[2].to).toEqual(tubes[3].from);
});

test("ribs on both sides of the bend take the spar", () => {
  const { wing, thickness } = shapeOf(BENT);
  const { y } = wing!.stations[1];
  for (const at of [y - 0.05, y, y + 0.05])
    expect(ribHasSparHole(wing!, thickness!, at, 3, 8)).toBe(true);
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

test("a break that changes nothing gives the lift of the straight wing", () => {
  const straight = solvers({ outline: "straight", dihedral: "5" });
  const broken = solvers({ dihedral: "5", outerDihedral: "5" });
  expect(broken.drones / straight.drones).toBeCloseTo(1, 2);
  expect(broken.lab / straight.lab).toBeCloseTo(1, 2);
});

test("raised outer panels lift less, by the same share in both solvers", () => {
  const flat = solvers({ dihedral: "0", outerDihedral: "0" });
  const bent = solvers({ dihedral: "0", outerDihedral: "40" });
  expect(bent.drones / flat.drones).toBeLessThan(0.97);
  expect(bent.drones / flat.drones).toBeCloseTo(bent.lab / flat.lab, 2);
});

test("an aileron across the bend is reported", () => {
  const found = (changes: Record<string, string>) => {
    const draft = draftOf(changes);
    const geometry = geometryOf(draft);
    return bendOnAileron(
      controlSurfaces(draft, geometry, equipment(draft, geometry, null))
    );
  };
  const across = { ctrlAileronInnerPct: "30", ctrlAileronOuterPct: "90" };
  expect(found({ ...BENT, ...across })).toContain("a hinge has to be straight");
  expect(found({ dihedral: "2", ...across })).toBeNull();
  expect(found({ ...BENT, ...across, ctrlAileronInnerPct: "60" })).toBeNull();
});

test("the CAD export cuts the spar at the boom and the bend and names the open joiner", () => {
  const draft = draftOf(BENT);
  const geometry = geometryOf(draft);
  const { bodies, checks } = cadAssembly({
    draft,
    geometry,
    parts: equipment(draft, geometry, null),
    issues: [],
  });
  const names = bodies.map(({ name }) => name);
  expect(names.filter((name) => /wing spar, right/.test(name))).toEqual([
    "Inner wing spar, right",
    "Middle wing spar, right",
    "Outer wing spar, right",
  ]);
  expect(checks.join()).toContain("The wing spar bends");
});
