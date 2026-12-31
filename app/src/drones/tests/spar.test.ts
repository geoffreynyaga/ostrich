import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { clashes } from "../model/packaging";
import { sparLoad } from "../model/spar";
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

test("a part inside the body clears frame-held wings, and hits a through-tube spar", () => {
  const clashOf = (hold: string, bodyHeight: string) => {
    const moved = writeChoices(draft, {
      wingHold: hold,
      bodyHeight,
      "equipment.gps.x": "-300",
    });
    const geometry = geometryOf(moved);
    const parts = equipment(moved, geometry, null);
    return clashes(moved, geometry, parts).map(({ message }) => message);
  };
  expect(clashOf("frames", "0.13")).toEqual([]);
  expect(clashOf("tube", "0.13")).toEqual([
    "Main battery is in the way of the wing spar. Move it forward or aft.",
  ]);
  expect(clashOf("tube", "0.2")).toEqual([]);
});
