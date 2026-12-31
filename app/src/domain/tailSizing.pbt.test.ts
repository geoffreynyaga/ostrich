import * as fc from "fast-check";

import {
  combinedTailSizing,
  horizontalTailSizing,
  verticalTailSizing,
  wettedAreaAt,
} from "./tailSizing";

const tenths = (min: number, max: number) =>
  fc.integer({ min, max }).map((value) => value / 10);
const hundredths = (min: number, max: number) =>
  fc.integer({ min, max }).map((value) => value / 100);

const wings = fc.record({
  wingArea: tenths(80, 600),
  aspectRatio: tenths(50, 200),
  htVolume: hundredths(30, 100),
  vtVolume: hundredths(2, 9),
  rootRadius: hundredths(40, 150),
  tipRadius: hundredths(5, 35),
  htAspectRatio: tenths(30, 60),
  vtAspectRatio: tenths(10, 20),
});

const METHODS = [
  ["ht", horizontalTailSizing],
  ["vt", verticalTailSizing],
  ["both", combinedTailSizing],
] as const;

test("each method gives the required tail volume at the arm with the least wetted area", () => {
  fc.assert(
    fc.property(wings, fc.constantFrom(...METHODS), (w, [surfaces, size]) => {
      const span = Math.sqrt(w.wingArea * w.aspectRatio);
      const inputs = { ...w, span, meanChord: span / w.aspectRatio };
      const { arm, horizontal, vertical, wettedArea } = size(inputs);

      expect(horizontal === null).toBe(surfaces === "vt");
      expect(vertical === null).toBe(surfaces === "ht");
      if (horizontal)
        expect(
          (arm * horizontal.area) / (inputs.meanChord * w.wingArea)
        ).toBeCloseTo(w.htVolume, 9);
      if (vertical)
        expect((arm * vertical.area) / (span * w.wingArea)).toBeCloseTo(
          w.vtVolume,
          9
        );

      const cone = Math.PI * (w.rootRadius + w.tipRadius) * arm;
      expect(wettedArea).toBeCloseTo(
        cone + 2 * (horizontal?.area ?? 0) + 2 * (vertical?.area ?? 0),
        8
      );
      for (const factor of [0.9, 1.1])
        expect(
          wettedAreaAt(inputs, arm * factor, surfaces).wettedArea
        ).toBeGreaterThan(wettedArea);
    }),
    { numRuns: 200 }
  );
});
