import { estimatedFuselageLengthM } from "./fuselageLength";
import { RAYMER_ARM_FRACTIONS, TAIL_VOLUMES } from "./tailSizing";

test("every Raymer aircraft class has a fuselage length, a tail volume and the published arm range", () => {
  // Table 6.3 at 5,850 lb: 0.86 W^0.42 for a twin and 4.37 W^0.23 for a single, in feet.
  expect(estimatedFuselageLengthM("GA_Twin", 5850)! / 0.3048).toBeCloseTo(32.86, 1);
  expect(estimatedFuselageLengthM("GA_Single", 5850)! / 0.3048).toBeCloseTo(32.13, 1);
  expect(Object.keys(TAIL_VOLUMES).length).toBeGreaterThan(0);
  for (const type of Object.keys(TAIL_VOLUMES))
    expect(estimatedFuselageLengthM(type, 5850), type).toBeGreaterThan(0);
  expect(estimatedFuselageLengthM("Airship", 5850)).toBeNull();
  // Table 6.4.
  expect(TAIL_VOLUMES.GA_Single).toEqual({ ht: 0.7, vt: 0.04 });
  expect(TAIL_VOLUMES.Jet_Transport).toEqual({ ht: 1.0, vt: 0.09 });

  const ranges = Object.fromEntries(
    RAYMER_ARM_FRACTIONS.map(({ key, low, high }) => [key, [low, high]])
  );
  expect(ranges).toEqual({
    frontProp: [0.6, 0.6],
    wingEngines: [0.5, 0.55],
    aftEngines: [0.45, 0.5],
    sailplane: [0.65, 0.65],
    canard: [0.3, 0.5],
  });
});
