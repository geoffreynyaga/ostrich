import {
  computeDragBuildupGuide,
  computeStabilityGuide,
  computeTailSizingGuide,
  computeVnGuideEnvelope,
  computeVtolHoverGuide,
  DRAG_PRESETS,
  STABILITY_PRESETS,
  TAIL_PRESETS,
  VN_PRESETS,
  VTOL_HOVER_PRESETS,
} from "./guideCompute";

describe("V-n flight envelope guide compute", () => {
  test("computes GA manoeuvre and Pratt gust envelope consistent with FAR 23", () => {
    const result = computeVnGuideEnvelope(VN_PRESETS.ga.inputs);
    expect(result).not.toBeNull();
    expect(result!.wingLoadingKgM2).toBeCloseTo(1150 / 16.2, 4);
    expect(result!.vaMps).toBeCloseTo(
      result!.vsMps * Math.sqrt(VN_PRESETS.ga.inputs.nLimitPos),
      6
    );
    expect(result!.vdMps).toBeCloseTo(
      VN_PRESETS.ga.inputs.cruiseSpeedMps * VN_PRESETS.ga.inputs.diveRatio,
      6
    );
    expect(result!.gustAlleviationKg).toBeGreaterThan(0.5);
    expect(result!.gustAlleviationKg).toBeLessThan(0.88);
    expect(result!.ultimateLoadFactor).toBeCloseTo(
      1.5 * result!.governingLimitG,
      6
    );
    expect(result!.manoeuvreCurve.length).toBeGreaterThan(20);
  });

  test("identifies gust-governed flight envelope for low-wing-loading UAV preset", () => {
    const result = computeVnGuideEnvelope(VN_PRESETS.uav.inputs);
    expect(result).not.toBeNull();
    expect(result!.gustGoverns).toBe(true);
    expect(result!.governingLimitG).toBeGreaterThan(
      VN_PRESETS.uav.inputs.nLimitPos
    );
    expect(result!.warnings.some((w) => /gust loads/i.test(w))).toBe(true);
  });

  test("rejects non-physical inputs cleanly", () => {
    expect(
      computeVnGuideEnvelope({ ...VN_PRESETS.ga.inputs, massKg: 0 })
    ).toBeNull();
    expect(
      computeVnGuideEnvelope({ ...VN_PRESETS.ga.inputs, clMaxNeg: 0.5 })
    ).toBeNull();
    expect(
      computeVnGuideEnvelope({ ...VN_PRESETS.ga.inputs, diveRatio: 1.0 })
    ).toBeNull();
  });
});

describe("Component drag build-up guide compute", () => {
  test("computes realistic GA parasite drag build-up and component shares summing to 100%", () => {
    const result = computeDragBuildupGuide(DRAG_PRESETS.ga.inputs);
    expect(result).not.toBeNull();
    expect(result!.totalCd0).toBeGreaterThan(0.015);
    expect(result!.totalCd0).toBeLessThan(0.045);
    expect(result!.equivalentCfe).toBeGreaterThan(0.002);
    expect(result!.equivalentCfe).toBeLessThan(0.01);

    const shareSum = result!.items.reduce((sum, item) => sum + item.sharePct, 0);
    expect(shareSum).toBeCloseTo(100, 6);
    expect(result!.items.some((i) => i.id === "landing-gear")).toBe(true);
    expect(result!.items.some((i) => i.id === "stopped-rotors")).toBe(false);
  });

  test("includes stopped VTOL lift rotors and external gimbal for VTOL UAV preset", () => {
    const result = computeDragBuildupGuide(DRAG_PRESETS.vtol.inputs);
    expect(result).not.toBeNull();
    expect(result!.items.some((i) => i.id === "stopped-rotors")).toBe(true);
    expect(result!.items.some((i) => i.id === "gimbal")).toBe(true);
    expect(result!.wingReynolds).toBeLessThan(1e6);
    expect(result!.totalCd0).toBeGreaterThan(0.025);
  });

  test("rejects invalid thickness or negative speed", () => {
    expect(
      computeDragBuildupGuide({ ...DRAG_PRESETS.ga.inputs, cruiseSpeedMps: -5 })
    ).toBeNull();
    expect(
      computeDragBuildupGuide({ ...DRAG_PRESETS.ga.inputs, wingTc: 0.6 })
    ).toBeNull();
  });
});

