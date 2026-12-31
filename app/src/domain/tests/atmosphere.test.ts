import {
  densityKgM3,
  dynamicViscosityPaS,
  speedOfSoundMps,
} from "../atmosphere";

test("matches the US Standard Atmosphere, 1976, from sea level into the stratosphere", () => {
  expect(densityKgM3(0)).toBeCloseTo(1.225, 6);
  expect(speedOfSoundMps(0)).toBeCloseTo(340.294, 2);
  expect(dynamicViscosityPaS(0)).toBeCloseTo(1.7894e-5, 9);
  expect(densityKgM3(11_000)).toBeCloseTo(0.3639, 3);
  expect(speedOfSoundMps(11_000)).toBeCloseTo(295.07, 2);
  expect(dynamicViscosityPaS(11_000)).toBeCloseTo(1.4216e-5, 9);
  expect(densityKgM3(20_000)).toBeCloseTo(0.088, 3);
  expect(speedOfSoundMps(20_000)).toBeCloseTo(295.07, 2);
});
