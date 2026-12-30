import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { stationsOf } from "../model/geometry";
import { clashes } from "../model/packaging";
import { fieldsOf } from "../model/requirements";
import {
  readSpar,
  SPAR_MATERIAL,
  sparFields,
  sparLoad,
  sparRoom,
} from "../model/spar";
import { createStudy } from "../model/study";
import { TUBE_MATERIALS } from "../model/tube";
import { loadIn, solveLattice } from "../model/vortexLattice";

const design = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const { draft } = createStudy("Spar", design.choices);
const { wing, thickness, areaM2, ...rest } = geometryOf(draft);
const lattice = solveLattice({ wing, thickness, areaM2, ...rest })!;

// Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 14.2. The
// VTOL survey template has the wing of that aircraft, whose centreline-held
// spar bends by 0.292 m and reaches 420.7 MPa at 4 g on 48.77 N·m in level flight.
test("the spar bends as the published wing does", () => {
  const tube = { outerMm: 20, wallMm: 2, material: TUBE_MATERIALS[0] };
  const through = geometryOf(writeChoices(draft, { wingHold: "tube" })).wing!;
  const load = loadIn(lattice, areaM2!, 100, 0.5);
  const scale = 48.77 / load.rootBendingNm;
  const found = sparLoad(
    tube,
    through,
    lattice.strips,
    load.newtonsPerMetre.map((n) => n * scale),
    4
  );
  expect(found.stressMpa).toBeCloseTo(420.7, -0.5);
  expect(Math.abs(found.tipMm / 292 - 1)).toBeLessThan(0.1);
});

test("the least depth of a tapered wing is at its tip", () => {
  const { draft: tapered } = createStudy("Tapered", {
    ...design.choices,
    tipChord: "0.1",
  });
  const plan = geometryOf(tapered);
  const { y, depthMm } = sparRoom(plan.wing!, plan.thickness!);
  expect(y).toBeCloseTo(plan.spanM! / 2, 6);
  // A 15% section is close to its full depth at a quarter of the chord.
  expect(depthMm).toBeGreaterThan(0.95 * 15);
  expect(depthMm).toBeLessThanOrEqual(15);
});

test("inclined wings reduce the spar diameter that fits symmetrically for dihedral and anhedral", () => {
  const makeWing = (dihedralDeg: number) => ({
    ...wing!,
    airfoil: "0012",
    stations: stationsOf({ x: 0, chord: 0.4 }, [
      { y: 1, chord: 0.2, sweepDeg: 0, dihedralDeg },
    ]),
  });
  const level = sparRoom(makeWing(0), 0.12);
  const up = sparRoom(makeWing(20), 0.12);
  const down = sparRoom(makeWing(-20), 0.12);
  expect(level.depthMm).toBeGreaterThan(22.5);
  expect(up.depthMm).toBeCloseTo(down.depthMm, 6);
  expect(up.depthMm).toBeLessThan(23);
  expect(up.depthMm).toBeCloseTo(
    level.depthMm * Math.cos((20 * Math.PI) / 180),
    0
  );
});

test("a cranked wing checks panel breaks where a straight spar leaves the quarter chord", () => {
  const cranked = {
    ...wing!,
    stations: [
      { y: 0, x: 0, z: 0, chord: 0.3 },
      { y: 0.43, x: 0.06, z: 0, chord: 0.3 },
      { y: 1, x: 0, z: 0, chord: 0.3 },
    ],
  };
  const room = sparRoom(cranked, 0.12);
  expect(room.y).toBeCloseTo(0.43, 6);
  expect(room.depthMm).toBeLessThan(20);
});

test("a part inside the body clears frame-held wings, and hits a through-tube spar", () => {
  const clashOf = (hold: string, z: string) => {
    const moved = writeChoices(draft, {
      wingHold: hold,
      "equipment.battery.z": z,
    });
    const geometry = geometryOf(moved);
    const parts = equipment(moved, geometry, null);
    return clashes(moved, geometry, parts).map(({ message }) => message);
  };
  expect(clashOf("frames", "0")).toEqual([]);
  expect(clashOf("tube", "0")).toEqual([
    "Main battery is in the way of the wing spar. Move it above, below or away from the tube.",
  ]);
  expect(clashOf("tube", "-48")).toEqual([]);
});

test("a wing without a tube spar asks for no size", () => {
  const without = writeChoices(draft, { [SPAR_MATERIAL.id]: "none" });
  expect(readSpar(without).status).toBe("none");
  expect(sparFields(without)).toEqual([SPAR_MATERIAL]);
  expect(fieldsOf(without).map(({ id }) => id)).not.toContain("sparOuter");
  expect(readSpar(writeChoices(draft, { sparWall: "" })).status).toBe("open");
});