describe("Tail sizing guide compute", () => {
  test("solves minimum-wetted-area tail arm and V-tail equivalent for GA preset", () => {
    const result = computeTailSizingGuide(TAIL_PRESETS.ga.inputs);
    expect(result).not.toBeNull();
    expect(result!.optimumArmM).toBeGreaterThan(3);
    expect(result!.horizontal.area).toBeGreaterThan(1.5);
    expect(result!.vertical.area).toBeGreaterThan(0.8);
    expect(result!.veeAreaM2).toBeCloseTo(
      result!.horizontal.area + result!.vertical.area,
      6
    );
    expect(result!.veeDihedralDeg).toBeGreaterThan(20);
    expect(result!.veeDihedralDeg).toBeLessThan(50);

    // Optimum arm should sit at or below all curve samples in wetted area.
    const minCurveWetted = Math.min(...result!.curve.map((p) => p.wettedArea));
    expect(result!.wettedAreaM2).toBeLessThanOrEqual(minCurveWetted + 1e-3);
  });

  test("handles twin-boom UAV arrangement cleanly", () => {
    const result = computeTailSizingGuide(TAIL_PRESETS.uav.inputs);
    expect(result).not.toBeNull();
    expect(result!.optimumArmM).toBeGreaterThan(0.5);
    expect(result!.curve.length).toBeGreaterThan(20);
  });
});

describe("VTOL UAV hover sizing guide compute", () => {
  test("matches actuator-disc momentum power and altitude penalty", () => {
    const seaLevel = computeVtolHoverGuide(VTOL_HOVER_PRESETS.survey.inputs);
    const highAlt = computeVtolHoverGuide({
      ...VTOL_HOVER_PRESETS.survey.inputs,
      altitudeM: 2500,
    });
    expect(seaLevel).not.toBeNull();
    expect(highAlt).not.toBeNull();
    expect(highAlt!.densityKgM3).toBeLessThan(seaLevel!.densityKgM3);
    expect(highAlt!.electricalBusPowerW).toBeGreaterThan(
      seaLevel!.electricalBusPowerW
    );
    expect(seaLevel!.farWakeVelocityMps).toBeCloseTo(
      2 * seaLevel!.inducedVelocityMps,
      2
    );
    expect(seaLevel!.equivalentEightRotorMm).toBeCloseTo(
      seaLevel!.equivalentFourRotorMm / Math.SQRT2,
      4
    );
  });
});

describe("Static and dynamic flight stability guide compute", () => {
  test("identifies stable GA preset with damped short-period and phugoid modes", () => {
    const result = computeStabilityGuide(STABILITY_PRESETS.gaStable.inputs);
    expect(result).not.toBeNull();
    expect(result!.status).toBe("stable");
    expect(result!.staticMarginPct).toBeGreaterThan(10);
    expect(result!.cmAlphaPerRad).toBeLessThan(0);
    expect(result!.modes.some((m) => m.id === "shortPeriod")).toBe(true);
    expect(result!.modes.some((m) => m.id === "phugoid")).toBe(true);
    expect(result!.modes.every((m) => m.stable)).toBe(true);
  });

  test("identifies aft-CG preset as statically unstable with positive Cm_alpha", () => {
    const result = computeStabilityGuide(STABILITY_PRESETS.gaAft.inputs);
    expect(result).not.toBeNull();
    expect(result!.status).toBe("unstable");
    expect(result!.staticMarginPct).toBeLessThan(0);
    expect(result!.cmAlphaPerRad).toBeGreaterThan(0);
    expect(result!.modes.some((m) => !m.stable)).toBe(true);
  });
});
