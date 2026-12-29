import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { GRAVITY_MPS2 } from "../../domain/constants";
import { cadAssembly } from "../model/cad";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { dragBuildup } from "../model/dragBuildup";
import { balance, equipment } from "../model/equipment";
import { evaluate, flightInputs, type Evaluation } from "../model/evaluate";
import {
  GEAR,
  GEAR_CLEARANCE,
  gearFields,
  LEG_THICKNESS,
  legLoad,
  PROPELLER_STOP,
  readGear,
  standsOf,
} from "../model/landingGear";
import type { Face, Point } from "../model/mesh";
import { problemWith } from "../model/requirements";
import { startsOf } from "../model/starts";
import { studyFile } from "../model/studyFile";
import { TUBE_MATERIALS } from "../model/tube";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

const SURVEY = DESIGNS.find(({ id }) => id === "vtol-survey")!.choices;
const LEGS = {
  landingGear: "legs",
  propellerStop: "any",
  gearClearance: "30",
  touchdownSpeed: "1.5",
  legAngle: "35",
  legWidth: "40",
  legThickness: "3",
  legMaterial: "carbon",
};
const without = (...ids: string[]) =>
  Object.fromEntries(
    Object.entries(SURVEY).filter(([id]) => !ids.includes(id))
  );

function aircraft(changes: Record<string, string> = {}, base = SURVEY) {
  const study = testStudy({ ...base, ...changes });
  const { draft } = study;
  const geometry = geometryOf(draft);
  const result = evaluate(draft) as Evaluation;
  expect(result.status).toBe("ok");
  const loads = [false, true].map((landing) =>
    equipment(draft, geometry, result, landing)
  );
  const [parts] = loads;
  const reading = readGear(draft, geometry, parts, result);
  const cgs = loads.map(balance);
  return { study, draft, geometry, result, loads, parts, reading, cgs };
}
type Aircraft = ReturnType<typeof aircraft>;
const planOf = ({ reading }: Aircraft) => {
  if (reading.status !== "ok") throw new Error(JSON.stringify(reading));
  return reading.plan;
};
const pairsOf = ({ parts }: Aircraft) =>
  parts.flatMap(({ gear }) => gear ?? []);
const found = ({ result }: Aircraft, id: string) =>
  result.evidence.find((item) => item.id === id)?.finding;

test("the survey propeller reaches 128.6 mm below the belly", () => {
  const plan = planOf(aircraft());
  expect((plan.bellyZ - plan.propellerZ!) * 1000).toBeCloseTo(128.6, 1);
});

test("a propeller that stops level leaves the belly as the lowest point", () => {
  const level = aircraft();
  expect(planOf(level).lowest.name).toBe("Belly");
  expect(pairsOf(level)[0].heightM).toBeCloseTo(0.03, 9);
  expect(found(level, "propeller-ground")).toBe("warning");

  const any = aircraft({ propellerStop: "any" });
  expect(planOf(any).lowest.name).toBe("Cruise propeller");
  expect(pairsOf(any)[0].heightM * 1000).toBeCloseTo(128.6 + 30, 1);
  expect(found(any, "propeller-ground")).toBe("met");
});

test("fins that reach below the booms make the landing gear taller", () => {
  const tail = {
    tail: "u",
    boomSpacing: "0.9",
    boomFinSpan: "0.6",
    boomFinRoot: "0.2",
    boomFinTip: "0.2",
    boomFinSweep: "0",
    boomFinPosition: "1",
  };
  const above = planOf(aircraft(tail));
  const below = planOf(aircraft({ ...tail, boomFinBelow: "50" }));
  expect(below.lowest.name).toBe("Fin");
  expect(below.groundZ).toBeCloseTo(below.lowest.z - 0.03, 9);
  expect(below.groundZ).toBeLessThan(above.groundZ);
});

test("legs are as tall as the reach, the clearance and their own bend", () => {
  const legs = aircraft(LEGS);
  const plan = planOf(legs);
  expect(plan.strokeM).toBeGreaterThan(0.01);
  expect(pairsOf(legs)[0].heightM).toBeCloseTo(
    0.1286 + 0.03 + plan.strokeM,
    6
  );
  expect(plan.strokeM).toBeCloseTo(
    Math.max(...pairsOf(legs).map(({ load }) => load!.strokeM)),
    6
  );
});

