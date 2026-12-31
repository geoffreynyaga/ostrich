import { expect, test } from "vitest";
import * as T from "three";

import type { Part } from "../model/equipment";
import {
  BODY_NAME,
  measuredModel,
  PROPELLER_NAME,
} from "../ui/equipmentModels";

test("lift motors lean towards the fuselage on both sides", () => {
  /** Sideways travel for each metre up the shaft, in the scene. */
  const lean = (y: number, cantDeg: number) => {
    const model = measuredModel(
      {
        id: "lift0",
        kind: "lift",
        name: "Lift motor",
        group: "Lift",
        kg: 0.5,
        point: [0, y, 0],
        sizeMm: [60, 60, 40],
        propDiameterMm: 400,
        cantDeg,
        provisional: false,
        invalid: false,
      } as Part,
      1
    );
    model.updateMatrixWorld(true);
    const [motor, propeller] = [BODY_NAME, PROPELLER_NAME].map((name) =>
      model.getObjectByName(name)!.getWorldPosition(new T.Vector3())
    );
    const shaft = propeller.sub(motor);
    expect(shaft.z).toBeGreaterThan(0);
    return shaft.y / shaft.z;
  };
  const slope = Math.tan((2.5 * Math.PI) / 180);
  expect(lean(0.5, 2.5)).toBeCloseTo(-slope, 6);
  expect(lean(-0.5, 2.5)).toBeCloseTo(slope, 6);
  expect(lean(0.5, -2.5)).toBeCloseTo(slope, 6);
});
