import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { GRAVITY_MPS2 } from "../../domain/constants";
import { cadAssembly } from "../model/cad";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { dragBuildup } from "../model/dragBuildup";
import { equipment } from "../model/equipment";
import { evaluate, type Evaluation } from "../model/evaluate";
import { legLoad, readGear } from "../model/landingGear";
import type { Face } from "../model/mesh";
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
  const { draft } = testStudy({ ...base, ...changes });
  const geometry = geometryOf(draft);
  const result = evaluate(draft) as Evaluation;
  expect(result.status).toBe("ok");
  const parts = equipment(draft, geometry, result);
  const reading = readGear(draft, geometry, parts, result);
  return { draft, geometry, result, parts, reading };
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

test("the gear holds the lowest point clear of the ground once every entry is in", () => {
  const level = aircraft();
  expect(planOf(level).lowest.name).toBe("Belly");
  expect(pairsOf(level)[0].heightM).toBeCloseTo(0.03, 9);
  expect(found(level, "propeller-ground")).toBe("warning");

  // The propeller of the survey aircraft reaches 128.6 mm below the belly.
  const any = aircraft({ propellerStop: "any" });
  expect(planOf(any).lowest.name).toBe("Cruise propeller");
  expect(pairsOf(any)[0].heightM * 1000).toBeCloseTo(128.6 + 30, 1);
  const legs = aircraft(LEGS);
  const { strokeM } = planOf(legs);
  expect(strokeM).toBeGreaterThan(0.01);
  expect(pairsOf(legs)[0].heightM).toBeCloseTo(0.1286 + 0.03 + strokeM, 6);

  // Ground clearance alone is insufficient if both legs sit behind the balance point.
  expect(found(legs, "gear-stance")).toBe("met");
  const unstable = aircraft({
    "equipment.gearFront.x": "200",
    "equipment.gearRear.x": "500",
  });
  expect(found(unstable, "gear-stance")).toBe("not-met");

  const open = aircraft({}, without("gearClearance") as typeof SURVEY);
  expect(open.reading.status).toBe("open");
  expect(pairsOf(open)).toEqual([]);
  const thin = aircraft({ ...LEGS, legThickness: "1" });
  expect(pairsOf(thin)).toEqual([]);
  expect(found(thin, "landing-gear")).toBe("not-met");
});

test("the gear adds drag and takes its mass from the airframe, not the battery", () => {
  const legs = aircraft(LEGS);
  const bare = aircraft({}, without(...Object.keys(LEGS)) as typeof SURVEY);
  expect(pairsOf(bare)).toEqual([]);
  for (const key of ["takeoffKg", "batteryKg"] as const)
    expect(legs.result[key]).toBeCloseTo(bare.result[key], 9);
  expect(legs.result.energy.usableWh).toBeCloseTo(
    bare.result.energy.usableWh,
    9
  );
  const kg = legs.parts.reduce((sum, part) => sum + part.kg!, 0);
  expect(kg).toBeCloseTo(legs.result.takeoffKg, 9);

  const drag = ({ draft, result }: Aircraft) => {
    const built = dragBuildup(draft, result);
    if (built.status !== "ok") throw new Error(built.message);
    return built.totalCd0;
  };
  expect(drag(legs)).toBeGreaterThan(drag(bare));

  const heavy = { legMaterial: "aluminium", legThickness: "10" };
  expect(found(aircraft({ ...LEGS, ...heavy }), "gear-mass")).toBe("not-met");
  const behind = aircraft({
    "equipment.gearFront.x": "200",
    "equipment.gearRear.x": "500",
  });
  expect(found(behind, "gear-stance")).toBe("not-met");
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