test("a leg bends as Raymer's solid spring and stops the landing", () => {
  const [material] = TUBE_MATERIALS;
  const plate = { angleDeg: 30, widthMm: 40, thicknessMm: 5, material };
  const [massKg, speed] = [2, 1.5];
  const load = legLoad(plate, 0.2, massKg, speed);
  const l = 0.2 / Math.cos(Math.PI / 6);
  const inertia = (0.04 * 0.005 ** 3) / 12;
  const bend =
    (load.forceN * 0.25 * l ** 3) / (3 * material.modulusGpa * 1e9 * inertia);
  expect(load.lengthM).toBeCloseTo(l, 9);
  expect(load.strokeM).toBeCloseTo(bend, 9);
  expect((load.forceN * load.strokeM) / 2).toBeCloseTo(
    (massKg * speed ** 2) / 2,
    9
  );
  const stressPa = (load.forceN * 0.5 * l * 0.0025) / inertia;
  expect(load.stressMpa).toBeCloseTo(stressPa / 1e6, 6);
  expect(load.used).toBeCloseTo((1.5 * load.stressMpa) / 570, 9);
  // Set down gently, a leg still carries the weight.
  expect(legLoad(plate, 0.2, massKg, 0.001).forceN).toBeCloseTo(
    massKg * GRAVITY_MPS2,
    9
  );
});

test("the suggested thickness is the first whole millimetre that holds", () => {
  const thinnest = planOf(aircraft(LEGS)).thinnestMm!;
  const at = (mm: number) => aircraft({ ...LEGS, legThickness: String(mm) });
  expect(found(at(thinnest), "gear-strength")).toBe("met");
  const thinner = at(thinnest - 1);
  expect(
    thinner.reading.status === "failed" ||
      found(thinner, "gear-strength") === "not-met"
  ).toBe(true);
});

test("a leg too thin for the method gives no landing gear", () => {
  const thin = aircraft({ ...LEGS, legThickness: "1" });
  expect(thin.reading.status).toBe("failed");
  expect(pairsOf(thin)).toEqual([]);
  expect(found(thin, "landing-gear")).toBe("not-met");
});

test("nothing is worked out while an entry is missing or unconfirmed", () => {
  for (const id of [PROPELLER_STOP.id, GEAR_CLEARANCE.id]) {
    const open = aircraft({}, without(id) as typeof SURVEY);
    expect(open.reading).toMatchObject({ status: "open" });
    expect(pairsOf(open)).toEqual([]);
    expect(found(open, "landing-gear")).toBe("not-checked");
  }
  const { draft, geometry, result } = aircraft();
  const provisional = { ...draft, provisional: [GEAR_CLEARANCE.id] };
  expect(
    equipment(provisional, geometry, result).some(({ gear }) => gear)
  ).toBe(false);
  expect(
    readGear(
      draft,
      geometry,
      equipment(draft, geometry, null),
      null
    )
  ).toMatchObject({ needs: expect.arrayContaining(["the takeoff mass"]) });
});

test("the start follows the cruise engine, and the clearance has none", () => {
  const bare = without(GEAR.id, PROPELLER_STOP.id, GEAR_CLEARANCE.id);
  const electric = startsOf(testStudy(bare).draft).byId;
  expect(electric.get(GEAR.id)?.value).toBe("studs");
  const petrol = startsOf(
    testStudy({
      ...bare,
      propulsionType: "reciprocating",
      engineId: "dle55ra",
    }).draft
  ).byId;
  expect(petrol.get(GEAR.id)?.value).toBe("legs");
  for (const starts of [electric, petrol])
    for (const id of [GEAR_CLEARANCE.id, PROPELLER_STOP.id, LEG_THICKNESS.id])
      expect(starts.has(id)).toBe(false);
});

test("only the entries in use are asked for", () => {
  const ids = (changes: Record<string, string>) =>
    gearFields(testStudy({ ...SURVEY, ...changes }).draft).map(({ id }) => id);
  expect(ids({})).toEqual([GEAR.id, PROPELLER_STOP.id, GEAR_CLEARANCE.id]);
  expect(ids(LEGS)).toHaveLength(8);
  expect(ids({ propulsionType: "reciprocating" })).not.toContain(
    PROPELLER_STOP.id
  );
  expect(ids({ lift: "tilt" })).not.toContain(PROPELLER_STOP.id);
  expect(ids({ launch: "hand" })).toEqual([]);
});

test.each(["0", "-3", "", "flat"])("a clearance of '%s' is refused", (text) => {
  const { draft } = testStudy({ ...SURVEY, gearClearance: text });
  expect(problemWith(draft, GEAR_CLEARANCE)).not.toBeNull();
});

test("the gear takes its mass from the subsystems share", () => {
  for (const changes of [{}, LEGS]) {
    const made = aircraft(changes);
    const kg = made.parts.reduce((sum, part) => sum + part.kg!, 0);
    expect(kg).toBeCloseTo(made.result.takeoffKg, 9);
    const gear = made.parts.filter((part) => part.gear);
    expect(gear.reduce((sum, part) => sum + part.kg!, 0)).toBeCloseTo(
      planOf(made).kg,
      9
    );
  }
  const heavy = aircraft({
    ...LEGS,
    legMaterial: "aluminium",
    legThickness: "10",
  });
  expect(found(heavy, "gear-mass")).toBe("not-met");
});

