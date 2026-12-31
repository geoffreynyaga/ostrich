import { cadAssembly, cadManifest, type CadInput } from "../model/cad";
import { cadDrawing } from "../model/cadDrawing";
import { cadStep } from "../model/cadStep";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment, setupId, type Part } from "../model/equipment";
import { referenceDimensions } from "../model/referenceAirframes";
import { readStudyFile } from "../model/revisions";
import { createStudy } from "../model/study";
import { FLYING_WING } from "./fixtures";
import { boundsOf, readStep } from "./stepFile";

const battery: Part = {
  id: "battery",
  name: "Main battery",
  kind: "battery",
  group: "Battery",
  point: [-0.123, 0.008, 0.032],
  kg: 1.3,
  provisional: false,
  invalid: false,
  sizeMm: [160, 45, 50],
  propDiameterMm: null,
};

function example(): CadInput {
  const { draft } = createStudy("CAD test");
  draft.choices = {
    ...FLYING_WING,
    layout: "conventional",
    referenceAirframe: "decode1",
    airfoilDesignation: "clark-y",
  };
  for (const [field, entry] of referenceDimensions(draft)!)
    draft.choices[field.id] = String(entry.value);
  Object.assign(draft.choices, {
    tipChord: "0.2",
    sweep: "15",
    dihedral: "4",
    finSweep: "10",
    tailplaneSweep: "9",
    equipmentSetup: setupId(draft),
  });
  return {
    draft,
    geometry: geometryOf(draft),
    parts: [battery],
    issues: ["Check cable access."],
  };
}

test("STEP places a swept aircraft and its equipment as closed solids in millimetres", () => {
  const assembly = cadAssembly(example());
  const step = cadStep(assembly);
  const { entities, refs, pointsOf, solids } = readStep(step);
  expect(solids.sort()).toEqual([
    "Fin",
    "Fuselage",
    "Main battery",
    "Tailplane",
    "Wing, left",
    "Wing, right",
  ]);
  expect(step).toContain("SI_UNIT(.MILLI.,.METRE.)");
  expect(step.match(/NEXT_ASSEMBLY_USAGE_OCCURRENCE/g)).toHaveLength(6);
  expect(refs(step).every((id) => entities.has(id))).toBe(true);

  const pack = boundsOf(pointsOf("Main battery"));
  expect(pack.min).toEqual([-80, -22.5, -25]);
  expect(pack.max).toEqual([80, 22.5, 25]);
  const places = [...entities.values()].flatMap((text) => {
    const at = /^ITEM_DEFINED_TRANSFORMATION\('','',#\d+,(#\d+)\)/.exec(text);
    if (!at) return [];
    const [origin] = refs(entities.get(at[1])!);
    const [, triple] = /\(([^()]*)\)\)/.exec(entities.get(origin!)!)!;
    return [triple.split(",").map(Number)];
  });
  expect(places).toContainEqual([-123, 8, 32]);

  // A closed solid uses every edge once in each direction.
  const uses = new Map<string, string[]>();
  for (const text of entities.values()) {
    const edge = /ORIENTED_EDGE\('',\*,\*,(#\d+),\.(T|F)\.\)/.exec(text);
    if (edge) uses.set(edge[1], [...(uses.get(edge[1]) ?? []), edge[2]]);
  }
  expect(uses.size).toBe(step.match(/EDGE_CURVE\(/g)?.length);
  for (const directions of uses.values())
    expect(directions.sort()).toEqual(["F", "T"]);
});

test("the editable manifest round trips and the drawing reports projected span in mm", async () => {
  const input = example();
  const assembly = cadAssembly(input);
  const file = cadManifest(
    { ...createStudy("Test"), draft: input.draft },
    assembly
  );
  expect(file.cad.openChecks).toContain("Check cable access.");
  expect(file.cad.components[0].centreMm).toEqual([-123, 8, 32]);
  const imported = await readStudyFile(JSON.stringify(file));
  expect(imported.draft).toEqual(input.draft);
  const svg = new DOMParser().parseFromString(
    cadDrawing(input.geometry, assembly),
    "image/svg+xml"
  );
  expect(svg.querySelector("parsererror")).toBeNull();
  expect(svg.documentElement.textContent).toContain("Wing span 2948.3");
});

test("nothing unconfirmed reaches CAD", () => {
  const unsettled = example();
  unsettled.draft.provisional = ["span"];
  expect(() => cadAssembly(unsettled)).toThrow(/Confirm Span/);

  const input = example();
  const estimate = cadAssembly({
    ...input,
    parts: [{ ...battery, provisional: true }],
  });
  expect(estimate.bodies.map(({ name }) => name)).not.toContain("Main battery");
  expect(estimate.checks.join()).toContain("Main battery omitted");

  // Another motor makes the confirmed layout out of date.
  input.draft.choices.motorCount = "3";
  expect(cadAssembly(input).components[0].omitted).toBe("Unconfirmed layout");
});

const vtol = (changes: Record<string, string> = {}): CadInput => {
  const design = DESIGNS.find(({ id }) => id === "vtol-survey")!;
  const { draft } = createStudy("VTOL", { ...design.choices, ...changes });
  const geometry = geometryOf(draft);
  return {
    draft,
    geometry,
    parts: equipment(draft, geometry, null),
    issues: [],
  };
};

test("each boom is a hollow tube from the front lift motor to the rear one", () => {
  const input = vtol();
  const { pointsOf, radiiOf, solids } = readStep(cadStep(cadAssembly(input)));
  const booms = solids.filter((name) => /boom/.test(name));
  expect(booms.sort()).toEqual(["Lift boom, left", "Lift boom, right"]);
  const xs = input.parts
    .filter(({ kind }) => kind === "lift")
    .map(({ point }) => point[0] * 1000);
  for (const name of booms) {
    // A 25 mm tube with a 1.4 mm wall.
    expect(radiiOf(name).sort((a, b) => a - b)).toEqual([
      expect.closeTo(11.1, 6),
      expect.closeTo(12.5, 6),
    ]);
    const { min, max } = boundsOf(pointsOf(name));
    expect(max[0] - min[0]).toBeCloseTo(Math.max(...xs) - Math.min(...xs), 3);
  }
  const { bodies, checks } = cadAssembly(vtol({ boomOuter: "" }));
  expect(bodies.some(({ name }) => /boom/.test(name))).toBe(false);
  expect(checks).toContain(
    "Lift booms omitted from CAD. Boom size not confirmed."
  );
});
