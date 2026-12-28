import {
  airfoilName,
  airfoilSection,
  CLARK_Y,
  DEFAULT_WING_AIRFOIL,
  isAirfoil,
} from "./airfoil";

describe("Clark Y tabulated airfoil", () => {
  const clarkY = airfoilSection(CLARK_Y);

  it("is the default wing airfoil and cites its published UIUC source", () => {
    expect(DEFAULT_WING_AIRFOIL).toBe("clark-y");
    expect(clarkY.name).toBe("Clark Y");
    expect(clarkY.family).toBe("tabulated");
    expect(clarkY.source).toContain("UIUC Airfoil Coordinates Database");
    expect(clarkY.source).toContain("clarky.dat");
    expect(isAirfoil("clark-y")).toBe(true);
    expect(isAirfoil("Clark Y")).toBe(true);
    expect(airfoilName("clark-y")).toBe("Clark Y");
    expect(airfoilName("4412")).toBe("NACA 4412");
  });

  it("matches published UIUC clarky.dat ordinates and 11.7% thickness", () => {
    const { upperX, upperY, lowerY } = clarkY.coordinates;
    const at = (x: number) => {
      const i = upperX.findIndex((station) => Math.abs(station - x) < 1e-9);
      expect(i).toBeGreaterThanOrEqual(0);
      return { upper: upperY[i], lower: lowerY[i] };
    };
    expect(at(0)).toEqual({ upper: 0, lower: 0 });
    expect(at(0.1).upper).toBeCloseTo(0.0629981, 6);
    expect(at(0.1).lower).toBeCloseTo(-0.0293786, 6);
    expect(at(0.3).upper).toBeCloseTo(0.0906804, 6);
    expect(at(0.3).lower).toBeCloseTo(-0.0263079, 6);
    expect(at(0.5).upper).toBeCloseTo(0.0858772, 6);
    expect(at(0.5).lower).toBeCloseTo(-0.0189619, 6);
    expect(at(0.8).upper).toBeCloseTo(0.0438836, 6);
    expect(at(0.8).lower).toBeCloseTo(-0.0079443, 6);
    // Trailing edge is closed cleanly to zero thickness.
    expect(at(1)).toEqual({ upper: 0, lower: 0 });
    expect(clarkY.thicknessToChord).toBeCloseTo(0.11707, 4);
    expect(clarkY.maxThicknessPosition).toBeCloseTo(0.28, 2);
    expect(clarkY.maxCamber).toBeCloseTo(0.03433, 4);
    expect(clarkY.maxCamberPosition).toBeCloseTo(0.42, 2);
  });

  it("has a flat lower surface from 30% chord to the trailing edge", () => {
    const { lowerX, lowerY } = clarkY.coordinates;
    const flat = lowerX
      .map((x, i) => [x, lowerY[i]] as const)
      .filter(([x]) => x >= 0.3 && x <= 0.99);
    expect(flat.length).toBeGreaterThan(20);
    const [x0, y0] = flat[0];
    const [x1, y1] = flat[flat.length - 1];
    const slope = (y1 - y0) / (x1 - x0);
    for (const [x, y] of flat) {
      const expected = y0 + slope * (x - x0);
      expect(Math.abs(y - expected)).toBeLessThan(5e-5);
    }
  });

  it("computes zero-lift angle and pitching moment from thin-airfoil theory", () => {
    expect(clarkY.theory.zeroLiftAlphaDeg).toBeGreaterThan(-4.2);
    expect(clarkY.theory.zeroLiftAlphaDeg).toBeLessThan(-3.2);
    expect(clarkY.theory.momentCoefficientQuarterChord).toBeGreaterThan(-0.1);
    expect(clarkY.theory.momentCoefficientQuarterChord).toBeLessThan(-0.05);
    expect(clarkY.theory.liftSlopePerRad).toBeCloseTo(2 * Math.PI, 10);
  });
});