test("the feet stay in place between launch and landing", () => {
  const { loads } = aircraft({
    payloadEvent: "deliver",
    deliveredMass: "1",
    ...LEGS,
  });
  const [launch, landing] = loads.map((parts) =>
    parts.filter(({ gear }) => gear).map(({ point, kg }) => ({ point, kg }))
  );
  expect(landing).toEqual(launch);
});

test("the lean before tipping follows the feet and the balance point", () => {
  const legs = aircraft(LEGS);
  const [front, rear] = legs.parts.filter(({ gear }) => gear);
  const cg: Point = [(front.point[0] + rear.point[0]) / 2, 0, 0];
  const stands = standsOf(legs.parts, [cg])!;
  const height = -planOf(legs).groundZ;
  const half = (rear.point[0] - front.point[0]) / 2;
  const degrees = (room: number) =>
    (Math.atan2(room, height) * 180) / Math.PI;
  expect(stands.forwardDeg).toBeCloseTo(degrees(half), 9);
  expect(stands.aftDeg).toBeCloseTo(degrees(half), 9);
  expect(stands.sideDeg).toBeCloseTo(
    degrees((front.gear!.footM + rear.gear!.footM) / 2),
    9
  );
  expect(found(legs, "gear-stance")).toBe("met");
  expect(found(aircraft(), "gear-stance")).toBe("warning");
  const behind = aircraft({
    "equipment.gearFront.x": "200",
    "equipment.gearRear.x": "500",
  });
  expect(found(behind, "gear-stance")).toBe("not-met");
});

test("the gear adds drag, and changing it leaves the flight inputs alone", () => {
  const { draft, result } = aircraft(LEGS);
  const item = (with_: Evaluation | null) => {
    const drag = dragBuildup(draft, with_);
    return drag.status === "ok"
      ? drag.items.find(({ id }) => id === "landing-gear")
      : undefined;
  };
  expect(item(null)).toBeUndefined();
  expect(item(result)!.cd0).toBeGreaterThan(0);
  expect(flightInputs(draft)).toEqual(
    flightInputs(testStudy(without(...Object.keys(LEGS))).draft)
  );
});

const volumeOf = (faces: Face[]) =>
  faces.reduce(
    (sum, [a, ...rest]) =>
      rest.slice(1).reduce((part, c, i) => {
        const b = rest[i];
        const cross = [
          b[1] * c[2] - b[2] * c[1],
          b[2] * c[0] - b[0] * c[2],
          b[0] * c[1] - b[1] * c[0],
        ];
        return part + a.reduce((dot, n, axis) => dot + n * cross[axis], 0) / 6;
      }, sum),
    0
  );

test("CAD holds each bent plate as one closed solid with its mass", () => {
  const made = aircraft(LEGS);
  const { draft, geometry, parts } = made;
  const { bodies } = cadAssembly({ draft, geometry, parts, issues: [] });
  const [material] = TUBE_MATERIALS;
  for (const part of parts.filter(({ gear }) => gear)) {
    const { faces } = bodies.find(({ name }) => name === part.name)!;
    const edges = new Map<string, number>();
    for (const face of faces)
      face.forEach((from, i) => {
        const ends = [from, face[(i + 1) % face.length]].map((point) =>
          point.map((n) => n.toFixed(6)).join()
        );
        const key = ends.join(" ");
        edges.set(key, (edges.get(key) ?? 0) + 1);
      });
    for (const [key, times] of edges) {
      expect(times).toBe(1);
      expect(edges.has(key.split(" ").reverse().join(" "))).toBe(true);
    }
    expect((volumeOf(faces) / 1e9) * material.density).toBeCloseTo(part.kg!, 9);
  }
});

test("CAD holds four studs, and the study file describes them", () => {
  const { study, draft, geometry, parts, result } = aircraft();
  const { bodies, checks } = cadAssembly({
    draft,
    geometry,
    parts,
    issues: [],
  });
  expect(bodies.filter(({ name }) => /studs/.test(name))).toHaveLength(4);
  expect(checks.join()).toContain("Landing studs");
  const { derived } = studyFile(study, startsOf(draft), result);
  expect(derived!.landingGear).toMatchObject({
    type: "studs",
    clearanceMm: 30,
    pairs: [{ id: "gearFront" }, { id: "gearRear" }],
  });
  expect(derived!.notModelled).not.toContain("landing gear");
});

test("the panel sizes bent legs", async () => {
  const user = userEvent.setup();
  const open = testStudy({ ...SURVEY, ...LEGS, legThickness: "" });
  renderDrones("/equipment", open);
  await user.click(await screen.findByRole("button", { name: "Landing gear" }));
  expect(screen.getByText("Needs plate thickness.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /^Use \d+ mm$/ }));
  expect(await screen.findByText("Propeller below belly")).toBeInTheDocument();
  expect(screen.getByText("128.6 mm")).toBeInTheDocument();
  expect(screen.getByText(/Strength used/)).toBeInTheDocument();
});
