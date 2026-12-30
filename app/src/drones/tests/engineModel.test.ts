import { Box3 } from "three";

import { equipment } from "../model/equipment";
import { ENGINES } from "../model/engine";
import { ENGINE_SHAPES } from "../model/engineShape";
import { geometryOf } from "../model/designFields";
import { drawnDiscClashes } from "../model/packaging";
import { discsOf } from "../model/propellerClearance";
import { startsOf } from "../model/starts";
import { measuredModel, PROPELLER_NAME } from "../ui/equipmentModels";
import { FLYING_WING } from "./fixtures";
import { testStudy } from "./renderDrones";

/** The engine of a petrol study, where the app first puts it. */
export function engineOf(engineId: string, engineMount: string) {
  const { draft } = testStudy({
    ...FLYING_WING,
    layout: "conventional",
    propulsionType: "reciprocating",
    engineId,
    engineMount,
  });
  const geometry = geometryOf(startsOf(draft).preview);
  const part = equipment(draft, geometry, null).find(
    ({ id }) => id === "engine"
  )!;
  return { ...part, sizeMm: part.estimate!.sizeMm };
}

const cases = ENGINES.flatMap(({ id }) =>
  ["tractor", "pusher"].map((mount) => [id, mount] as const)
);

test.each(cases)("%s as a %s fills its box about the shaft", (id, mount) => {
  const engine = engineOf(id, mount);
  const shape = ENGINE_SHAPES[id];
  const model = measuredModel(engine, 1);
  const propeller = model.getObjectByName(PROPELLER_NAME)!;
  propeller.removeFromParent();
  const { min, max } = new Box3().setFromObject(model, true);
  const size = max.clone().sub(min).toArray();
  size.forEach((side, i) =>
    expect(side * 1000).toBeCloseTo(engine.sizeMm[i], 2)
  );
  expect(engine.sizeMm[0]).toBe(shape.length);
  expect((max.z - propeller.position.z) * 1000).toBeCloseTo(shape.above, 2);
  expect(Math.abs(propeller.position.x) * 2000).toBeCloseTo(shape.length, 6);

  const [disc] = discsOf(engine);
  expect(disc.level).toBeCloseTo(engine.point[0] + propeller.position.x, 9);
  expect(disc.centre[2]).toBeCloseTo(
    engine.point[2] + propeller.position.z,
    9
  );
  // The shaft starts on the body's centreline, where it was before.
  expect(disc.centre[2]).toBeCloseTo(0, 9);
});

test("the DLE55RA and its propeller keep the proportions of the drawing", () => {
  const engine = engineOf("dle55ra", "tractor");
  expect(engine.sizeMm).toEqual([171, 109, 170]);
  expect(engine.propDiameterMm).toBeCloseTo(584.2);
  const propeller = measuredModel(engine, 1).getObjectByName(PROPELLER_NAME)!;
  const { min, max } = new Box3().setFromObject(propeller, true);
  expect(max.y - min.y).toBeCloseTo(0.5842, 6);
});

test("two engines are compared at their shafts", () => {
  const low = engineOf("dle55ra", "tractor");
  const reach = low.propDiameterMm! / 1000;
  const above = { ...low, id: "other", shaftMm: 0 };
  above.point = [low.point[0], 0, reach - 0.02];
  expect(drawnDiscClashes([low, above])).toHaveLength(1);
  above.point = [low.point[0], 0, reach + 0.02];
  expect(drawnDiscClashes([low, above])).toHaveLength(0);
});
