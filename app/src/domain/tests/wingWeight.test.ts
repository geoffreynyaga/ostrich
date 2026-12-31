import { leastUltimateLoadFactor } from "../wingWeight";

test("the ultimate load factor is 1.5 times the regulation's 2.1 + 24,000/(W + 10,000), from 2.5 to 3.8", () => {
  expect(leastUltimateLoadFactor(3000)).toBeCloseTo(1.5 * 3.8);
  expect(leastUltimateLoadFactor(14000)).toBeCloseTo(1.5 * 3.1);
  expect(leastUltimateLoadFactor(200000)).toBeCloseTo(1.5 * 2.5);
});
