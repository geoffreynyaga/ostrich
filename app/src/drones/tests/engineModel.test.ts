import { Box3 } from "three";

import { equipment } from "../model/equipment";
import { geometryOf } from "../model/designFields";
import { discsOf } from "../model/propellerClearance";
import { startsOf } from "../model/starts";
import { measuredModel, PROPELLER_NAME } from "../ui/equipmentModels";
import { FLYING_WING } from "./fixtures";
import { testStudy } from "./renderDrones";

/** The engine of a petrol study, where the app first puts it. */
function engineOf(engineId: string, engineMount: string) {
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

test("the DLE55RA and its propeller keep the published size about the shaft", () => {
  const engine = engineOf("dle55ra", "tractor");
  const model = measuredModel(engine, 1);
  const propeller = model.getObjectByName(PROPELLER_NAME)!;
  const swept = new Box3().setFromObject(propeller, true);
  // A 23 inch propeller on a 171 by 109 by 170 mm engine.
  expect(swept.max.y - swept.min.y).toBeCloseTo(0.5842, 6);
  const [disc] = discsOf(engine);
  expect(disc.centre[2]).toBeCloseTo(
    engine.point[2] + propeller.position.z,
    9
  );
  propeller.removeFromParent();
  const body = new Box3().setFromObject(model, true);
  const size = body.max.clone().sub(body.min).toArray();
  size.forEach((side, i) =>
    expect(side * 1000).toBeCloseTo([171, 109, 170][i], 2)
  );
});
