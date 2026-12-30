import { describe, expect, test } from "vitest";

import { boomTubes } from "../model/boom";
import { cadAssembly } from "../model/cad";
import { cadStep } from "../model/cadStep";
import { controlSurfaces } from "../model/controlSurfaces";
import {
  BOOM_FIN,
  BOOM_SPACING,
  FIN_BELOW,
  geometryOf,
  exposedArea,
  workingAreas,
} from "../model/designFields";
import { DESIGNS } from "../model/designs";
import {
  enteredAxes,
  equipment,
  placement,
  setupId,
} from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { toText, writeChoices } from "../model/fields";
import { liftsInHover } from "../model/hover";
import { withShapeOf } from "../model/objectives";
import { meshOf, outlinesOf, partFaces, seatOf } from "../model/mesh";
import { clashes } from "../model/packaging";
import { discsOf } from "../model/propellerClearance";
import {
  changeDrivePlace,
  changeEngineMount,
  changeLiftSide,
  changeTail,
  pushes,
} from "../model/powerSystem";
import { AIRFRAMES } from "../model/referenceAirframes";
import { fieldsOf, problemWith } from "../model/requirements";
import { RIB_MATERIALS, ribPlan } from "../model/ribs";
import { rotorWarnings } from "../model/rotorClearance";
import { confirmStarts, openStarts, startsOf } from "../model/starts";
import { createStudy, type Draft } from "../model/study";
import { onBooms } from "../model/tail";
import { solveLattice } from "../model/vortexLattice";
import { testStudy } from "./renderDrones";

const RUNWAY = { launch: "catapult", landing: "net" };
const VTOL = {
  launch: "vtol",
  lift: "separate",
  propellerStop: "clear",
  gearClearance: "50",
};
const BOOMED = ["u", "inverted-u", "inverted-v", "leaning"];
const TAILS = ["v", ...BOOMED];

function builtWith(choices: Record<string, string>) {
  const { draft: open } = testStudy({
    role: "survey",
    profile: "return",
    layout: "conventional",
    usableShare: "80",
    packEfficiency: "95",
    ...choices,
  });
  return settled(open);
}

/** `open` with every estimate and position confirmed, and what follows. */
function settled(open: Draft) {
  const known = confirmStarts(open, openStarts(open, startsOf(open)));
  const partsOf = (draft: Draft) => {
    const result = evaluate(draft);
    return equipment(
      draft,
      geometryOf(draft),
      result.status === "ok" ? result : null
    );
  };
  const draft = writeChoices(known, {
    ...Object.assign(
      {},
      ...partsOf(known)
        .filter(({ provisional }) => provisional)
        .map((part) => placement(part.id, part.point, enteredAxes(part)))
    ),
    equipmentSetup: setupId(known),
  });
  return {
    draft,
    geometry: geometryOf(draft),
    parts: partsOf(draft),
    result: evaluate(draft),
  };
}

const problems = ({
  draft,
  geometry,
  parts,
}: Pick<ReturnType<typeof settled>, "draft" | "geometry" | "parts">) =>
  clashes(draft, geometry, parts).map(({ message }) => message);

const cases = [
  ["runway", RUNWAY],
  ["VTOL", VTOL],
] as const;

