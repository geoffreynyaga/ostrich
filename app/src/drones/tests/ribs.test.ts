import { cadAssembly } from "../model/cad";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { readRibs, ribCount, ribsKg, type Ribs } from "../model/ribs";
import { createStudy } from "../model/study";

const design = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const { draft } = createStudy("Ribs", design.choices);
const geometry = geometryOf(draft);
const wing = geometry.wing!;
const { ribs } = readRibs(draft) as { ribs: Ribs };

test("the rib count matches Gudmundsson Example 6-4", () => {
  const stations = [0, 45.6 / 2].map((y) => ({ y, x: 0, z: 0, chord: 2.85 }));
  // INT(45.6 / 2.85) + 1 = 17 ribs in each half.
  expect(ribCount({ ...wing, stations }).count).toBe(17);
  // The survey wing has a ratio of 8.9997, which counts as 9.
  expect(ribCount(wing).count).toBe(10);
});

test("rib mass is the section area less the spar hole, times the plate", () => {
  // The area of a NACA four-digit section of chord c is 0.6851 t c², and the
  // section drawn here has the same shape. The spar is 20 mm across.
  const { chord } = wing.stations[0];
  const area = 0.6851 * geometry.thickness! * chord ** 2 - Math.PI * 0.01 ** 2;
  const plate = area * (ribs.thicknessMm / 1000) * ribs.material.density;
  const found = ribsKg(draft, wing, geometry.thickness!, [0.5, 1], ribs);
  expect(Math.abs(found / (4 * plate) - 1)).toBeLessThan(0.01);
});

test.each([
  ["runaway counts", { ribGapBody: "0.01", ribGapTip: "0.01", ribThickness: "0.005" }, "Too many ribs"],
  ["a spar wider than the wing", { sparOuter: "80" }, "spar does not fit through every rib"],
])("the export leaves out ribs with %s and says why", (_, changes, reason) => {
  const changed = writeChoices(draft, changes);
  const { bodies, checks } = cadAssembly({
    draft: changed,
    geometry,
    parts: equipment(draft, geometry, null),
    issues: [],
  });
  expect(bodies.some(({ name }) => name.startsWith("Wing rib"))).toBe(false);
  expect(checks.join()).toContain(reason);
});
