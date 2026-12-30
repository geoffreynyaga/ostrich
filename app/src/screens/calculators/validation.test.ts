import { calculateMtowSizing } from "../../compute/mtowSizing";
import { densityKgM3 } from "../../domain/atmosphere";
import {
  FT2_PER_M2,
  GRAVITY_MPS2,
  KG_PER_LB,
  KNOT_TO_FPS,
  M_PER_FT,
  MAX_ISA_ALTITUDE_FT,
  SEA_LEVEL_DENSITY_SLUG_FT3,
  densityAt,
} from "../../domain/constants";
import {
  convertStallSpeedInputs,
  convertWingLoadingInputs,
  EMPTY_MTOW_CALC_INPUTS,
  EMPTY_STALL_SPEED_INPUTS,
  EMPTY_WING_LOADING_INPUTS,
  evaluateMtowCalculator,
  evaluateStallSpeed,
  evaluateWingLoading,
  MTOW_WORKED_EXAMPLE,
  STALL_SPEED_WORKED_EXAMPLE,
  WING_LOADING_WORKED_EXAMPLE,
} from "./validation";

describe("Wing loading calculator validation and math", () => {
  test("rejects blank strings before numeric coercion", () => {
    const res = evaluateWingLoading(EMPTY_WING_LOADING_INPUTS, "imperial");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.missingFields).toEqual(["weight", "wingArea"]);
      expect(res.fieldErrors.weight).toMatch(/required/i);
      expect(res.fieldErrors.wingArea).toMatch(/required/i);
    }

    const whitespace = evaluateWingLoading(
      { weight: "   ", wingArea: "174" },
      "imperial"
    );
    expect(whitespace.ok).toBe(false);
    if (!whitespace.ok) {
      expect(whitespace.missingFields).toEqual(["weight"]);
    }
  });

  test("enforces positive weight and wing area", () => {
    const res = evaluateWingLoading({ weight: "0", wingArea: "-10" }, "imperial");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.fieldErrors.weight).toMatch(/greater than 0/i);
      expect(res.fieldErrors.wingArea).toMatch(/greater than 0/i);
    }
  });

  test("computes accurate imperial and metric wing loading", () => {
    const res = evaluateWingLoading(
      WING_LOADING_WORKED_EXAMPLE.imperial.inputs,
      "imperial"
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      const expectedLbFt2 = 2550 / 174;
      const expectedKgM2 = (2550 * KG_PER_LB) / (174 / FT2_PER_M2);
      expect(res.result.wingLoadingLbFt2).toBeCloseTo(expectedLbFt2, 6);
      expect(res.result.wingLoadingKgM2).toBeCloseTo(expectedKgM2, 6);
      expect(res.result.wingLoadingNM2).toBeCloseTo(
        expectedKgM2 * GRAVITY_MPS2,
        4
      );
      expect(res.warnings).toHaveLength(0);
    }
  });

  test("emits advisory warnings outside typical ranges without blocking", () => {
    const light = evaluateWingLoading({ weight: "300", wingArea: "120" }, "imperial");
    expect(light.ok).toBe(true);
    if (light.ok) {
      expect(light.warnings.length).toBeGreaterThan(0);
      expect(light.warnings[0].message).toMatch(/below 4 lb\/ft²/i);
    }

    const heavy = evaluateWingLoading({ weight: "200000", wingArea: "1000" }, "imperial");
    expect(heavy.ok).toBe(true);
    if (heavy.ok) {
      expect(heavy.warnings.length).toBeGreaterThan(0);
      expect(heavy.warnings[0].message).toMatch(/exceeds 150 lb\/ft²/i);
    }
  });

  test("converts entered inputs cleanly between imperial and metric while leaving blanks empty", () => {
    expect(
      convertWingLoadingInputs(EMPTY_WING_LOADING_INPUTS, "imperial", "metric")
    ).toEqual(EMPTY_WING_LOADING_INPUTS);

    const metric = convertWingLoadingInputs(
      { weight: "2550", wingArea: "174" },
      "imperial",
      "metric"
    );
    expect(Number(metric.weight)).toBeCloseTo(2550 * KG_PER_LB, 0);
    expect(Number(metric.wingArea)).toBeCloseTo(174 / FT2_PER_M2, 1);
  });
});