describe.each(cases)("%s", (_, launch) => {
  test.each(TAILS)("a %s tail starts from a design that closes", (tail) => {
    const { draft, geometry, parts, result } = builtWith({ ...launch, tail });
    const open = fieldsOf(draft).filter((field) => problemWith(draft, field));
    expect(open.map(({ id }) => id)).toEqual([]);
    expect(result.status).toBe("ok");
    expect(problems({ draft, geometry, parts })).toEqual(
      problems(builtWith({ ...launch, tail: "body" }))
    );
    const plane = geometry.surfaces.find(({ vertical }) => !vertical)!;
    const [root, end] = plane.stations;
    expect((2 * end.y) / root.chord).toBeLessThan(10.1);
  });

  test.each(BOOMED)("one distance places all of a %s tail", (tail) => {
    const { draft } = builtWith({ ...launch, tail });
    for (const spacing of [0.9, 1.3]) {
      const moved = writeChoices(draft, { [BOOM_SPACING.id]: toText(spacing) });
      const geometry = geometryOf(moved);
      const parts = equipment(moved, geometry, null);
      const half = spacing / 2;
      const plane = geometry.surfaces.find(({ vertical }) => !vertical)!;
      const fin = geometry.surfaces.find(({ vertical }) => vertical);
      const end = plane.stations[plane.stations.length - 1];
      expect(end.y).toBeCloseTo(half, 6);
      if (fin) expect(fin.pairY).toBeCloseTo(half, 6);
      for (const part of parts.filter(liftsInHover))
        expect(Math.abs(part.point[1])).toBeCloseTo(half, 6);
      const tubes = boomTubes(parts, geometry.booms);
      expect(tubes).toHaveLength(2);
      for (const { from, to } of tubes) {
        expect(Math.abs(from[1])).toBeCloseTo(half, 6);
        expect(to[0]).toBeCloseTo(geometry.booms!.toX, 6);
        expect(to[2]).toBeCloseTo(geometry.booms!.z, 6);
      }
    }
  });
});

test.each(["u", "inverted-u"])(
  "the fins of a %s tail can reach below the booms",
  (tail) => {
    const { draft } = builtWith({ ...VTOL, tail });
    const whole = writeChoices(draft, {
      [BOOM_FIN.span.id]: "0.4",
      [BOOM_FIN.root.id]: "0.3",
      [BOOM_FIN.tip.id]: "0.2",
    });
    const lowered = writeChoices(whole, { [FIN_BELOW.id]: "25" });
    const [before, after] = [whole, lowered].map(geometryOf);
    const partOf = ({ surfaces }: typeof after, upright: boolean) =>
      surfaces.find(({ vertical }) => vertical === upright)!;
    const boomZ = after.booms!.z;
    expect(partOf(after, true).seatZ).toBeCloseTo(boomZ - 0.1, 12);
    const plane = partOf(after, false);
    const up = tail === "u" ? 0 : 0.3;
    expect(plane.seatZ).toBeCloseTo(boomZ + up, 12);
    expect(plane.stations[0].chord).toBeCloseTo(tail === "u" ? 0.275 : 0.2, 12);
    expect(exposedArea(partOf(after, true), null)).toBeCloseTo(
      exposedArea(partOf(before, true), null),
      12
    );

    const rudder = controlSurfaces(lowered, after, []).find(
      ({ id }) => id === "rudder"
    )!;
    expect(rudder.ends[0]).toBeCloseTo(0.1, 12);
  }
);

test("the share of the fin below the boom has to leave some above it", () => {
  const { draft } = builtWith({ ...RUNWAY, tail: "u" });
  const surfacesWith = (share: string) =>
    geometryOf(writeChoices(draft, { [FIN_BELOW.id]: share })).surfaces;
  expect(surfacesWith("100")).toEqual([]);
  expect(surfacesWith("0")).toEqual(geometryOf(draft).surfaces);
});

test("the tailplane meets the fins and an inverted V stands on its booms", () => {
  for (const tail of BOOMED) {
    const { geometry } = builtWith({ ...RUNWAY, tail });
    const { booms, surfaces, body } = geometry;
    const plane = surfaces.find(({ vertical }) => !vertical)!;
    const fin = surfaces.find(({ vertical }) => vertical);
    const outer = plane.stations[plane.stations.length - 1];
    const height = seatOf(plane, body).centre + outer.z;
    const top = booms!.z + (fin ? fin.stations[1].y : 0);
    expect(height).toBeCloseTo(tail === "inverted-u" ? top : booms!.z, 6);
    if (["inverted-v", "leaning"].includes(tail))
      expect(seatOf(plane, body).centre).toBeGreaterThan(booms!.z);
  }
});

