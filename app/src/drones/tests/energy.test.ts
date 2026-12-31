import { flightModel, powerPolar, type EnergyResult } from "../model/energy";
import { geometryOf } from "../model/designFields";
import { FLYING_WING } from "./fixtures";
import { testStudy } from "./renderDrones";

const fly = (changes: Record<string, string> = {}, battery = 4) => {
  const model = flightModel(testStudy({ ...FLYING_WING, ...changes }).draft);
  return typeof model === "function" ? model(10, battery) : model;
};
const flown = (
  changes: Record<string, string> = {},
  battery = 4
): EnergyResult => {
  const result = fly(changes, battery);
  if (result.status !== "ok") throw new Error(result.message);
  return result;
};
/** A 4 m by 0.5 m wing at 20 m/s, worked from the drag and power equations. */
function byHand(massKg: number, densityKgM3: number) {
  const q = 0.5 * densityKgM3 * 400;
  const weight = massKg * 9.80665;
  const cl = weight / (q * 2);
  const { wettedM2 } = geometryOf(testStudy(FLYING_WING).draft);
  const cd = (0.005 * wettedM2!) / 2 + cl ** 2 / (Math.PI * 8 * 0.8);
  return { weight, levelW: (q * 2 * cd * 20) / 0.8 };
}
const DENSITY_100_M = 1.225 * (1 - (0.0065 * 100) / 288.15) ** 4.2559;

test("each phase is climb, level flight and electronics, counted once", () => {
  const [pack] = flown().packs;
  const [out, back] = pack.phases;
  const heavy = byHand(15, DENSITY_100_M);
  const light = byHand(10, DENSITY_100_M);
  const climbHours = 100 / 2 / 3600;
  const levelHours = 60 / 72;

  expect(out.levelWh / (heavy.levelW * levelHours)).toBeCloseTo(1, 4);
  expect(
    out.climbWh / ((heavy.levelW + (heavy.weight * 2) / 0.8) * climbHours)
  ).toBeCloseTo(1, 4);
  expect(out.auxiliaryWh).toBeCloseTo(20 * (climbHours + levelHours), 8);
  expect(back.massKg).toBe(10);
  expect(back.climbWh).toBe(0);
  expect(back.levelWh / (light.levelW * levelHours)).toBeCloseTo(1, 4);
  expect(pack.drawnWh).toBeCloseTo(out.totalWh + back.totalWh, 10);
});

test("vtol hover energy is added when hover time, figure of merit, and lift rotors are set", () => {
  const withoutHover = flown({
    launch: "vtol",
    lift: "separate",
    landing: "vertical",
    liftSystemId: "mn601-170-21-12s",
  });
  const withHover = flown({
    launch: "vtol",
    lift: "separate",
    landing: "vertical",
    liftSystemId: "mn601-170-21-12s",
    hoverTimeS: "120",
    hoverFm: "65",
  });
  expect(withHover.hoverWh).toBeGreaterThan(0);
  expect(withHover.hoverW).toBeGreaterThan(0);
  expect(withHover.packs[0].drawnWh).toBeCloseTo(
    withoutHover.packs[0].drawnWh + withHover.hoverWh,
    6
  );
  expect(withHover.gaps).toEqual([
    "Transition between hover and wing-borne cruise",
  ]);
});

test("the power curve finds the speeds of least power, least drag and longest range", () => {
  const { draft } = testStudy(FLYING_WING);
  const polar = powerPolar(draft, 15, 45)!;
  // Least drag by hand, where induced drag equals the drag at zero lift.
  const { wettedM2 } = geometryOf(draft);
  const cd0 = (0.005 * wettedM2!) / 2;
  const cl = Math.sqrt(cd0 * Math.PI * 8 * 0.8);
  const byHandMps = Math.sqrt(
    (2 * 15 * 9.80665) / (DENSITY_100_M * 2 * cl)
  );
  expect(polar.minDragKmh / (byHandMps * 3.6)).toBeCloseTo(1, 4);
  expect(polar.minDragKmh / polar.minPowerKmh).toBeCloseTo(3 ** 0.25, 9);
  const flyable = polar.points.filter(({ speedKmh }) => speedKmh >= 45);
  const least = Math.min(...flyable.map(({ whPerKm }) => whPerKm));
  expect(
    flyable.find(({ speedKmh }) => speedKmh === polar.bestRangeKmh)!.whPerKm
  ).toBe(least);
  const speeds = polar.points.map(({ speedKmh }) => speedKmh);
  for (const speed of [45, 72, polar.minPowerKmh, polar.minDragKmh]) {
    expect(Math.min(...speeds)).toBeLessThanOrEqual(speed);
    expect(Math.max(...speeds)).toBeGreaterThanOrEqual(speed);
  }
});
