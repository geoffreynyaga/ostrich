import { cadAssembly } from "../model/cad";
import {
  designFields,
  geometryOf,
  WINGLET,
  WINGLET_ID,
} from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { dragHandles } from "../model/dragHandles";
import { equipment } from "../model/equipment";
import { evaluate } from "../model/evaluate";
import { writeChoices } from "../model/fields";
import { needGeometry } from "../model/inputs";
import { meshOf } from "../model/mesh";
import { resizeWing } from "../model/resize";
import { startsOf } from "../model/starts";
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

test("winglets stand on the wing tip within the span", () => {
  const { wing, surfaces, spanM } = geometryOf(winged({ dihedral: "4" }));
  const tip = wing!.stations.at(-1)!;
  const winglet = surfaces.find(({ id }) => id === WINGLET_ID)!;
  const [root, top] = winglet.stations;
  expect(root.chord).toBeCloseTo(0.7 * tip.chord, 12);
  expect(top.chord).toBeCloseTo(0.35 * tip.chord, 12);
  expect(root.x + root.chord).toBeCloseTo(tip.x + tip.chord, 12);
  expect(winglet.seatZ).toBe(tip.z);
  const shape = geometryOf(winged({ dihedral: "4" }));
  const points = meshOf(shape, shape.thickness!).flat();
  expect(Math.max(...points.map(([, y]) => y))).toBeCloseTo(spanM! / 2, 6);
  expect(Math.min(...points.map(([, y]) => y))).toBeCloseTo(-spanM! / 2, 6);
});

test("the effective aspect ratio follows Raymer Eq. 12.11", () => {
  const plain = geometryOf(draftOf());
  const { aspectRatio, effectiveAspect, spanM, wettedM2 } =
    geometryOf(winged());
  expect(plain.effectiveAspect).toBe(plain.aspectRatio);
  expect(aspectRatio).toBe(plain.aspectRatio);
  expect(effectiveAspect).toBeCloseTo(
    aspectRatio! * (1 + 0.3 / spanM!) ** 2,
    12
  );
  expect(wettedM2).toBeGreaterThan(plain.wettedM2!);
});

test("winglets change the energy a flight takes", () => {
  const [plain, tall] = [draftOf(), winged()].map((draft) => evaluate(draft));
  if (plain.status !== "ok" || tall.status !== "ok")
    throw new Error("The survey design should calculate.");
  expect(tall.energy.packs).not.toEqual(plain.energy.packs);
  const { effectiveAspect } = geometryOf(winged());
  expect(needGeometry(winged()).aspectRatio).toBe(effectiveAspect);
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

test.each(["conventional", "canard", "flying-wing", "bwb"])(
  "a new %s aircraft can start with winglets",
  (layout) => {
    const { draft } = testStudy({
      launch: "hand",
      layout,
      payloadMass: "0.5",
      wingTip: "winglets",
    });
    expect(designFields(draft)).toEqual(
      expect.arrayContaining(Object.values(WINGLET))
    );
    const { preview, byId } = startsOf(draft);
    const { wing, surfaces, wettedM2 } = geometryOf(preview);
    const tip = wing!.stations.at(-1)!;
    expect(Number(byId.get("wingletHeight")!.value)).toBeCloseTo(tip.chord, 9);
    expect(surfaces.at(-1)!.id).toBe(WINGLET_ID);
    expect(wettedM2).not.toBeNull();
  }
);

test("winglets stay when the wing is resized", () => {
  const draft = winged();
  const next = resizeWing(draft, startsOf(draft), 4);
  expect(next.choices.wingTip).toBe("winglets");
});

test("winglets are dragged and exported like the other surfaces", () => {
  const draft = winged();
  const geometry = geometryOf(draft);
  const { axes } = dragHandles(draft, geometry).find(
    ({ id }) => id === "winglet-front"
  )!;
  expect(axes[0].to(0.1)).toEqual({ wingletHeight: "0.4" });
  const { bodies } = cadAssembly({
    draft,
    geometry,
    parts: equipment(draft, geometry, null),
    issues: [],
  });
  const names = bodies.map(({ name }) => name);
  expect(names).toEqual(
    expect.arrayContaining(["Winglet, left", "Winglet, right"])
  );
});
