import { NacaDesignationError, nacaSection } from "./naca";

test("zero-lift angles and moments sit near Abbott and von Doenhoff's sections", () => {
  // Thin-airfoil theory is inviscid, so it runs a few tenths past the measured angle.
  const published: [string, number][] = [
    ["2412", -2.0],
    ["4412", -4.0],
    ["23012", -1.2],
  ];
  for (const [designation, angle] of published) {
    const { zeroLiftAlphaDeg } = nacaSection(designation).theory;
    expect(Math.abs(zeroLiftAlphaDeg - angle), designation).toBeLessThan(0.4);
  }
  const moment = (designation: string) =>
    Math.abs(nacaSection(designation).theory.momentCoefficientQuarterChord);
  expect(moment("23012")).toBeLessThan(0.02);
  expect(moment("23112")).toBeLessThan(moment("23012"));
});

test("sections without a shape equation are refused", () => {
  // A 6-series section, no thickness, camber at the nose, no published mean line.
  for (const designation of ["63-412", "2400", "4012", "29012", "clark-y"])
    expect(() => nacaSection(designation), designation).toThrow(
      NacaDesignationError
    );
});