test("a U-tail on the Decode-1 wing comes out near the real one", () => {
  const real = AIRFRAMES.find(({ id }) => id === "decode1")!;
  const { geometry } = builtWith({
    ...RUNWAY,
    tail: "u",
    outline: "straight",
    span: String(real.span),
    rootChord: String(real.chord),
    tipChord: String(real.chord),
    sweep: "0",
    propulsionType: "reciprocating",
    engineId: "dle20ra",
  });
  const [plane, fin] = geometry.surfaces;
  const within = (value: number, target: number) =>
    expect(Math.abs(value / target - 1)).toBeLessThan(0.1);
  within(2 * plane.stations[1].y, real.tailSpan);
  within(plane.stations[0].chord, real.tailChord);
  within(fin.stations[1].y, real.finHeight);
});

test("a V does the work of the tailplane and fin it replaces", () => {
  const plain = builtWith({ ...RUNWAY, tail: "body" }).geometry;
  const { geometry } = builtWith({ ...RUNWAY, tail: "v" });
  const sum = (key: "level" | "upright", { surfaces }: typeof plain) =>
    surfaces.reduce((total, part) => total + workingAreas(part)[key], 0);
  for (const key of ["level", "upright"] as const)
    expect(sum(key, geometry) / sum(key, plain)).toBeCloseTo(1, 1);
});

test("a study without a tail choice keeps its tailplane and fin", () => {
  const { draft, geometry } = builtWith(RUNWAY);
  expect(draft.choices.tail).toBeUndefined();
  expect(geometry.booms).toBeUndefined();
  expect(geometry.surfaces.map(({ id }) => id)).toEqual(["tailplane", "fin"]);
  expect(onBooms(draft)).toBe(false);
});

test("booms put the cruise motor behind the body, and it can move to the nose", () => {
  const { draft, geometry, parts } = builtWith({ ...RUNWAY, tail: "u" });
  const { body } = geometry;
  const xOf = (list: typeof parts) =>
    list.find(({ kind }) => kind === "motor")!.point[0];
  expect(pushes(draft)).toBe(true);
  expect(xOf(parts)).toBeGreaterThan(body!.noseX + body!.length - 0.05);
  const nose = changeEngineMount(draft, "tractor");
  expect(xOf(equipment(nose, geometry, null))).toBeLessThan(
    body!.noseX + 0.05
  );
});

describe.each(cases)("motors on the boom ends, %s", (kind, launch) => {
  const survey = DESIGNS.find(({ id }) => id === "vtol-survey")!.choices;
  const pair = (place: string) => {
    const open = kind === "VTOL"
      ? changeTail(
          createStudy("Test", { ...survey, motorCount: "2" }).draft,
          "leaning"
        )
      : builtWith({ ...launch, tail: "leaning", motorCount: "2" }).draft;
    const cleared = Object.fromEntries(
      Object.entries(open.choices).filter(([id]) => id !== BOOM_SPACING.id)
    );
    return settled(changeDrivePlace({ ...open, choices: cleared }, place));
  };

  test.each(["front", "rear"])("a %s pair sits on the booms", (place) => {
    const built = pair(place);
    const { geometry, parts } = built;
    const motors = parts.filter(({ kind: part }) => part === "motor");
    expect(motors).toHaveLength(2);
    const tubes = boomTubes(parts, geometry.booms);
    for (const motor of motors) {
      const { sizeMm, estimate, point, pusher } = motor;
      expect(Math.abs(point[1])).toBeCloseTo(geometry.booms!.y, 9);
      expect(point[2]).toBeCloseTo(geometry.booms!.z, 9);
      expect(Boolean(pusher)).toBe(place === "rear");
      const half = (sizeMm ?? estimate!.sizeMm)[0] / 2000;
      const tube = tubes.find(({ from }) => from[1] * point[1] > 0)!;
      if (place === "front")
        expect(tube.from[0]).toBeCloseTo(point[0] + half, 6);
      else expect(tube.to[0]).toBeCloseTo(point[0] - half, 6);
    }
    expect(problems(built)).toEqual(problems(pair("wing")));
  });

  test("the wing is still the usual place", () => {
    const built = pair("wing");
    const motors = built.parts.filter(({ kind: part }) => part === "motor");
    motors.forEach(({ boomEnd }) => expect(boomEnd).toBeUndefined());
  });
});

