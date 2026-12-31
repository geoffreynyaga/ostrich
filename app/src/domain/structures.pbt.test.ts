import * as fc from "fast-check";

import {
  ALUMINUM_6061_T6,
  analyzeTubeSection,
  plateBucklingStresses,
} from "./structures";

test("isotropic tubes and plates follow the closed-form stress and buckling results", () => {
  fc.assert(
    fc.property(
      fc.record({
        diameterMm: fc.integer({ min: 15, max: 80 }),
        ratio: fc.integer({ min: 12, max: 200 }),
        momentNm: fc.integer({ min: 1, max: 200 }),
        torqueNm: fc.integer({ min: 1, max: 100 }),
        modulusGPa: fc.integer({ min: 40, max: 210 }),
        poissonPercent: fc.integer({ min: 20, max: 40 }),
      }),
      (d) => {
        const nu = d.poissonPercent / 100;
        const modulus = d.modulusGPa * 1e9;
        const material = {
          ...ALUMINUM_6061_T6,
          elasticModulusPa: modulus,
          transverseModulusPa: modulus,
          shearModulusPa: modulus / (2 * (1 + nu)),
          poissonsRatio: nu,
        };
        const outer = d.diameterMm / 1000;
        const wall = outer / d.ratio;
        const tube = analyzeTubeSection({
          outerDiameterM: outer,
          wallThicknessM: wall,
          material,
          bendingMomentNm: d.momentNm,
          torqueNm: d.torqueNm,
        });
        const second = (Math.PI / 64) * (outer ** 4 - (outer - 2 * wall) ** 4);
        expect(tube.momentOfInertiaM4 / second).toBeCloseTo(1, 9);
        expect(
          tube.axialStressPa / ((d.momentNm * outer) / 2 / second)
        ).toBeCloseTo(1, 9);
        expect(
          tube.shearStressPa / ((d.torqueNm * outer) / 4 / second)
        ).toBeCloseTo(1, 9);
        // Raymer Eq. 14.33, or NASA SP-8007 where its knockdown is lower.
        const slenderness = (outer - wall) / 2 / wall;
        const knockdown = 1 - 0.901 * (1 - Math.exp(-Math.sqrt(slenderness) / 16));
        expect(
          (tube.axialBucklingStressPa * slenderness) / modulus
        ).toBeCloseTo(Math.min(0.3, 0.605 * knockdown), 9);

        // A long simply supported plate buckles at k = 4 squashed and 5.34 sheared.
        const plate = plateBucklingStresses(material, outer, wall);
        const unit =
          ((Math.PI ** 2 * modulus) / (12 * (1 - nu ** 2))) * (wall / outer) ** 2;
        expect(plate.compressionPa / unit).toBeCloseTo(4, 9);
        expect(plate.shearPa / unit).toBeCloseTo(5.34, 1);
      }
    ),
    { numRuns: 200 }
  );
});
