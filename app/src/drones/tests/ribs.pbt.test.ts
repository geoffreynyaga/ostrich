import * as fc from "fast-check";

import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { equipment } from "../model/equipment";
import type { Point } from "../model/mesh";
import { readRibs, ribPlaces, type Ribs } from "../model/ribs";
import { createStudy } from "../model/study";

const design = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const { draft } = createStudy("Ribs", design.choices);
const { wing, body, spanM } = geometryOf(draft);
const parts = equipment(draft, geometryOf(draft), null);
const { ribs: base } = readRibs(draft) as { ribs: Ribs };
const lift = parts.find(({ id }) => id === "lift2")!;
const servo = parts.find(({ id }) => id === "right")!;
const at = ([x, , z]: Point, y: number): Point => [x, y, z];

const options = {
  numRuns: 300,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};

const mm = (min: number, max: number) => fc.integer({ min, max });
/** The boom stays inboard of the aileron, and the servo anywhere abreast of it. */
const fitted = fc.record({
  thicknessMm: mm(2, 5),
  gapBodyMm: mm(20, 300),
  gapGrowthMm: mm(0, 200),
  boomYMm: mm(200, 550),
  boomMm: mm(15, 60),
  servoYMm: mm(700, 1300),
  servoSide: fc.constantFrom(-1, 1),
  aileronMm: mm(650, 1000),
  aileronLengthMm: mm(120, 400),
});

test("ribs hold the boom, the aileron and both ends of the wing without touching anything", () => {
  fc.assert(
    fc.property(fitted, (c) => {
      const ribs = {
        ...base,
        thicknessMm: c.thicknessMm,
        gapsMm: [c.gapBodyMm, c.gapBodyMm + c.gapGrowthMm] as [number, number],
      };
      const boomY = c.boomYMm / 1000;
      const servoY = c.servoYMm / 1000;
      const ends: [number, number] = [
        c.aileronMm / 1000,
        (c.aileronMm + c.aileronLengthMm) / 1000,
      ];
      const places = ribPlaces(
        wing!,
        body,
        [
          { ...lift, point: at(lift.point, boomY), boomMm: c.boomMm, jointMm: undefined },
          { ...servo, point: at(servo.point, c.servoSide * servoY), sizeMm: [23, 12, 24] },
        ],
        ribs,
        { ends }
      );
      const plate = c.thicknessMm / 1000;
      const [first, last] = [places[0], places.at(-1)!];
      expect(first, "first rib").toBeCloseTo(0.075 + plate / 2, 6);
      expect(last, "last rib").toBeCloseTo(spanM! / 2 - plate / 2, 6);

      const reach = (c.boomMm / 1000 + plate) / 2;
      for (const y of [boomY - reach, boomY + reach])
        expect(places, "rib beside the boom").toContainEqual(
          expect.closeTo(y, 6)
        );
      for (const [y, width] of [
        [boomY, c.boomMm / 1000],
        [servoY, 0.012],
      ])
        expect(
          Math.min(...places.map((rib) => Math.abs(rib - y))),
          "clear of parts"
        ).toBeGreaterThanOrEqual((width + plate) / 2 - 1e-9);
      expect(
        places.some((y) => y > ends[0] - 0.08 && y < ends[0]),
        "rib inboard of the aileron"
      ).toBe(true);
      expect(
        places.some((y) => y > ends[1] && y < ends[1] + 0.08),
        "rib outboard of the aileron"
      ).toBe(true);

      places.slice(1).forEach((y, i) => {
        const gap = y - places[i];
        expect(gap, "thickness").toBeGreaterThanOrEqual(plate - 1e-9);
        const share = (y - first) / (last - first);
        const allowed = (c.gapBodyMm + c.gapGrowthMm * share) / 1000;
        // A rib moved off the boom or servo opens the gap by at most its width.
        const moved = Math.max(c.boomMm, 12) / 1000 + plate;
        expect(gap, "widest gap").toBeLessThanOrEqual(allowed + moved);
      });
    }),
    options
  );
});
