import * as fc from "fast-check";

import { createStudy } from "../model/study";
import { timeRequirement } from "../model/timeFields";

const options = {
  numRuns: 200,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};

test("time on station is added to a deadline's travel, never counted twice", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 10, max: 600 }),
      fc.integer({ min: 1, max: 600 }),
      fc.integer({ min: 1, max: 200 }),
      (requiredMin, stationMin, legKm) => {
        const time = (choices: Record<string, string>) =>
          timeRequirement(
            createStudy("Time", {
              profile: "station-return",
              outboundKm: String(legKm),
              returnKm: String(legKm),
              requiredTime: String(requiredMin),
              timeUnit: "min",
              ...choices,
            }).draft
          );
        expect(time({ timeMeasure: "station" })).toMatchObject({
          stationMin: requiredMin,
          travelMin: null,
        });

        const deadline = time({
          timeMeasure: "deadline",
          stationTime: String(stationMin),
        });
        const travelMin = requiredMin - stationMin;
        if (travelMin <= 0) {
          expect(deadline.conflicts).not.toEqual([]);
          expect(deadline.groundSpeedKmh).toBeNull();
        } else {
          expect(deadline.travelMin).toBeCloseTo(travelMin, 8);
          expect(deadline.groundSpeedKmh).toBeCloseTo(
            (2 * legKm * 60) / travelMin,
            6
          );
        }
        expect(time({ timeMeasure: "deadline" }).groundSpeedKmh).toBeNull();
      }
    ),
    options
  );
});
