import * as fc from "fast-check";
import {
  convertStallSpeedInputs,
  convertWingLoadingInputs,
  evaluateMtowCalculator,
  evaluateStallSpeed,
  evaluateWingLoading,
  MTOW_WORKED_EXAMPLE,
  type MtowCalcField,
} from "./validation";

const tenths = (min: number, max: number) =>
  fc.integer({ min: min * 10, max: max * 10 }).map((n) => n / 10);
const text = (value: number) => String(value);

const options = {
  numRuns: 200,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};

/** Fails the property unless the calculator accepts the entries. */
function solved<R>(evaluation: { ok: true; result: R } | { ok: false }): R {
  if (!evaluation.ok) throw new Error("The calculator rejected valid entries.");
  return evaluation.result;
}

test("wing loading and stall speed describe the same aircraft in either unit system", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 500, max: 200_000 }),
      fc.integer({ min: 50, max: 3_000 }),
      tenths(0.8, 3.5),
      fc.integer({ min: 0, max: 36_000 }),
      (weightLb, areaFt2, clMax, altitudeFt) => {
        const wing = { weight: text(weightLb), wingArea: text(areaFt2) };
        const loading = solved(evaluateWingLoading(wing, "imperial"));
        // 1 lb = 0.45359237 kg and 1 ft = 0.3048 m, exactly.
        const kgM2 = (weightLb * 0.45359237) / (areaFt2 * 0.3048 ** 2);
        expect(loading.wingLoadingKgM2 / kgM2).toBeCloseTo(1, 5);
        expect(loading.wingLoadingNM2 / (kgM2 * 9.80665)).toBeCloseTo(1, 5);
        const metricWing = solved(
          evaluateWingLoading(
            convertWingLoadingInputs(wing, "imperial", "metric"),
            "metric"
          )
        );
        expect(metricWing.wingLoadingLbFt2 / (weightLb / areaFt2)).toBeCloseTo(1, 2);

        const flight = {
          wingLoading: text(loading.wingLoadingLbFt2),
          clMax: text(clMax),
          altitude: text(altitudeFt),
        };
        const stall = solved(evaluateStallSpeed(flight, "imperial"));
        // Lift at the stall speed carries the weight in standard air.
        const density = 1.225 * (1 - 6.87559e-6 * altitudeFt) ** 4.25588;
        const speed = stall.stallSpeedKtas * (1852 / 3600);
        const lift = 0.5 * density * speed ** 2 * clMax;
        expect(Math.abs(lift / (kgM2 * 9.80665) - 1)).toBeLessThan(2e-3);
        expect(stall.stallSpeedKeas / stall.stallSpeedKtas).toBeCloseTo(
          Math.sqrt(density / 1.225),
          3
        );
        const metricStall = solved(
          evaluateStallSpeed(
            convertStallSpeedInputs(flight, "imperial", "metric"),
            "metric"
          )
        );
        expect(metricStall.stallSpeedKtas / stall.stallSpeedKtas).toBeCloseTo(1, 2);
      }
    ),
    options
  );
});

const missions = fc.record({
  aircraftType: fc.constantFrom("GA_Single", "GA_Twin", "Homebuilt_Composite"),
  crew: fc.integer({ min: 1, max: 2 }),
  pax: fc.integer({ min: 0, max: 4 }),
  payloadLb: fc.integer({ min: 0, max: 400 }),
  rangeKm: fc.integer({ min: 200, max: 1200 }),
  ldMax: fc.integer({ min: 11, max: 16 }),
});

test("takeoff weight is the load, fuel and empty weight, and grows with range", () => {
  fc.assert(
    fc.property(missions, (mission) => {
      const at = (rangeKm: number) =>
        solved(
          evaluateMtowCalculator({
            ...MTOW_WORKED_EXAMPLE.inputs,
            aircraftType: mission.aircraftType,
            crew: text(mission.crew),
            pax: text(mission.pax),
            payloadLb: text(mission.payloadLb),
            ldMax: text(mission.ldMax),
            rangeKm: text(rangeKm),
          })
        );
      const near = at(mission.rangeKm);
      const far = at(mission.rangeKm + 100);
      // 200 lb for each crew member, 180 lb and 50 lb of bags for each passenger.
      const load = 200 * mission.crew + 230 * mission.pax + mission.payloadLb;
      near.methods.forEach((method, i) => {
        expect(load + method.fuelLb + method.emptyLb).toBeCloseTo(method.mtowLb, 3);
        expect(far.methods[i].mtowLb).toBeGreaterThan(method.mtowLb);
      });
    }),
    options
  );
});

test("takeoff weight is not calculated when a required entry is blank or not physical", () => {
  const required = fc.constantFrom<MtowCalcField>(
    "aircraftType",
    "crew",
    "pax",
    "payloadLb",
    "rangeKm",
    "altitudeFt",
    "aspectRatio",
    "ldMax",
    "propellerEfficiency",
    "sfc"
  );
  fc.assert(
    fc.property(required, fc.constantFrom("", "   ", "-1", "abc"), (field, value) => {
      const inputs = { ...MTOW_WORKED_EXAMPLE.inputs, [field]: value };
      const result = evaluateMtowCalculator(inputs);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(Object.keys(result.fieldErrors)).toEqual([field]);
      expect(result.missingFields).toEqual(value.trim() ? [] : [field]);
    }),
    options
  );
});
