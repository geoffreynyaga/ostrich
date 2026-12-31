import { WORKBOOK_INPUTS } from "./vnFixture";
import {
  DEFAULT_GUST_INPUTS,
  deriveVn,
  deriveVnGusts,
  vnEnvelope,
  vnWarnings,
} from "./vnCompute";

function close(actual: number, expected: number): boolean {
  return Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected));
}

const derived = deriveVn(WORKBOOK_INPUTS);

it("reproduces the V-n sheet's load factors, speeds and envelope", () => {
  expect(close(derived.minimumLimitLoadFactor, 3.6141955835962145)).toBe(true);
  expect(close(derived.ultimateLoadFactor, 5.7)).toBe(true);
  expect(close(derived.landingLoadFactor, 4.5)).toBe(true);
  expect(close(derived.cornerSpeedKcas, 118.91094624262631)).toBe(true);
  expect(close(derived.negativeCornerSpeedKcas, 82.3839201873281)).toBe(true);
  expect(vnWarnings(WORKBOOK_INPUTS, derived)).toHaveLength(0);

  const envelope = [
    [0, 0, 0],
    [20, 0.1074978845438929, -0.0895815704532441],
    [40, 0.4299915381755716, -0.3583262818129764],
    [61, 0.9999990709695639, -0.8333325591413033],
    [66.8221830555584, 1.2, -1],
    [82.3839201873281, 1.824, -1.52],
    [118.91094624262631, 3.8, -1.52],
    [196, 3.8, -1.52],
  ];
  const points = vnEnvelope(WORKBOOK_INPUTS, derived);
  for (const [speed, upper, lower] of envelope) {
    const point = points.find(({ speedKcas }) => close(speedKcas, speed))!;
    expect(close(point.upperLoadFactor, upper)).toBe(true);
    expect(close(point.lowerLoadFactor, lower)).toBe(true);
  }
});

it("checks the chosen limit against the FAR 23 floor and Pratt gust loads", () => {
  // Worked by hand from FAR 23.341 at 22.69 lb/ft², 50 ft/s at VC, 25 at VD.
  const gusts = deriveVnGusts(WORKBOOK_INPUTS, derived, DEFAULT_GUST_INPUTS);
  expect(gusts.massRatioMu).toBeCloseTo(22.707, 3);
  expect(gusts.gustAlleviationKg).toBeCloseTo(0.71347, 5);
  expect(gusts.nGustVcPos).toBeCloseTo(3.1983, 4);
  expect(gusts.nGustVcNeg).toBeCloseTo(-1.1983, 4);
  expect(gusts.nGustVdPos).toBeCloseTo(2.5388, 4);
  expect(gusts.governingUltimateLoadFactor).toBeCloseTo(5.7, 9);

  const light = { ...WORKBOOK_INPUTS, mtowLb: 2400, limitLoadFactor: 3 };
  const lightDerived = deriveVn(light);
  const lightGusts = deriveVnGusts(light, lightDerived, DEFAULT_GUST_INPUTS);
  expect(lightGusts.governingUltimateLoadFactor).toBeCloseTo(
    1.5 * lightGusts.nGustVcPos,
    9
  );
  expect(
    vnWarnings(light, lightDerived, lightGusts).map(({ key }) => key)
  ).toEqual(
    expect.arrayContaining([
      "below-far23-floor",
      "gust-governs-positive",
      "gust-governs-negative",
    ])
  );
});
