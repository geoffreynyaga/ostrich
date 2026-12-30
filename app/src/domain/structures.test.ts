import {
  ALUMINUM_2024_T3,
  ALUMINUM_6061_T6,
  WOVEN_CARBON_EPOXY,
  analyzeCapsAndWebsSection,
  analyzeTubeSection,
  compositeLaminate,
  plateBucklingStresses,
} from "./structures";

describe("domain/structures", () => {
  it("computes classical laminate theory stiffnesses for 0/±45/90 carbon", () => {
    const sparCap = compositeLaminate({ fraction0: 0.7, fraction45: 0.2 });
    const web = compositeLaminate({ fraction0: 0.1, fraction45: 0.8 });

    // 0-dominated cap is much stiffer axially than 45-dominated web
    expect(sparCap.elasticModulusPa).toBeGreaterThan(85e9);
    expect(sparCap.elasticModulusPa).toBeGreaterThan(web.elasticModulusPa * 2);
    // 45-dominated web has much higher shear modulus than 0-dominated cap
    expect(web.shearModulusPa).toBeGreaterThan(25e9);
    expect(web.shearModulusPa).toBeGreaterThan(sparCap.shearModulusPa * 2);
    expect(sparCap.densityKgM3).toBe(1600);
  });

  it("rejects invalid ply fractions", () => {
    expect(() =>
      compositeLaminate({ fraction0: 0.7, fraction45: 0.4 })
    ).toThrow();
    expect(() =>
      compositeLaminate({ fraction0: -0.1, fraction45: 0.2 })
    ).toThrow();
  });

  it("flags buckling earlier on thin-walled tubes than thick-walled tubes", () => {
    const thin = analyzeTubeSection({
      outerDiameterM: 0.04,
      wallThicknessM: 0.0004,
      material: ALUMINUM_6061_T6,
      bendingMomentNm: 40,
      torqueNm: 10,
    });
    const thick = analyzeTubeSection({
      outerDiameterM: 0.04,
      wallThicknessM: 0.002,
      material: ALUMINUM_6061_T6,
      bendingMomentNm: 40,
      torqueNm: 10,
    });

    expect(thin.bucklingIndex).toBeGreaterThan(thin.axialStrengthIndex);
    expect(thin.bucklingIndex).toBeGreaterThan(thick.bucklingIndex * 5);
    expect(thick.maxFailureIndex).toBeLessThan(1);
  });

  it("shows box sections carry torsion cleanly while I-beams are soft in torsion", () => {
    const box = analyzeCapsAndWebsSection({
      kind: "box",
      widthM: 0.03,
      heightM: 0.025,
      capThicknessM: 0.0015,
      webThicknessM: 0.001,
      capMaterial: WOVEN_CARBON_EPOXY,
      bendingMomentNm: 50,
      shearN: 80,
      torqueNm: 15,
    });
    const ibeam = analyzeCapsAndWebsSection({
      kind: "ibeam",
      widthM: 0.03,
      heightM: 0.025,
      capThicknessM: 0.0015,
      webThicknessM: 0.001,
      capMaterial: WOVEN_CARBON_EPOXY,
      bendingMomentNm: 50,
      shearN: 80,
      torqueNm: 15,
    });

    expect(box.gjNm2).toBeGreaterThan(ibeam.gjNm2 * 50);
    expect(box.capShearStressPa).toBeLessThan(ibeam.capShearStressPa);
  });

  it("computes plate buckling stresses that scale with (t/b)^2", () => {
    const base = plateBucklingStresses(ALUMINUM_2024_T3, 0.2, 0.001);
    const doubled = plateBucklingStresses(ALUMINUM_2024_T3, 0.2, 0.002);
    expect(doubled.compressionPa / base.compressionPa).toBeCloseTo(4, 6);
    expect(doubled.shearPa / base.shearPa).toBeCloseTo(4, 6);
  });
});
