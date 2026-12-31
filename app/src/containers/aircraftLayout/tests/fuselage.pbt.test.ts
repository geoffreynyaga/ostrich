import * as fc from "fast-check";

import { frame, fuselageProfileFor } from "../../../domain/layout/fuselage";

const size = (min: number, max: number) => fc.double({ min, max, noNaN: true });

test("every fuselage shape closes at both ends and never exceeds its entered size", () => {
  fc.assert(
    fc.property(
      fc.constantFrom(
        "GA_Twin",
        "Military_cargo_or_bomber",
        "Agricultural",
        "SailPlane_Unpowered",
        "Flying_Boat"
      ),
      size(4, 40),
      size(0.6, 5),
      size(0.6, 5),
      size(0, 1),
      (type, length, width, depth, t) => {
        const body = { length, width, depth, profile: fuselageProfileFor(type) };
        const nose = frame(body, 0);
        const tail = frame(body, 1);
        expect([nose.x, nose.rz, nose.ry]).toEqual([0, 0, 0]);
        expect([tail.x, tail.rz, tail.ry]).toEqual([length, 0, 0]);

        const section = frame(body, t);
        expect(section.rz).toBeGreaterThan(-1e-12);
        expect(section.ry).toBeGreaterThan(-1e-12);
        expect(section.rz).toBeLessThanOrEqual((width / 2) * (1 + 1e-9));
        expect(section.ry).toBeLessThanOrEqual((depth / 2) * (1 + 1e-9));
      }
    )
  );
});
