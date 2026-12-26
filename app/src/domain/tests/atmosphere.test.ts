import { expect, it } from "vitest";

import {
  densityKgM3,
  dynamicViscosityPaS,
  speedOfSoundMps,
} from "../atmosphere";

it("matches the US Standard Atmosphere, 1976, at sea level and the tropopause", () => {
  expect(densityKgM3(0)).toBeCloseTo(1.225, 6);
  expect(speedOfSoundMps(0)).toBeCloseTo(340.294, 2);
  expect(dynamicViscosityPaS(0)).toBeCloseTo(1.7894e-5, 9);
  expect(speedOfSoundMps(11_000)).toBeCloseTo(295.07, 2);
  expect(dynamicViscosityPaS(11_000)).toBeCloseTo(1.4216e-5, 9);
});

it("holds temperature constant through the lower stratosphere", () => {
  expect(speedOfSoundMps(20_000)).toBe(speedOfSoundMps(11_000));
  expect(dynamicViscosityPaS(20_000)).toBe(dynamicViscosityPaS(11_000));
  expect(densityKgM3(20_000)).toBeLessThan(densityKgM3(11_000));
});
