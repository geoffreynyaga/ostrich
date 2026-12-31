import { boomTubes } from "../model/boom";
import { geometryOf, workingAreas } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import {
  enteredAxes,
  equipment,
  placement,
  setupId,
} from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { liftsInHover } from "../model/hover";
import { clashes } from "../model/packaging";
import {
  changeDrivePlace,
  changeLiftSide,
  changeTail,
} from "../model/powerSystem";
import { discsOf } from "../model/propellerClearance";
import { AIRFRAMES } from "../model/referenceAirframes";
import { confirmStarts, openStarts, startsOf } from "../model/starts";
import { createStudy, type Draft } from "../model/study";
import { testStudy } from "./renderDrones";

const RUNWAY = { launch: "catapult", landing: "net" };
const VTOL = {
  launch: "vtol",
  lift: "separate",
  propellerStop: "clear",
  gearClearance: "50",
};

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

test("motors on the front boom ends turn ahead of the lift rotors and keep the hover level", () => {
  const { choices } = DESIGNS.find(({ id }) => id === "vtol-survey")!;
  const { draft } = createStudy("Test", { ...choices, motorCount: "2" });
  const { geometry, parts } = settled(
    changeDrivePlace(changeTail(draft, "inverted-u"), "front")
  );
  const lifts = parts.filter(liftsInHover);
  const reach = lifts[0].propDiameterMm! / 2000;
  const foremost = Math.min(...lifts.map(({ point }) => point[0])) - reach;
  const motors = parts.filter(({ kind }) => kind === "motor");
  expect(motors).toHaveLength(2);
  for (const motor of motors) {
    expect(Math.abs(motor.point[1])).toBeCloseTo(geometry.booms!.y, 9);
    const [disc] = discsOf(motor);
    expect(disc.level).toBeLessThan(foremost);
  }
  const middle = lifts.reduce((sum, { point }) => sum + point[0], 0) / 4;
  const rest = parts.filter(
    ({ group, kg }) => kg && group !== "Lift rotors"
  );
  const mass = rest.reduce((sum, { kg }) => sum + kg!, 0);
  const balanced =
    rest.reduce((sum, { kg, point }) => sum + kg! * point[0], 0) / mass;
  expect(middle).toBeCloseTo(balanced, 2);
});

test("lift motors under the booms clear the ground and every other part", () => {
  const { choices } = DESIGNS.find(({ id }) => id === "vtol-survey")!;
  const above = settled(
    changeTail(createStudy("Test", choices).draft, "inverted-u")
  );
  const { draft, geometry, parts } = settled(
    changeLiftSide(above.draft, "below")
  );
  expect(clashes(draft, geometry, parts)).toEqual([]);
  const discs = parts.filter(liftsInHover).flatMap(discsOf);
  const [{ from }] = boomTubes(parts, geometry.booms);
  const ground = Math.min(
    ...parts
      .filter(({ kind }) => kind === "gear")
      .map(({ point, sizeMm }) => point[2] - sizeMm![2] / 2000)
  );
  expect(discs).toHaveLength(4);
  for (const { level } of discs) {
    expect(level).toBeLessThan(from[2]);
    expect(level).toBeGreaterThan(ground);
  }
});

test("only the inner lift booms extend to the tail with eight rotors", () => {
  const { parts, geometry } = builtWith({
    ...VTOL,
    tail: "inverted-u",
    liftBooms: "two",
  });
  const lifts = parts.filter(liftsInHover);
  expect(lifts).toHaveLength(8);
  const tubes = boomTubes(parts, geometry.booms);
  expect(tubes).toHaveLength(4);
  for (const side of [-1, 1]) {
    const [inner, outer] = tubes
      .filter(({ from }) => Math.sign(from[1]) === side)
      .sort((a, b) => Math.abs(a.from[1]) - Math.abs(b.from[1]));
    expect(inner.to[0]).toBeCloseTo(geometry.booms!.toX);
    const onOuter = lifts.filter(
      ({ point }) => Math.abs(point[1] - outer.from[1]) < 1e-6
    );
    expect(outer.to[0]).toBeCloseTo(
      Math.max(...onOuter.map(({ point }) => point[0]))
    );
  }
});
