import {
  WOVEN_CARBON_EPOXY,
  analyzeCapsAndWebsSection,
  compositeLaminate,
} from "./structures";

test("a closed box carries torsion by shear flow and an I-beam only by twisting its plates", () => {
  const section = {
    widthM: 0.03,
    heightM: 0.025,
    capThicknessM: 0.0015,
    webThicknessM: 0.001,
    capMaterial: WOVEN_CARBON_EPOXY,
    torqueNm: 15,
  };
  // Bredt: GJ = 4A²/∮ds/(Gt) and τ = T/(2At), with A = 0.029 m × 0.0235 m.
  const box = analyzeCapsAndWebsSection({ kind: "box", ...section });
  expect(box.gjNm2).toBeCloseTo(108.43, 1);
  expect(box.capShearStressPa / 1e6).toBeCloseTo(7.337, 2);
  // Open section: J = Σbt³/3 and τ = Tt/J.
  const beam = analyzeCapsAndWebsSection({ kind: "ibeam", ...section });
  expect(beam.gjNm2).toBeCloseTo(0.3742, 4);
  expect(beam.capShearStressPa / 1e6).toBeCloseTo(300.7, 1);
});

test("equal plies at 0, +45, -45 and 90 degrees make a laminate alike in every direction", () => {
  const even = compositeLaminate({ fraction0: 0.25, fraction45: 0.5 });
  expect(even.transverseModulusPa / even.elasticModulusPa).toBeCloseTo(1, 10);
  expect(
    even.shearModulusPa / (even.elasticModulusPa / (2 * (1 + even.poissonsRatio)))
  ).toBeCloseTo(1, 10);
  // With every ply along the span it is the AS4/3501-6 ply itself.
  const ply = compositeLaminate({ fraction0: 1, fraction45: 0 });
  expect(ply.elasticModulusPa / 1e9).toBeCloseTo(126, 6);
  expect(ply.shearModulusPa / 1e9).toBeCloseTo(6.6, 6);
  expect(() =>
    compositeLaminate({ fraction0: 0.7, fraction45: 0.4 })
  ).toThrow();
});
