import { cadAssembly } from "../model/cad";
import { cadStep } from "../model/cadStep";
import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { bodyCutAt } from "../model/geometry";
import type { Point } from "../model/mesh";
import { partSkins, type Patch } from "../model/skins";
import { basisAt, fitSpline } from "../model/spline";
import { createStudy } from "../model/study";

const design = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const { draft } = createStudy("Skins", design.choices);
const geometry = geometryOf(draft);

const blend = (weights: number[], points: Point[]): Point =>
  [0, 1, 2].map((axis) =>
    points.reduce((sum, point, i) => sum + weights[i] * point[axis], 0)
  ) as Point;

/** Points on a patch halfway between the ones it was made from. */
function between({ points, rows, columns }: Patch): Point[] {
  const [u, v] = [rows, columns].map(fitSpline);
  const halves = (at: number[]) => at.slice(1).map((t, i) => (t + at[i]) / 2);
  return halves(columns).flatMap((t) => {
    const across = points.map((row) =>
      blend(basisAt(v.knots, v.degree, t), v.through(row))
    );
    const along = u.through(across);
    return halves(rows).map((s) => blend(basisAt(u.knots, u.degree, s), along));
  });
}

test("the smooth body stays within a fifth of a millimetre of its sections", () => {
  const body = geometry.body!;
  const { patches } = partSkins(geometry, geometry.thickness!)[0];
  const off = patches.flatMap(between).map(([x, y, z]) => {
    const cut = bodyCutAt(body, x - body.noseX);
    const past = [
      Math.abs(y) - cut.width / 2 + cut.radius!,
      Math.abs(z - cut.centre) - cut.height / 2 + cut.radius!,
    ];
    const outside = Math.hypot(...past.map((n) => Math.max(0, n)));
    return Math.abs(outside + Math.min(0, Math.max(...past)) - cut.radius!);
  });
  expect(Math.max(...off) * 1000).toBeLessThan(0.2);
});

test("a swept, inclined airframe exports as closed smooth solids with ribs bored along the spar", () => {
  const swept = writeChoices(draft, {
    sweep: "20",
    dihedral: "10",
    sparOuter: "16",
    sparWall: "1.5",
    wingParts: "one",
    boomMount: "under",
  });
  const shape = geometryOf(swept);
  const assembly = cadAssembly({
    draft: swept,
    geometry: shape,
    parts: equipment(swept, shape, null),
    issues: [],
  });
  const { bodies } = assembly;
  for (const side of ["left", "right"]) {
    const { tube } = bodies.find(({ name }) => name === `Wing spar, ${side}`)!;
    const length = Math.hypot(...tube!.along);
    const ribs = bodies.filter(
      ({ name }) => name.startsWith("Wing rib") && name.endsWith(side)
    );
    expect(ribs.length).toBeGreaterThan(5);
    for (const { hole } of ribs) {
      expect(hole!.radiusMm).toBeCloseTo(8, 9);
      expect(hole!.axis).toEqual(
        tube!.along.map((n) => expect.closeTo(n / length, 9))
      );
    }
  }

  const step = cadStep(assembly);
  for (const name of ["Fuselage", "Wing, left", "Wing, right", "Tailplane", "Fin"])
    expect(step).toContain(`MANIFOLD_SOLID_BREP('${name}`);
  expect(step).toContain("B_SPLINE_SURFACE");
  const uses = new Map<string, string>();
  for (const [, id, way] of step.matchAll(
    /ORIENTED_EDGE\('',\*,\*,(#\d+),\.(T|F)\.\)/g
  ))
    uses.set(id, (uses.get(id) ?? "") + way);
  expect(uses.size).toBe(step.match(/ EDGE_CURVE/g)!.length);
  expect([...uses.values()].filter((ways) => !/^(TF|FT)$/.test(ways))).toEqual(
    []
  );
});
