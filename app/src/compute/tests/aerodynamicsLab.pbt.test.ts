import * as fc from "fast-check";

import {
  analyzeAerodynamicsLab,
  buildTrapezoidalSurface,
} from "../aerodynamicsLab";

const designs = fc.record({
  aspectRatio: fc.integer({ min: 5, max: 14 }),
  taperPercent: fc.integer({ min: 30, max: 100 }),
  sweepDeg: fc.integer({ min: 0, max: 25 }),
  dihedralDeg: fc.integer({ min: 1, max: 8 }),
  alphaDeg: fc.integer({ min: 2, max: 7 }),
  scaleTenths: fc.integer({ min: 2, max: 50 }),
});
type Design = typeof designs extends fc.Arbitrary<infer T> ? T : never;

function solve(
  d: Design,
  { scale = 1, twistDeg = 0, zeroLiftAlphaDeg = 0 } = {}
) {
  const spanM = 10 * scale;
  const rootChordM =
    (2 * spanM) / (d.aspectRatio * (1 + d.taperPercent / 100));
  return analyzeAerodynamicsLab({
    surfaces: [
      buildTrapezoidalSurface({
        id: "wing",
        label: "Wing",
        role: "wing",
        spanM,
        rootChordM,
        tipChordM: (rootChordM * d.taperPercent) / 100,
        sweep: { about: "quarterChord", deg: d.sweepDeg },
        dihedralDeg: d.dihedralDeg,
        rootX: 0,
        rootZ: 0,
        incidenceDeg: 0,
        twistDeg: 0,
        zeroLiftAlphaDeg: 0,
      }),
    ],
    alphaDeg: d.alphaDeg,
    airspeedMps: 40,
    altitudeM: 0,
    twistDeg,
    zeroLiftAlphaDeg,
    spanwisePanels: 10,
    chordwisePanels: 2,
    verticalTail: {
      areaM2: scale ** 2,
      armM: 5 * scale,
      aspectRatio: 1.5,
    },
  }).baseline;
}

test("wing loads add up, coefficients ignore size, and camber and washout act on lift", () => {
  fc.assert(
    fc.property(designs, (d) => {
      const wing = solve(d);
      const total = (read: (strip: (typeof wing.strips)[number]) => number) =>
        wing.strips.reduce((sum, strip) => sum + 2 * read(strip) * strip.width, 0);
      expect(total((s) => s.newtonsPerMetre) / wing.liftN).toBeCloseTo(1, 6);
      expect(
        total((s) => s.ellipticalNewtonsPerMetre) / wing.liftN
      ).toBeCloseTo(1, 1);
      expect(wing.liftN).toBeCloseTo(
        0.5 * 1.225 * 40 ** 2 * wing.referenceAreaM2 * wing.cl,
        0
      );

      const scaled = solve(d, { scale: d.scaleTenths / 10 });
      expect(scaled.cl).toBeCloseTo(wing.cl, 8);
      expect(scaled.spanEfficiency).toBeCloseTo(wing.spanEfficiency, 8);
      for (const key of ["clBeta", "cyBeta", "cnBeta", "cmq", "clP"] as const)
        expect(scaled.stability[key], key).toBeCloseTo(wing.stability[key]!, 7);

      // Dihedral and a fin behind the balance both turn the nose into the wind.
      expect(wing.stability.clBeta).toBeLessThan(0);
      expect(wing.stability.cyBeta).toBeLessThan(0);
      expect(wing.stability.cnBeta).toBeGreaterThan(0);

      const washedOut = solve(d, { twistDeg: -2 });
      expect(washedOut.cl).toBeLessThan(wing.cl);
      expect(washedOut.rootBendingNm / washedOut.liftN).toBeLessThan(
        wing.rootBendingNm / wing.liftN
      );
      expect(solve(d, { zeroLiftAlphaDeg: -2 }).cl).toBeGreaterThan(wing.cl);
    }),
    { numRuns: 50 }
  );
});
