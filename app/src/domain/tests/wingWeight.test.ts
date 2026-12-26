import { describe, expect, it } from "vitest";

import { leastUltimateLoadFactor } from "../wingWeight";

describe("leastUltimateLoadFactor", () => {
  it("caps the limit at 3.8 for light aircraft", () => {
    expect(leastUltimateLoadFactor(3000)).toBeCloseTo(1.5 * 3.8);
  });

  it("follows the weight formula between the cap and the floor", () => {
    expect(leastUltimateLoadFactor(14000)).toBeCloseTo(1.5 * 3.1);
  });

  it("holds the limit at 2.5 for heavy transports", () => {
    expect(leastUltimateLoadFactor(200000)).toBeCloseTo(1.5 * 2.5);
  });
});
