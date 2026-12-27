import { classInertia, gyrationRadii } from "../inertia";

describe("inertia by aircraft class", () => {
  test("follows Raymer's equations for a single-propeller aircraft", () => {
    const radii = gyrationRadii("GA_Single", null);
    expect(radii).toEqual([0.25, 0.38, 0.39]);
    const inertia = classInertia([0.25, 0.38, 0.39], 1000, 10, 8);
    // M (b Rx)²/4, M (L Ry)²/4 and M ((b + L)/2 Rz)²/4.
    expect(inertia.rollKgM2).toBeCloseTo(1562.5, 6);
    expect(inertia.pitchKgM2).toBeCloseTo(2310.4, 6);
    expect(inertia.yawKgM2).toBeCloseTo(3080.025, 6);
    expect(inertia.rollYawKgM2).toBe(0);
  });

  test("names what is missing instead of standing in a class", () => {
    expect(gyrationRadii("Homebuilt_Composite", null)).toBe("engines");
    expect(gyrationRadii("Homebuilt_Composite", 2)).toEqual([0.34, 0.29, 0.44]);
    expect(gyrationRadii("Agricultural", 4)).toBe("class");
    expect(gyrationRadii("Sailplane_Powered", 1)).toBe("class");
    expect(gyrationRadii("Jet_Transport", 2)).toBe("class");
  });
});