test("front motors turn ahead of the lift rotors and keep the hover level", () => {
  const survey = DESIGNS.find(({ id }) => id === "vtol-survey")!.choices;
  const { draft } = createStudy("Test", { ...survey, motorCount: "2" });
  const { parts } = settled(
    changeDrivePlace(changeTail(draft, "inverted-u"), "front")
  );
  const lifts = parts.filter(liftsInHover);
  const reach = lifts[0].propDiameterMm! / 2000;
  const foremost = Math.min(...lifts.map(({ point }) => point[0])) - reach;
  parts
    .filter(({ boomEnd }) => boomEnd)
    .flatMap(discsOf)
    .forEach(({ level }) => expect(level).toBeLessThan(foremost));
  const middle = lifts.reduce((sum, { point }) => sum + point[0], 0) / 4;
  const rest = parts.filter(
    ({ group, kg }) => kg && group !== "Lift rotors"
  );
  const mass = rest.reduce((sum, { kg }) => sum + kg!, 0);
  const balanced =
    rest.reduce((sum, { kg, point }) => sum + kg! * point[0], 0) / mass;
  expect(middle).toBeCloseTo(balanced, 2);
});

test("moving the motors drops the positions entered for the old place", () => {
  const { draft } = builtWith({ ...RUNWAY, tail: "u", motorCount: "2" });
  expect(draft.choices["equipment.motor0.x"]).toBeDefined();
  const moved = changeDrivePlace(draft, "rear");
  expect(moved.choices["equipment.motor0.x"]).toBeUndefined();
});

test.each(["body", "inverted-u", "inverted-v"])(
  "lift motors under the booms of a %s tail turn below them",
  (tail) => {
    const survey = DESIGNS.find(({ id }) => id === "vtol-survey")!.choices;
    const above = settled(changeTail(createStudy("Test", survey).draft, tail));
    const below = settled(changeLiftSide(above.draft, "below"));
    const heights = ({ parts, geometry }: typeof above) => {
      const [{ from }] = boomTubes(parts, geometry.booms);
      return parts
        .filter(liftsInHover)
        .flatMap(discsOf)
        .map(({ level }) => level - from[2]);
    };
    heights(above).forEach((z) => expect(z).toBeGreaterThan(0));
    heights(below).forEach((z) => expect(z).toBeLessThan(0));
    expect(problems(below)).toEqual([]);
    const ground = Math.min(
      ...below.parts
        .filter(({ kind }) => kind === "gear")
        .map(({ point, sizeMm }) => point[2] - sizeMm![2] / 2000)
    );
    const blades = below.parts
      .filter(liftsInHover)
      .flatMap(discsOf)
      .map(({ level }) => level);
    expect(ground).toBeLessThan(Math.min(...blades));
  }
);

test.each(TAILS)("a %s tail reaches the mesh and the CAD file", (tail) => {
  const { draft, geometry, parts } = builtWith({ ...RUNWAY, tail });
  const points = meshOf(geometry, geometry.thickness!).flat();
  expect(points.every((point) => point.every(Number.isFinite))).toBe(true);
  const assembly = cadAssembly({ draft, geometry, parts, issues: [] });
  const names = assembly.bodies.map(({ name }) => name);
  expect(names.includes("Tail boom, left")).toBe(tail !== "v");
  expect(names.includes("Fin, left")).toBe(["u", "inverted-u"].includes(tail));
  expect(() => cadStep(assembly)).not.toThrow();
  const controls = controlSurfaces(draft, geometry, parts);
  expect(controls.some(({ label }) => /ruddervator/i.test(label))).toBe(
    ["v", "inverted-v", "leaning"].includes(tail)
  );
});

