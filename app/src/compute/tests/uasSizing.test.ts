import { describe, expect, it } from "vitest";

import type { UasBatteryPerformance } from "../../api/uasSizing";
import { calculateUasSizing } from "../uasSizing";
import { TWO_STROKE } from "./uasExamples";

const PACK: UasBatteryPerformance = {
  specific_energy_wh_per_kg: 200,
  battery_efficiency: 0.95,
  usable_fraction: 0.8,
  propeller_efficiency: 0.75,
  motor_efficiency: 0.9,
  controller_efficiency: 0.95,
};

describe("calculateUasSizing", () => {
  it("sizes a battery aircraft on Gundlach Eq. 3.54 from its drivetrain parts", () => {
    const result = calculateUasSizing({
      fixed_weights: { payload_lb: 2, avionics_lb: 1, other_lb: 0 },
      fractions: { structure: 0.3, subsystems: 0.05 },
      propulsion: {
        type: "battery",
        aircraft_power_to_weight: 0.08,
        install_factor: 1.1,
        motor_power_to_weight: 2,
        controller_power_to_weight: 8,
        propeller_power_to_weight: 20,
      },
      energy: {
        mission: { objective: "range", range_nm: 54, lift_to_drag: 12 },
        battery: PACK,
      },
    });
    expect(result.propulsion_mass_fraction).toBeCloseTo(
      1.1 * 0.08 * (1 / 2 + 1 / 8 + 1 / 20),
      12
    );
    expect(result.energy_mass_fraction).toBeCloseTo(
      (54 * 1852 * 9.80665) /
        (720_000 * 0.75 * 0.9 * 0.95 * 0.95 * 0.8 * 12),
      9
    );
    const batteryKg = result.weights.energy_lb * 0.45359237;
    expect(result.battery_mass_kg).toBeCloseTo(batteryKg, 10);
    expect(result.usable_energy_wh).toBeCloseTo(200 * batteryKg * 0.95 * 0.8, 9);
  });

  it("carries a chosen engine at its own weight and flags one with too little power", () => {
    const sufficient = calculateUasSizing({
      ...TWO_STROKE,
      propulsion: {
        type: "reciprocating",
        aircraft_power_to_weight: 0.05,
        fixed_weight_lb: 40,
        fixed_power_hp: 50,
      },
    });
    expect(sufficient.propulsion_mass_fraction).toBe(0);
    expect(sufficient.fixed_weight_lb).toBeCloseTo(140, 10);
    expect(sufficient.weights.propulsion_lb).toBeCloseTo(40, 10);
    expect(sufficient.installed_power_to_weight).toBeCloseTo(
      50 / sufficient.weights.takeoff_lb,
      10
    );
    expect(sufficient.warnings.some((w) => w.includes("chosen engine"))).toBe(
      false
    );

    const underpowered = calculateUasSizing({
      ...TWO_STROKE,
      propulsion: {
        type: "reciprocating",
        aircraft_power_to_weight: 0.05,
        fixed_weight_lb: 40,
        fixed_power_hp: 5,
      },
    });
    expect(underpowered.warnings.some((w) => w.includes("chosen engine"))).toBe(
      true
    );
  });
});
