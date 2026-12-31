import * as fc from "fast-check";

import { geometryOf } from "../model/designFields";
import { DESIGNS } from "../model/designs";
import { writeChoices } from "../model/fields";
import { createStudy } from "../model/study";

const { choices } = DESIGNS.find(({ id }) => id === "vtol-survey")!;
const straight = createStudy("Panels", {
  ...choices,
  rootChord: "0.4",
  tipChord: "0.2",
  dihedral: "0",
}).draft;

const options = {
  numRuns: 100,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};

const angle = fc.integer({ min: -10, max: 30 });

test("breaks on a straight wing change nothing, and each panel rises at its own angle", () => {
  fc.assert(
    fc.property(
      fc.uniqueArray(fc.integer({ min: 10, max: 90 }), {
        minLength: 3,
        maxLength: 3,
      }),
      fc.tuple(angle, angle, angle, angle),
      (unsorted, angles) => {
        const shares = [...unsorted].sort((a, b) => a - b);
        const chordAt = (share: number) => String(0.4 - (0.2 * share) / 100);
        const { sweep } = choices;
        const cut = (tilts: number[]) =>
          geometryOf(
            writeChoices(straight, {
              outline: "four",
              breakShare: String(shares[0]),
              breakChord: chordAt(shares[0]),
              outerSweep: sweep,
              break2Share: String(shares[1]),
              break2Chord: chordAt(shares[1]),
              panel3Sweep: sweep,
              break3Share: String(shares[2]),
              break3Chord: chordAt(shares[2]),
              panel4Sweep: sweep,
              dihedral: String(tilts[0]),
              outerDihedral: String(tilts[1]),
              panel3Dihedral: String(tilts[2]),
              panel4Dihedral: String(tilts[3]),
            })
          );
        const whole = geometryOf(straight);
        const flat = cut([0, 0, 0, 0]);
        expect(flat.areaM2).toBeCloseTo(whole.areaM2!, 9);
        expect(flat.mac!.chord).toBeCloseTo(whole.mac!.chord, 9);
        expect(flat.mac!.x).toBeCloseTo(whole.mac!.x, 9);
        expect(flat.wettedM2).toBeCloseTo(whole.wettedM2!, 9);

        const bent = cut(angles);
        const ends = [0, ...shares, 100];
        const rise = angles.reduce(
          (sum, degrees, i) =>
            sum +
            ((ends[i + 1] - ends[i]) / 100) *
              (bent.spanM! / 2) *
              Math.tan((degrees * Math.PI) / 180),
          0
        );
        expect(bent.wing!.stations.at(-1)!.z).toBeCloseTo(rise, 9);
        expect(bent.areaM2).toBeCloseTo(whole.areaM2!, 9);
      }
    ),
    options
  );
});