test("leaning tails stand apart in every drawing and calculation", () => {
  const { draft, geometry, parts } = builtWith({ ...RUNWAY, tail: "leaning" });
  const wide = writeChoices(draft, { vTailGap: "40" });
  const shape = geometryOf(wide);
  const [tail] = shape.surfaces;
  const inner = 0.4 * shape.booms!.y;
  expect(tail.stations[0].y).toBeCloseTo(inner, 12);
  const points = partFaces(shape, shape.thickness!)
    .find(({ id }) => id === tail.id)!
    .faces.flat();
  expect(Math.min(...points.map(([, y]) => Math.abs(y)))).toBeCloseTo(inner, 9);
  expect(outlinesOf({ ...shape, wing: null, body: null })).toHaveLength(2);

  const strips = solveLattice(shape)!.strips.filter(
    ({ surface }) => surface === tail.id
  );
  expect(Math.min(...strips.map(({ y }) => y))).toBeGreaterThan(inner);
  const controls = controlSurfaces(wide, shape, []);
  const mixed = controls.find(({ on }) => on.id === tail.id)!;
  expect(mixed.ends[0]).toBeCloseTo(inner, 12);
  const ribs = {
    material: RIB_MATERIALS[0],
    gapsMm: [100, 100] as [number, number],
    thicknessMm: 2,
  };
  const plan = ribPlan(tail, null, [], ribs, mixed);
  if (plan.status !== "ok") throw new Error(plan.message);
  expect(plan.places[0]).toBeGreaterThan(inner);

  const names = cadAssembly({ draft, geometry, parts, issues: [] }).bodies.map(
    ({ name }) => name
  );
  expect(names).toEqual(
    expect.arrayContaining(["Leaning tail, left", "Leaning tail, right"])
  );
});

test("leaning tails start clear of the rear lift rotors", () => {
  const { draft, geometry, parts } = builtWith({ ...VTOL, tail: "leaning" });
  expect(rotorWarnings(geometry, parts, draft)).toEqual([]);
});

test("the gap has to leave room for two tails", () => {
  const { draft } = builtWith({ ...RUNWAY, tail: "leaning" });
  for (const vTailGap of ["0", "100"])
    expect(geometryOf(writeChoices(draft, { vTailGap })).surfaces).toEqual([]);
});

test("leaning tails keep the area and slope of the V they replace", () => {
  const areas = ["inverted-v", "leaning"].map((tail) =>
    workingAreas(builtWith({ ...RUNWAY, tail }).geometry.surfaces[0])
  );
  expect(areas[1].level / areas[0].level).toBeCloseTo(1, 1);
  expect(areas[1].upright / areas[0].upright).toBeCloseTo(1, 1);
});

test("a design compared by shape brings its tail and booms", () => {
  const plain = builtWith(RUNWAY).draft;
  const boomed = builtWith({ ...RUNWAY, tail: "inverted-u" }).draft;
  expect(geometryOf(withShapeOf(plain, boomed)).wettedM2).toBeCloseTo(
    geometryOf(boomed).wettedM2!,
    6
  );
  expect(geometryOf(withShapeOf(boomed, plain)).booms).toBeUndefined();
});

test("only the inner lift booms extend to the tail with eight rotors", () => {
  const { parts, geometry } = builtWith({
    ...VTOL,
    tail: "inverted-u",
    liftBooms: "two",
  });
  const tubes = boomTubes(parts, geometry.booms);
  expect(parts.filter(liftsInHover)).toHaveLength(8);
  expect(tubes).toHaveLength(4);
  for (const i of [0, 1]) {
    expect(tubes[i].to[0]).toBeCloseTo(geometry.booms!.toX);
    const outer = tubes[i + 2];
    expect(Math.abs(outer.from[1])).toBeGreaterThan(Math.abs(tubes[i].from[1]));
    expect(outer.to[0]).toBeCloseTo(
      parts.find(({ id }) => id === (i ? "lift7" : "lift5"))!.point[0]
    );
  }
});
