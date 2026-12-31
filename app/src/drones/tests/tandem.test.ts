import { analyzeAerodynamicsLab } from "../../compute/aerodynamicsLab";
import { surfacesOf } from "../model/balanceLimits";
import { cadAssembly } from "../model/cad";
import { controlAnalysis } from "../model/controls";
import {
  frontWingOf,
  geometryOf,
  type Geometry,
} from "../model/designFields";
import {
  balance,
  enteredAxes,
  equipment,
  placement,
  setupId,
} from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { LIFT_ID } from "../model/liftSystem";
import { clashes } from "../model/packaging";
import { rotorWarnings } from "../model/rotorClearance";
import { stallOrder } from "../model/stallOrder";
import { confirmStarts, openStarts, startsOf } from "../model/starts";
import { solveLattice } from "../model/vortexLattice";
import { testStudy } from "./renderDrones";

/** A confirmed tandem with every part where the app suggests it. */
function tandem(choices: Record<string, string> = {}) {
  const open = testStudy({
    launch: "catapult",
    landing: "net",
    role: "delivery",
    profile: "return",
    layout: "tandem",
    payloadMass: "2",
    ...choices,
  }).draft;
  const sized = confirmStarts(open, openStarts(open, startsOf(open)));
  const geometry = geometryOf(sized);
  const result = evaluate(sized);
  if (result.status !== "ok") throw new Error(result.status);
  const placed = writeChoices(
    sized,
    Object.assign(
      {},
      ...equipment(sized, geometry, result).map((part) =>
        placement(part.id, part.point, enteredAxes(part))
      )
    )
  );
  const draft = writeChoices(placed, { equipmentSetup: setupId(placed) });
  const [parts, landed] = [false, true].map((landing) =>
    equipment(draft, geometry, result, landing)
  );
  return { draft, geometry, parts, landed };
}

/** Two flat, equal, rectangular wings, `gap` apart in height over the span. */
const pair = (gap: number, spacing = "1", incidence = "0") =>
  geometryOf(
    testStudy({
      layout: "tandem",
      outline: "straight",
      span: "2",
      rootChord: "0.2",
      tipChord: "0.2",
      sweep: "0",
      dihedral: "0",
      thickness: "12",
      frontWingSpan: "2",
      frontWingRoot: "0.2",
      frontWingTip: "0.2",
      frontWingSweep: "0",
      frontWingPosition: spacing,
      frontWingDrop: String(gap * 2),
      frontWingIncidence: incidence,
    }).draft
  );

const liftOf = (geometry: Geometry, id: string) =>
  solveLattice(geometry)!
    .strips.filter(({ surface }) => surface === id)
    .reduce((sum, { load, width }) => sum + load * width, 0);

// Prandtl, Induced Drag of Multiplanes, NACA TN 182, Table I, equal spans.
test.each([
  [0.05, 0.78],
  [0.3, 0.37],
])(
  "at a gap of %f spans the induced drag follows Prandtl's table",
  (gap, mutual) => {
    const geometry = pair(gap);
    const [front, rear] = ["frontWing", "wing"].map((id) =>
      liftOf(geometry, id)
    );
    const { spanEfficiency } = solveLattice(geometry)!;
    const published =
      (front + rear) ** 2 /
      (front ** 2 + 2 * mutual * front * rear + rear ** 2);
    expect(spanEfficiency / published).toBeGreaterThan(0.96);
    expect(spanEfficiency / published).toBeLessThan(1.01);
  }
);

test("the rear wing stalls first once the balance point is far enough aft", () => {
  const geometry = pair(0.05);
  const lattice = solveLattice(geometry)!;
  const order = (cgX: number) => stallOrder(geometry, lattice, cgX, 1, 0)!;
  // The quarter chords are at -0.95 and 0.05, so the middle is at -0.45.
  expect(order(-0.5).frontFirst).toBe(true);
  expect(order(-0.3).frontFirst).toBe(false);
  expect(order(-0.95).rear).toBeCloseTo(0, 6);
});

test("a set front wing shares the lift as the aerodynamics lattice does", () => {
  const geometry = pair(0.05, "1", "4");
  const { liftSlope, basicLift } = solveLattice(geometry)!;
  const lab = analyzeAerodynamicsLab({
    surfaces: surfacesOf(geometry, 0),
    referenceAreaM2: geometry.liftingM2!,
    referenceSpanM: geometry.spanM!,
    referenceMacM: geometry.mac!.chord,
    airspeedMps: 20,
    altitudeM: 0,
    alphaDeg: 0,
    twistDeg: 0,
    zeroLiftAlphaDeg: 0,
    cgX: 0,
    cgZ: 0,
  }).baseline;
  expect(basicLift / lab.cl).toBeCloseTo(1, 1);
  expect(liftSlope / lab.liftSlopePerRad).toBeCloseTo(1, 1);
});

test("a vertical takeoff tandem starts trimmed, clear of its rotors and ready to export", () => {
  const { draft, geometry, parts, landed } = tandem({
    launch: "vtol",
    landing: "vertical",
    lift: "separate",
    [LIFT_ID]: "mn5008-340-18-6s",
  });
  const front = frontWingOf(geometry)!;
  const wing = geometry.wing!;
  expect(clashes(draft, geometry, parts)).toEqual([]);
  expect(rotorWarnings(geometry, parts, draft)).toEqual([]);

  const lifts = parts.filter(({ kind }) => kind === "lift");
  expect(lifts).toHaveLength(4);
  const ahead = lifts.filter(({ point }) => point[0] < front.stations[0].x);
  const behind = lifts.filter(
    ({ point }) => point[0] > wing.stations[0].x + wing.stations[0].chord
  );
  for (const pairOf of [ahead, behind])
    expect(pairOf.map(({ point }) => Math.sign(point[1])).sort()).toEqual([
      -1, 1,
    ]);

  const cgX = Math.max(...[parts, landed].map((load) => balance(load)![0]));
  const order = stallOrder(
    geometry,
    solveLattice(geometry)!,
    cgX,
    Number(draft.choices.maxLift),
    -0.08
  )!;
  expect(order.frontFirst).toBe(true);
  const controls = controlAnalysis(draft);
  if (controls.status !== "ok") throw new Error(controls.message);
  expect(Math.abs(controls.cruiseTrimDeflectionDeg!)).toBeLessThan(4);

  const { bodies } = cadAssembly({ draft, geometry, parts, issues: [] });
  const names = bodies.map(({ name }) => name);
  expect(new Set(names).size).toBe(names.length);
  for (const label of ["Front wing", "Rear wing"])
    for (const part of ["ing spar", "ing rib 1", "oom saddle", "nner wing"])
      expect(
        names.some((name) => name.startsWith(label) && name.includes(part)),
        `${label} ${part}`
      ).toBe(true);
});
