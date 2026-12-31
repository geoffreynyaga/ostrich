import * as fc from "fast-check";

import { UasSizingError, type UasSizingRequest } from "../../api/uasSizing";
import { calculateUasSizing } from "../uasSizing";

const designs = fc.record({
  energy: fc.constantFrom("fuel" as const, "jet" as const, "battery" as const),
  payloadLb: fc.integer({ min: 1, max: 1000 }),
  structurePercent: fc.integer({ min: 15, max: 60 }),
  hours: fc.integer({ min: 1, max: 24 }),
  speedKt: fc.integer({ min: 30, max: 120 }),
  liftToDrag: fc.integer({ min: 8, max: 25 }),
});

const PERFORMANCE = {
  fuel: { fuel: { bsfc_lb_per_hp_h: 0.6, propeller_efficiency: 0.7 } },
  jet: { jet: { tsfc_per_h: 0.8 } },
  battery: {
    battery: {
      specific_energy_wh_per_kg: 250,
      battery_efficiency: 0.95,
      usable_fraction: 0.8,
      propeller_efficiency: 0.75,
      motor_efficiency: 0.9,
      controller_efficiency: 0.95,
    },
  },
};

test("weights close or the sizing is refused, and a range equals the same time at speed", () => {
  fc.assert(
    fc.property(designs, (d) => {
      const structure = d.structurePercent / 100;
      const request = (objective: "range" | "endurance"): UasSizingRequest => ({
        fixed_weights: { payload_lb: d.payloadLb, avionics_lb: 2, other_lb: 0 },
        fractions: { structure, subsystems: 0.05 },
        propulsion: {
          type: d.energy === "fuel" ? "reciprocating" : d.energy,
          mass_fraction: 0.08,
        },
        energy: {
          mission: {
            objective,
            airspeed_kt: d.speedKt,
            lift_to_drag: d.liftToDrag,
            ...(objective === "range"
              ? { range_nm: d.hours * d.speedKt }
              : { endurance_h: d.hours }),
          },
          ...PERFORMANCE[d.energy],
        },
      });
      const attempt = (objective: "range" | "endurance") => {
        try {
          return calculateUasSizing(request(objective));
        } catch (error) {
          expect(error).toBeInstanceOf(UasSizingError);
          return null;
        }
      };
      const byTime = attempt("endurance");
      const byRange = attempt("range");
      expect(byRange === null).toBe(byTime === null);
      if (d.energy === "jet") {
        const available = Math.exp((-d.hours * 0.8) / d.liftToDrag);
        expect(byTime !== null).toBe(available > structure + 0.05 + 0.08);
      }
      if (!byTime || !byRange) return;

      const energy = byTime.energy_mass_fraction;
      expect(byRange.energy_mass_fraction).toBeCloseTo(energy, 10);
      if (d.energy === "jet")
        expect(energy).toBeCloseTo(
          1 - Math.exp((-d.hours * 0.8) / d.liftToDrag),
          10
        );
      const open = 1 - structure - 0.05 - 0.08 - energy;
      expect(open).toBeGreaterThan(0);
      expect((byTime.weights.takeoff_lb * open) / (d.payloadLb + 2)).toBeCloseTo(
        1,
        8
      );

      const { sweep } = byTime;
      expect(sweep[0].energy_mass_fraction).toBe(0);
      const end = sweep.at(-1)!;
      expect(end.energy_mass_fraction).toBeGreaterThanOrEqual(energy);
      expect(end.energy_mass_fraction).toBeLessThan(1 - structure - 0.05 - 0.08);
      expect(end.takeoff_lb).toBeGreaterThanOrEqual(byTime.weights.takeoff_lb);
      const weights = sweep.map((at) => at.takeoff_lb);
      expect(weights).toEqual([...weights].sort((a, b) => a - b));
    }),
    {
      numRuns: 200,
      // A feasible jet close to the limit once fell outside its own chart.
      examples: [[{
        energy: "jet", payloadLb: 100, structurePercent: 51,
        hours: 6, speedKt: 90, liftToDrag: 11,
      }]],
      ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
      ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
    }
  );
});
