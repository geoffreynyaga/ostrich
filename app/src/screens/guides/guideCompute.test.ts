import {
  computeDragBuildupGuide,
  computeVnGuideEnvelope,
  DRAG_PRESETS,
  VN_PRESETS,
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
