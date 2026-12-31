import { airfoilSection, CLARK_Y } from "./airfoil";

describe("Clark Y tabulated airfoil", () => {
  const clarkY = airfoilSection(CLARK_Y);

  it("matches the published UIUC clarky.dat ordinates, thickness and camber effects", () => {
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

    expect(clarkY.theory.zeroLiftAlphaDeg).toBeGreaterThan(-4.2);
    expect(clarkY.theory.zeroLiftAlphaDeg).toBeLessThan(-3.2);
    expect(clarkY.theory.momentCoefficientQuarterChord).toBeGreaterThan(-0.1);
    expect(clarkY.theory.momentCoefficientQuarterChord).toBeLessThan(-0.05);
    expect(clarkY.theory.liftSlopePerRad).toBeCloseTo(2 * Math.PI, 10);
  });
});
