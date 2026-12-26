import vtolSurvey from "../model/designs/vtol-survey.json";
import { geometryOf } from "../model/designFields";
import type { Part } from "../model/equipment";
import { partInertia } from "../model/inertia";
import { testStudy } from "./renderDrones";

const { draft } = testStudy(vtolSurvey as Record<string, string>);
const geometry = geometryOf(draft);

const part = (over: Partial<Part>): Part => ({
  id: "box",
  name: "Box",
  kind: "cargo",
  group: "Payload",
  point: [0, 0, 0],
  kg: 1,
  sizeMm: null,
  propDiameterMm: null,
  provisional: false,
  invalid: false,
  ...over,
});

describe("inertia of the placed parts", () => {
  test("adds each part's distance and its own box", () => {
    const inertia = partInertia(
      [
        part({ point: [-1, 0, -0.5], kg: 2, sizeMm: [600, 300, 200] }),
        part({ point: [0, 2, 0], kg: 3 }),
      ],
      [0, 0, 0],
      geometry,
      0.12
    );
    expect(inertia.rollKgM2).toBeCloseTo(
      2 * (0.25 + (0.09 + 0.04) / 12) + 3 * 4,
      9
    );
    expect(inertia.pitchKgM2).toBeCloseTo(2 * (1.25 + (0.36 + 0.04) / 12), 9);
    expect(inertia.yawKgM2).toBeCloseTo(
      2 * (1 + (0.36 + 0.09) / 12) + 3 * 4,
      9
    );
    // Low in the nose is positive.
    expect(inertia.rollYawKgM2).toBeCloseTo(2 * 0.5, 9);
  });

  test("spreads the airframe over the wing instead of a point", () => {
    const span = geometry.spanM!;
    const structure = part({ kind: "structure", kg: 1, point: [0.1, 0, 0] });
    const at = partInertia([structure], [0.1, 0, 0], geometry, 0.12);
    // Between no spread at all and a plain rod of the full span.
    expect(at.rollKgM2).toBeGreaterThan(0.1 * (span ** 2 / 12));
    expect(at.rollKgM2).toBeLessThan(span ** 2 / 12);

    const moved = partInertia([structure], [1.1, 0, 0], geometry, 0.12);
    expect(moved.pitchKgM2 - at.pitchKgM2).toBeCloseTo(1, 9);
    expect(moved.rollKgM2).toBeCloseTo(at.rollKgM2, 9);
  });
});
