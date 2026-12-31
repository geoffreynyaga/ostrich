import { cadAssembly } from "../model/cad";
import { geometryOf, WINGLET_ID } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import { writeChoices } from "../model/fields";
import { meshOf } from "../model/mesh";
import { firstEstimate } from "../model/sizing";
import { testStudy } from "./renderDrones";

const { choices } = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const SIZES = {
  wingletHeight: "0.3",
  wingletRoot: "70",
  wingletTip: "50",
  wingletSweep: "20",
};
const draftOf = (changes: Record<string, string> = {}) =>
  writeChoices(testStudy(choices).draft, changes);
const winged = (changes: Record<string, string> = {}) =>
  draftOf({ wingTip: "winglets", ...SIZES, ...changes });

test("winglets raise the best lift-to-drag by Raymer Eq. 12.11 less their own friction", () => {
  const [plain, tall] = [draftOf(), winged()].map((draft) => {
    const { spanM, liftingM2, wettedM2 } = geometryOf(draft);
    const estimate = firstEstimate(draft);
    if (estimate.status !== "ok") throw new Error(estimate.status);
    return { ...estimate, spanM: spanM!, liftingM2: liftingM2!, wettedM2: wettedM2! };
  });
  for (const [{ spanM, liftingM2, wettedM2, liftToDrag }, heightM] of [
    [plain, 0],
    [tall, 0.3],
  ] as const) {
    const aspect = (spanM ** 2 / liftingM2) * (1 + heightM / spanM) ** 2;
    const cd0 = (Number(choices.friction) * wettedM2) / liftingM2;
    const efficiency = Number(choices.spanEfficiency);
    expect(liftToDrag).toBeCloseTo(
      0.5 * Math.sqrt((Math.PI * aspect * efficiency) / cd0),
      9
    );
  }
  expect(tall.wettedM2).toBeGreaterThan(plain.wettedM2);
});

test("a missing or impossible size leaves the drag unavailable", () => {
  for (const wingletRoot of ["", "120"]) {
    const { surfaces, effectiveAspect, wettedM2 } = geometryOf(
      winged({ wingletRoot })
    );
    expect(surfaces.some(({ id }) => id === WINGLET_ID)).toBe(false);
    expect(effectiveAspect).toBeNull();
    expect(wettedM2).toBeNull();
  }
});

test("winglets stand on the wing tip, inside the span, in the drawing and the export", () => {
  const draft = winged({ dihedral: "4" });
  const geometry = geometryOf(draft);
  const { wing, surfaces, spanM } = geometry;
  const tip = wing!.stations.at(-1)!;
  const winglet = surfaces.find(({ id }) => id === WINGLET_ID)!;
  const [root, top] = winglet.stations;
  expect(root.chord).toBeCloseTo(0.7 * tip.chord, 12);
  expect(top.chord).toBeCloseTo(0.35 * tip.chord, 12);
  expect(root.x + root.chord).toBeCloseTo(tip.x + tip.chord, 12);
  expect(winglet.seatZ).toBe(tip.z);
  const across = meshOf(geometry, geometry.thickness!)
    .flat()
    .map(([, y]) => y);
  expect(Math.max(...across)).toBeCloseTo(spanM! / 2, 6);
  expect(Math.min(...across)).toBeCloseTo(-spanM! / 2, 6);
  const { bodies } = cadAssembly({
    draft,
    geometry,
    parts: equipment(draft, geometry, null),
    issues: [],
  });
  expect(bodies.map(({ name }) => name)).toEqual(
    expect.arrayContaining(["Winglet, left", "Winglet, right"])
  );
});
