import { analyzeAerodynamicsLab } from "../../compute/aerodynamicsLab";
import {
  calculatedLimits,
  cgRange,
  cgReading,
  surfacesOf,
} from "../model/balanceLimits";
import { boomChecks, boomEntries, suggestBooms } from "../model/boom";
import { cadAssembly } from "../model/cad";
import { controlAnalysis } from "../model/controls";
import { controlSurfaces } from "../model/controlSurfaces";
import {
  eachWing,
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
import { rotorArms } from "../model/hover";
import { LIFT_ID } from "../model/liftSystem";
import { partFaces } from "../model/mesh";
import { clashes } from "../model/packaging";
import { ribSets, readRibs } from "../model/ribs";
import { rotorWarnings } from "../model/rotorClearance";
import { sparAxis } from "../model/spar";
import { stallOrder } from "../model/stallOrder";
import { confirmStarts, openStarts, startsOf } from "../model/starts";
import { endLoad } from "../model/tube";
import { loadIn, solveLattice } from "../model/vortexLattice";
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
  return { draft, geometry, result, parts, landed };
}

const VTOL = {
  launch: "vtol",
  landing: "vertical",
  lift: "separate",
  [LIFT_ID]: "mn5008-340-18-6s",
};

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
  [0.1, 0.655],
  [0.2, 0.485],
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

test("the wake of the front wing takes lift from the rear one", () => {
  const near = pair(0.05, "0.8");
  const share = liftOf(near, "wing") / liftOf(near, "frontWing");
  expect(share).toBeGreaterThan(0.5);
  expect(share).toBeLessThan(0.8);
  const { neutralX } = solveLattice(near)!;
  // The neutral point lies ahead of the middle of the two quarter chords.
  expect(neutralX).toBeLessThan(0.05 - 0.4);
});

describe.each<[string, Record<string, string>]>([
  ["on a catapult", {}],
  ["with a 5 kg payload", { payloadMass: "5" }],
  ["thrown by hand", { launch: "hand", landing: "belly", payloadMass: "0.45" }],
  ["with one motor", { motorCount: "1" }],
  ["with four lift rotors", VTOL],
  [
    "with four lift rotors and a 10 kg payload",
    { ...VTOL, [LIFT_ID]: "vl6013-210-22-12s", payloadMass: "10" },
  ],
])("a tandem %s", (_, choices) => {
  const { draft, geometry, result, parts, landed } = tandem(choices);
  const front = frontWingOf(geometry)!;

  test("has two equal wings, the front one lower", () => {
    expect(geometry.areaM2! / geometry.liftingM2!).toBeCloseTo(0.5, 5);
    expect(front.stations[0].z).toBeLessThan(0);
    expect(front.stations[0].x + front.stations[0].chord).toBeLessThan(0);
    expect(front.airfoil).toBe(geometry.wing!.airfoil);
  });

  test("balances inside its limits at launch and landing", () => {
    const range = cgRange(draft, geometry, parts);
    const places = [parts, landed].map((load) => balance(load)![0] * 1000);
    expect(calculatedLimits(draft, geometry, parts).needs).toEqual([]);
    expect(cgReading(range, places).status).toBe("inside");
  });

  test("stalls the front wing first and trims in cruise", () => {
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
  });

  test("has no part that hits another", () => {
    expect(clashes(draft, geometry, parts)).toEqual([]);
    expect(result.status).toBe("ok");
  });
});

test("the rear wing stalls first once the balance point is far enough aft", () => {
  const geometry = pair(0.05);
  const lattice = solveLattice(geometry)!;
  const order = (cgX: number) => stallOrder(geometry, lattice, cgX, 1, 0)!;
  // The quarter chords are at -0.95 and 0.05, so the middle is at -0.45.
  expect(order(-0.5).frontFirst).toBe(true);
  expect(order(-0.3).frontFirst).toBe(false);
  expect(order(-0.95).rear).toBeCloseTo(0, 6);
});

