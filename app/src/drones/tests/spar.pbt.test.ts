import * as fc from "fast-check";

import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { stationsOf } from "../model/geometry";
import { sparRoom } from "../model/spar";
import { createStudy } from "../model/study";

const design = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const wing = geometryOf(createStudy("Spar", design.choices).draft).wing!;

const options = {
  numRuns: 20,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};

test("the widest spar is set by the thinnest section, less its inclination, up or down", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 100, max: 400 }),
      fc.integer({ min: 30, max: 100 }),
      fc.integer({ min: 0, max: 25 }),
      (rootMm, taperPercent, dihedralDeg) => {
        const root = rootMm / 1000;
        const tip = (root * taperPercent) / 100;
        const room = (angle: number) =>
          sparRoom(
            {
              ...wing,
              airfoil: "0012",
              hold: undefined,
              stations: stationsOf({ x: 0, chord: root }, [
                { y: 1, chord: tip, sweepDeg: 0, dihedralDeg: angle },
              ]),
            },
            0.12
          ).depthMm;
        const depthMm = 0.12 * tip * 1000;
        const cos = Math.cos((dihedralDeg * Math.PI) / 180);
        const [up, down] = [room(dihedralDeg), room(-dihedralDeg)];
        expect(up).toBeCloseTo(down, 6);
        expect(up).toBeLessThanOrEqual(depthMm * cos * 1.001);
        // The section is nearly flat over the width of the tube.
        expect(up).toBeGreaterThan(depthMm * cos * 0.94);
      }
    ),
    options
  );
}, 60_000);