describe("Stall speed calculator validation and ISA math", () => {
  test("rejects blank inputs and enforces physical bounds", () => {
    const empty = evaluateStallSpeed(EMPTY_STALL_SPEED_INPUTS, "imperial");
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.missingFields).toEqual(["wingLoading", "clMax", "altitude"]);
    }

    const invalid = evaluateStallSpeed(
      { wingLoading: "-5", clMax: "0", altitude: String(MAX_ISA_ALTITUDE_FT + 100) },
      "imperial"
    );
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.fieldErrors.wingLoading).toMatch(/greater than 0/i);
      expect(invalid.fieldErrors.clMax).toMatch(/greater than 0/i);
      expect(invalid.fieldErrors.altitude).toMatch(/at most/i);
    }
  });

  test("matches domain ISA density and stall speed formula exactly", () => {
    const res = evaluateStallSpeed(
      STALL_SPEED_WORKED_EXAMPLE.imperial.inputs,
      "imperial"
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      const rho = densityAt(5000);
      const expectedKtas = Math.sqrt((2 * 14.7) / (rho * 1.9)) / KNOT_TO_FPS;
      const expectedKeas =
        Math.sqrt((2 * 14.7) / (SEA_LEVEL_DENSITY_SLUG_FT3 * 1.9)) / KNOT_TO_FPS;

      expect(res.result.densitySlugFt3).toBeCloseTo(rho, 10);
      expect(res.result.densityKgM3).toBeCloseTo(
        densityKgM3(5000 * M_PER_FT),
        10
      );
      expect(res.result.stallSpeedKtas).toBeCloseTo(expectedKtas, 6);
      expect(res.result.stallSpeedKeas).toBeCloseTo(expectedKeas, 6);
      expect(res.result.stallSpeedKtas).toBeGreaterThan(
        res.result.stallSpeedKeas
      );
      expect(res.warnings).toHaveLength(0);
    }
  });

  test("produces consistent results between imperial and metric units", () => {
    const imp = evaluateStallSpeed(
      STALL_SPEED_WORKED_EXAMPLE.imperial.inputs,
      "imperial"
    );
    const converted = convertStallSpeedInputs(
      STALL_SPEED_WORKED_EXAMPLE.imperial.inputs,
      "imperial",
      "metric"
    );
    const met = evaluateStallSpeed(converted, "metric");

    expect(imp.ok && met.ok).toBe(true);
    if (imp.ok && met.ok) {
      expect(met.result.stallSpeedKtas).toBeCloseTo(
        imp.result.stallSpeedKtas,
        1
      );
    }
  });
});

describe("MTOW calculator validation and solver parity", () => {
  test("starts unresolved with all required fields missing", () => {
    const res = evaluateMtowCalculator(EMPTY_MTOW_CALC_INPUTS);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.missingFields).toContain("aircraftType");
      expect(res.missingFields).toContain("crew");
      expect(res.missingFields).toContain("rangeKm");
    }
  });

  test("matches calculateMtowSizing directly for worked example", () => {
    const res = evaluateMtowCalculator(MTOW_WORKED_EXAMPLE.inputs);
    expect(res.ok).toBe(true);
    if (res.ok) {
      const direct = calculateMtowSizing({
        aircraft_type: "GA_Single",
        altitude: 8000,
        pax: 3,
        crew: 1,
        payloadLb: 50,
        range: 1100,
        propellerEfficiency: 0.8,
        sfc: 0.45,
        ldMax: 13,
        aspectRatio: 7.5,
        xAxisLimits: [500, 100_000],
      });
      expect(direct.finalMTOW).toBeDefined();
      expect(res.result.averageMtowLb).toBeCloseTo(direct.finalMTOW!, 6);
      expect(res.result.methods).toHaveLength(4);
      expect(res.result.usefulLoadLb).toBe(200 + 3 * (180 + 50) + 50);
    }
  });

  test("requires jet cruise speed and TSFC for jet categories", () => {
    const res = evaluateMtowCalculator({
      ...MTOW_WORKED_EXAMPLE.inputs,
      aircraftType: "Jet_Transport",
      cruiseSpeedKnots: "",
      sfc: "",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.missingFields).toContain("cruiseSpeedKnots");
      expect(res.missingFields).toContain("sfc");
    }
  });

  test("solves unpowered sailplane with zero fuel without requiring SFC", () => {
    const res = evaluateMtowCalculator({
      ...EMPTY_MTOW_CALC_INPUTS,
      aircraftType: "SailPlane_Unpowered",
      crew: "1",
      pax: "0",
      payloadLb: "20",
      rangeKm: "300",
      altitudeFt: "5000",
      aspectRatio: "22",
      ldMax: "38",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.result.averageFuelLb).toBe(0);
      expect(res.result.averageMtowLb).toBeGreaterThan(res.result.usefulLoadLb);
    }
  });
});
