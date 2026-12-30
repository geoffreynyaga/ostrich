import { expect, test } from "vitest";

import { startsOf } from "../model/starts";
import type { Part } from "../model/equipment";
import { BODY_NAME, measuredModel } from "../ui/equipmentModels";
import { LIFT_TILT, LIFT_TILT_ANGLE } from "../model/liftTilt";
import { FLYING_WING } from "./fixtures";
import { testStudy } from "./renderDrones";

test("lift motors lean towards the fuselage on both sides", () => {
  const lean = (y: number, cantDeg: number) =>
    measuredModel(
      {
        id: "lift0",
        kind: "lift",
        name: "Lift motor",
        group: "Lift",
        kg: 0.5,
        point: [0, y, 0],
        sizeMm: [60, 60, 40],
        cantDeg,
        provisional: false,
        invalid: false,
      } as Part,
      1
    ).getObjectByName(BODY_NAME)!.parent!.rotation.x;

  expect(lean(0.5, 2.5)).toBeGreaterThan(0);
  expect(lean(-0.5, 2.5)).toBeLessThan(0);
  expect(lean(0.5, -2.5)).toBeLessThan(0);
});

test("a VTOL study starts with the lift motors leaning inward", () => {
  const { draft } = testStudy({
    ...FLYING_WING,
    launch: "vtol",
    lift: "separate",
  });
  const { byId } = startsOf(draft);
  expect(byId.get(LIFT_TILT.id)?.value).toBe("inward");
  expect(byId.get(LIFT_TILT_ANGLE.id)?.value).toBe("2.5");
});
