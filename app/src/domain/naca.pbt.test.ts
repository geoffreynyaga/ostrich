import * as fc from "fast-check";

import { nacaSection } from "./naca";

const thickness = fc.integer({ min: 6, max: 24 });
const twoDigits = (value: number) => String(value).padStart(2, "0");

const sections = fc.oneof(
  fc
    .record({
      camber: fc.integer({ min: 0, max: 6 }),
      position: fc.integer({ min: 2, max: 6 }),
      thickness,
    })
    .map((d) => ({
      designation: `${d.camber}${d.camber ? d.position : 0}${twoDigits(d.thickness)}`,
      thickness: d.thickness,
      cambered: d.camber > 0,
      maxCamber: d.camber / 100 as number | null,
    })),
  fc
    .record({
      lift: fc.integer({ min: 1, max: 5 }),
      position: fc.integer({ min: 2, max: 5 }),
      thickness,
    })
    .map((d) => ({
      designation: `${d.lift}${d.position}0${twoDigits(d.thickness)}`,
      thickness: d.thickness,
      cambered: true,
      maxCamber: null as number | null,
    }))
);

test("a section has the thickness and camber its designation states, and lifts only through camber", () => {
  fc.assert(
    fc.property(sections, ({ designation, thickness: t, cambered, maxCamber }) => {
      const s = nacaSection(designation);
      expect(nacaSection(`NACA ${designation}`).designation).toBe(designation);
      expect(s.symmetric).toBe(!cambered);
      if (maxCamber !== null) expect(s.maxCamber).toBeCloseTo(maxCamber, 10);

      const { upperX, upperY, lowerX, lowerY } = s.coordinates;
      const last = upperX.length - 1;
      expect(upperX[last]).toBeCloseTo(1, 6);
      expect(lowerX[last]).toBeCloseTo(1, 6);
      expect(upperY[last]).toBeCloseTo(0, 6);
      expect(lowerY[last]).toBeCloseTo(0, 6);
      const gaps = upperY.map((y, i) => Math.hypot(y - lowerY[i], upperX[i] - lowerX[i]));
      expect(Math.max(...gaps)).toBeCloseTo(t / 100, 3);
      expect(upperY.slice(1, -1).every((y, i) => y > lowerY[i + 1])).toBe(true);

      const { zeroLiftAlphaDeg, liftSlopePerRad, liftAtZeroAlpha } = s.theory;
      expect(liftSlopePerRad).toBeCloseTo(2 * Math.PI, 10);
      expect(liftAtZeroAlpha).toBeCloseTo(
        (-2 * Math.PI * zeroLiftAlphaDeg * Math.PI) / 180,
        9
      );
      if (cambered) expect(zeroLiftAlphaDeg).toBeLessThan(-0.1);
      else expect(zeroLiftAlphaDeg).toBeCloseTo(0, 9);
    }),
    { numRuns: 200 }
  );
});