describe("the incidence of the front wing", () => {
  test("moves the elevator and not the neutral point", () => {
    const { draft, geometry } = tandem();
    const at = (incidence: string) => {
      const analysis = controlAnalysis(
        writeChoices(draft, { frontWingIncidence: incidence })
      );
      if (analysis.status !== "ok") throw new Error(analysis.message);
      return analysis;
    };
    const [level, up] = [at("0"), at("4")];
    expect(up.neutralPointMm).toBeCloseTo(level.neutralPointMm, 6);
    expect(up.cruiseTrimDeflectionDeg!).toBeLessThan(
      level.cruiseTrimDeflectionDeg! - 3
    );
    expect(frontWingOf(geometry)!.incidenceDeg).toBe(4);
  });

  test("shares the lift as the aerodynamics lattice does", () => {
    const geometry = pair(0.05, "1", "4");
    const lattice = solveLattice(geometry)!;
    const { liftSlope, basicLift } = lattice;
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
    const load = loadIn(lattice, geometry.liftingM2!, 100, 0.5);
    const lift = lattice.strips.reduce(
      (sum, { width }, i) => sum + 2 * load.newtonsPerMetre[i] * width,
      0
    );
    expect(lift).toBeCloseTo(100, 6);
    expect(load.spanEfficiency).toBeLessThan(
      loadIn(solveLattice(pair(0.05))!, geometry.liftingM2!, 100, 0.5)
        .spanEfficiency
    );
  });

  test("without any, the span efficiency does not depend on the lift", () => {
    const lattice = solveLattice(pair(0.05))!;
    for (const lift of [0.2, 0.9])
      expect(loadIn(lattice, 0.8, 100, lift).spanEfficiency).toBeCloseTo(
        lattice.spanEfficiency,
        9
      );
  });

  test("turns the drawn wing about its spar", () => {
    const [level, up] = ["0", "6"].map((n) => pair(0.05, "1", n));
    const front = (geometry: Geometry) => frontWingOf(geometry)!;
    expect(sparAxis(front(up))).toEqual(sparAxis(front(level)));
    const heights = (geometry: Geometry) => {
      const { faces } = partFaces(geometry, 0.12).find(
        ({ id }) => id === "frontWing"
      )!;
      const points = faces.flat();
      const [nose, tail] = [Math.min, Math.max].map((pick) =>
        pick(...points.map(([x]) => x))
      );
      const at = (x: number) =>
        points.find(([other]) => Math.abs(other - x) < 1e-9)![2];
      return at(nose) - at(tail);
    };
    expect(heights(up) - heights(level)).toBeCloseTo(
      0.2 * Math.tan((6 * Math.PI) / 180),
      6
    );
  });
});

describe("four lift rotors on a tandem", () => {
  const { draft, geometry, parts } = tandem(VTOL);
  const front = frontWingOf(geometry)!;
  const wing = geometry.wing!;

  test("stand outside both wings", () => {
    const arms = rotorArms(parts, wing, front);
    expect(arms).toHaveLength(4);
    arms.forEach(({ wingGapM, armM, betweenM }) => {
      expect(wingGapM).toBeGreaterThan(0);
      expect(armM).toBeGreaterThan(0);
      expect(betweenM).toBeGreaterThan(0.3);
    });
    const lifts = parts.filter(({ kind }) => kind === "lift");
    const [ahead, behind] = [0, 1].map((at) =>
      lifts.filter((_, i) => i % 2 === at).map(({ point }) => point[0])
    );
    expect(Math.max(...ahead)).toBeLessThan(front.stations[0].x);
    expect(Math.min(...behind)).toBeGreaterThan(wing.stations[0].chord);
    expect(rotorWarnings(geometry, parts, draft)).toEqual([]);
  });

  test("bend their booms between the wings too", () => {
    const [{ tube, check }] = suggestBooms(
      parts,
      wing,
      geometry.thickness,
      front
    );
    expect(check.passes).toBe(true);
    expect(draft.choices).toMatchObject(boomEntries(tube));
    const [{ armM, betweenM }] = rotorArms(parts, wing, front);
    // Two supports and equal end loads: F a³ / 3EI + F a² L / 2EI.
    const ratio =
      endLoad(tube, 40, armM, betweenM).movesMm / endLoad(tube, 40, armM).movesMm;
    expect(ratio).toBeCloseTo(1 + (1.5 * betweenM) / armM, 6);
    const arms = rotorArms(parts, wing, front);
    const clamped = arms.map((arm) => ({ ...arm, betweenM: 0 }));
    expect(boomChecks(tube, arms, parts).used.movement).toBeGreaterThan(
      boomChecks(tube, clamped, parts).used.movement
    );
  });

  test("leave the front elevator clear of the booms", () => {
    const elevator = controlSurfaces(draft, geometry, parts).find(
      ({ id }) => id === "elevator"
    )!;
    const boomY = Math.abs(parts.find(({ kind }) => kind === "lift")!.point[1]);
    expect(elevator.on.id).toBe("frontWing");
    expect(elevator.ends[1]).toBeLessThan(boomY);
  });

  test("have ribs, a spar and fittings on both wings", () => {
    const reading = readRibs(draft);
    if (reading.status !== "ok") throw new Error(reading.status);
    const sets = ribSets(
      draft,
      geometry,
      parts,
      reading.ribs,
      controlSurfaces(draft, geometry, parts)
    );
    expect(sets.slice(0, 2).map(({ plan }) => plan.status)).toEqual([
      "ok",
      "ok",
    ]);
    expect(eachWing(geometry).map((view) => view.wing!.id)).toEqual([
      "wing",
      "frontWing",
    ]);
    const { bodies, checks } = cadAssembly({ draft, geometry, parts, issues: [] });
    expect(checks.filter((check) => check.includes("ribs omitted"))).toEqual([]);
    const names = bodies.map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
    for (const label of ["Front wing", "Rear wing"])
      for (const part of ["ing spar", "ing rib 1", "oom saddle", "nner wing"])
        expect(
          names.some((name) => name.startsWith(label) && name.includes(part)),
          `${label} ${part}`
        ).toBe(true);
  });
});
