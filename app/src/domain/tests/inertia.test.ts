import { classInertia, gyrationRadii } from "../inertia";

test("follows Raymer's class radii and names what is missing instead of assuming a class", () => {
  const radii = gyrationRadii("GA_Single", null);
  expect(radii).toEqual([0.25, 0.38, 0.39]);
  // M (b Rx)²/4, M (L Ry)²/4 and M ((b + L)/2 Rz)²/4.
  const inertia = classInertia([0.25, 0.38, 0.39], 1000, 10, 8);
  expect(inertia.rollKgM2).toBeCloseTo(1562.5, 6);
  expect(inertia.pitchKgM2).toBeCloseTo(2310.4, 6);
  expect(inertia.yawKgM2).toBeCloseTo(3080.025, 6);

  expect(gyrationRadii("Homebuilt_Composite", null)).toBe("engines");
  expect(gyrationRadii("Agricultural", 4)).toBe("class");
});
