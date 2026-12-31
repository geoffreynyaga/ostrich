import { expect, it } from "vitest";

import { AERO_CLASSES } from "../aeroClasses";
import { AIRCRAFT_TYPE_CATALOG, getEmptyWeightConstants } from "../aircraftTypes";
import { STALL_LIMITS } from "../stallLimits";

it("every aircraft category a person can choose has its published empty weight constants", () => {
  for (const { value } of AIRCRAFT_TYPE_CATALOG)
    expect(getEmptyWeightConstants(value), value).not.toBeNull();

  // Raymer 6th ed., Table 3.1.
  expect(getEmptyWeightConstants("GA_Single")).toEqual({ a: 2.36, c: -0.18 });
  expect(getEmptyWeightConstants("GA_Twin")).toEqual({ a: 1.51, c: -0.1 });
  expect(getEmptyWeightConstants("UAV_Tac_Recce_or_UCAV")).toEqual({ a: 1.67, c: -0.16 });
  expect(getEmptyWeightConstants("UAV_High_Altitude")).toEqual({ a: 2.75, c: -0.18 });
  expect(getEmptyWeightConstants("UAV_Small")).toEqual({ a: 0.97, c: -0.06 });
});

it("stall limits and drag ranges are the published ones", () => {
  const stall = Object.fromEntries(STALL_LIMITS.map((row) => [row.value, row]));
  expect(stall.ultralight.limit_kcas).toBe(24);
  expect(stall.light_sport).toMatchObject({ limit_kcas: 45, speed: "VS1" });
  expect(stall.far23_single).toMatchObject({ limit_kcas: 61, speed: "VS0" });
  expect(stall.far23_light_twin.limit_kcas).toBe(61);
  // These rules set no stall speed, so a derived figure must not pass for a limit.
  expect(stall.far23_amendment_64).toMatchObject({ limit_kcas: null, derived_kcas: 61 });
  expect(stall.far25_transport).toMatchObject({ limit_kcas: null, derived_kcas: 107 });
  expect(stall.uas_part_107).toMatchObject({ limit_kcas: null, derived_kcas: null });

  // Gudmundsson, Table 3-1.
  const drag = Object.fromEntries(AERO_CLASSES.map((row) => [row.value, row]));
  expect(drag.ga_trainer).toMatchObject({ cd_min_low: 0.03, cd_min_high: 0.035 });
  expect(drag.ga_single_fixed_gear).toMatchObject({
    cd_takeoff_low: 0.038,
    cd_takeoff_high: 0.045,
  });
  expect(drag.biplane.cl_takeoff).toBe(0.4);
});
