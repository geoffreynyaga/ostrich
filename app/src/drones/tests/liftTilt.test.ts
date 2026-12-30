import { expect, test } from "vitest";

import type { Part } from "../model/equipment";
import { BODY_NAME, measuredModel } from "../ui/equipmentModels";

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
