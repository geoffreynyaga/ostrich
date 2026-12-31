import * as fc from "fast-check";

import { toggleLock, writeChoices } from "../model/fields";
import { judge } from "../model/objectives";
import { runSearch, type SearchState } from "../model/search";
import { variablesOf } from "../model/searchFields";
import { createStudy } from "../model/study";
import { FLYING_WING } from "./fixtures";

const options = {
  numRuns: 8,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};

function finish(draft: Parameters<typeof judge>[0], budget: number) {
  let last: SearchState | null = null;
  for (const state of runSearch({ draft, budget })) last = state;
  return last!;
}

test("either method repeats itself and offers only passing, unlocked designs between the bounds", () => {
  fc.assert(
    fc.property(
      fc.record({
        searchMethod: fc.constantFrom("random", "evolution"),
        searchSeed: fc.integer({ min: 0, max: 9999 }).map(String),
        searchReach: fc.integer({ min: 10, max: 35 }).map(String),
        "weight.span": fc.integer({ min: 10, max: 90 }).map(String),
      }),
      fc.constantFrom("span", "rootChord", "tipChord"),
      (entries, locked) => {
        const { draft: open } = createStudy("Search", {
          ...FLYING_WING,
          mount: "belly",
          rootChord: "0.6",
          tipChord: "0.4",
          "weight.mass": "60",
          ...entries,
        });
        const draft = toggleLock(open, locked);
        const found = finish(draft, 80);
        expect(finish(draft, 80)).toEqual(found);
        expect(found.feasible.length).toBeGreaterThan(0);

        const bounds = variablesOf(draft);
        for (const { choices, values } of found.feasible) {
          expect(choices).not.toHaveProperty(locked);
          for (const { id, low, high } of bounds) {
            expect(Number(choices[id]), id).toBeGreaterThanOrEqual(low - 1e-4);
            expect(Number(choices[id]), id).toBeLessThanOrEqual(high + 1e-4);
          }
          const again = judge(writeChoices(draft, choices));
          expect(again.refusal).toBeNull();
          expect(again.values).toEqual(values);
        }

        const scores = found.best.map(({ score }) => score);
        expect(scores).toEqual([...scores].sort((a, b) => b - a));

        // Mass is the first objective and span the fifth. Less of each is better.
        const beats = (a: number[], b: number[]) =>
          a[0] <= b[0] && a[4] <= b[4] && (a[0] < b[0] || a[4] < b[4]);
        const expected = found.feasible.filter(
          ({ values }) =>
            !found.feasible.some((other) => beats(other.values, values))
        );
        expect(new Set(found.unbeaten.map(({ index }) => index))).toEqual(
          new Set(expected.map(({ index }) => index))
        );
      }
    ),
    options
  );
}, 60_000);
