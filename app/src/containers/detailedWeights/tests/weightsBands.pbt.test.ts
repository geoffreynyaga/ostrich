import * as fc from "fast-check";
import { weightsBreakdown } from "../weightsCompute";
import { WORKBOOK_INPUTS } from "./weightsFixture";

test("the weight report scales published component allowances with the design", () => {
  fc.assert(
    fc.property(fc.integer({ min: 1800, max: 12000 }), (mtowLb) => {
      const report = (aircraftType: string) =>
        weightsBreakdown({
          ...WORKBOOK_INPUTS,
          carried: { ...WORKBOOK_INPUTS.carried, aircraftType, mtowLb },
        }).rows;
      const twin = report("GA_Twin");
      const sailplane = report("SailPlane_Unpowered");
      type Key = (typeof twin)[number]["key"];
      const row = (rows: typeof twin, key: Key) => rows.find((r) => r.key === key)!;
      const fraction = (rows: typeof twin, key: Key) => {
        const { lowerLimitLb, upperLimitLb } = row(rows, key);
        if (lowerLimitLb === null || upperLimitLb === null)
          throw new Error(`Missing published limits for ${key}`);
        return (lowerLimitLb + upperLimitLb) / (2 * mtowLb);
      };

      // Sadraey Tables 10.3 and 10.4 give group totals as fractions of gross weight.
      expect(fraction(twin, "wing")).toBeCloseTo(0.14, 6);
      expect(fraction(sailplane, "wing")).toBeCloseTo(0.30, 6);
      expect(fraction(twin, "horizontalTail") + fraction(twin, "verticalTail")).toBeCloseTo(0.02, 6);
      expect(fraction(twin, "mainGear") + fraction(twin, "noseGear")).toBeCloseTo(0.04, 6);
      expect(fraction(twin, "installedEngine")).toBeCloseTo(0.24, 6);
      expect(row(sailplane, "installedEngine")).toMatchObject({
        lowerLimitLb: null, upperLimitLb: null, outsideBand: false,
      });
      expect(row(twin, "avionicSystem")).toMatchObject({
        lowerLimitLb: null, upperLimitLb: null, outsideBand: false,
      });
      expect(row(twin, "hydraulicSystem").outsideBand).toBe(false);
    }),
    process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}
  );
});
