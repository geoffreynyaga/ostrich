/**
 * Shared wing-structure mechanics: classical laminate theory for 0/±45/90
 * composites, thin-walled tube crippling and torsion buckling, and plate
 * buckling for rectangular box and I-beam spars.
 *
 * Formulas follow:
 * - Jones, "Mechanics of Composite Materials", 2nd ed., Ch. 4 (laminate CLT)
 * - Soden, Hinton & Kaddour, Composites Science and Technology 58, 1998 (AS4/3501-6 ply)
 * - Raymer, "Aircraft Design: A Conceptual Approach", 5th ed., Eq. 14.33 (tube crippling)
 * - NASA SP-8007, "Buckling of Thin-Walled Circular Cylinders", 1968, Eqs. 4, 5, 27, 28, 32
 * - Vinson & Sierakowski, "The Behavior of Structures Composed of Composite Materials", Ch. 5
 * - Stroud & Agranoff, NASA TN D-8257, 1976, Table III, Eqs. 23-28 (plate buckling)
 * - Timoshenko & Gere, "Theory of Elastic Stability", 2nd ed., §9.6
 *
 * Ported with attribution from Peter Sharpe's AeroSandbox (MIT License),
 * `aerosandbox/structures/sections.py` and `aerosandbox/structures/buckling.py`.
 */

export interface StructuralMaterial {
  /** Elastic modulus along the span, E [Pa]. */
  elasticModulusPa: number;
  /** Shear modulus, G [Pa]. */
  shearModulusPa: number;
  /** Density [kg/m³]. */
  densityKgM3: number;
  /** Allowable axial stress along the span [Pa]. */
  axialStrengthPa: number;
  /** Allowable shear stress [Pa]. */
  shearStrengthPa: number;
  /** Elastic modulus across the span, for orthotropic buckling [Pa]. */
  transverseModulusPa: number;
  /** Poisson's ratio [-]. */
  poissonsRatio: number;
}

export const ALUMINUM_2024_T3: StructuralMaterial = {
  elasticModulusPa: 73.1e9,
  shearModulusPa: 28e9,
  densityKgM3: 2780,
  axialStrengthPa: 290e6,
  shearStrengthPa: 283e6,
  transverseModulusPa: 73.1e9,
  poissonsRatio: 0.33,
};

export const ALUMINUM_6061_T6: StructuralMaterial = {
  elasticModulusPa: 69e9,
  shearModulusPa: 26e9,
  densityKgM3: 2700,
  axialStrengthPa: 275e6,
  shearStrengthPa: 207e6,
  transverseModulusPa: 69e9,
  poissonsRatio: 0.33,
};

/** Balanced 0/90 woven carbon/epoxy tube properties matching `drones/model/tube.ts`. */
export const WOVEN_CARBON_EPOXY: StructuralMaterial = {
  elasticModulusPa: 70e9,
  shearModulusPa: 5e9,
  densityKgM3: 1550,
  axialStrengthPa: 550e6,
  shearStrengthPa: 90e6,
  transverseModulusPa: 70e9,
  poissonsRatio: 0.1,
};

export interface LaminateOptions {
  /** Fraction of plies at 0° (along the span, carrying bending) [0..1]. */
  fraction0: number;
  /** Fraction of plies at ±45° (carrying shear and torsion) [0..1]. */
  fraction45: number;
  /** Allowable fiber strain [-]. Typical design values: 0.003 to 0.005. */
  allowableStrain?: number;
  /** Ply longitudinal modulus E1 [Pa]. Default: AS4/3501-6 (126 GPa). */
  e1Pa?: number;
  /** Ply transverse modulus E2 [Pa]. Default: AS4/3501-6 (11 GPa). */
  e2Pa?: number;
  /** Ply in-plane shear modulus G12 [Pa]. Default: AS4/3501-6 (6.6 GPa). */
  g12Pa?: number;
  /** Ply major Poisson's ratio nu12 [-]. Default: 0.28. */
  nu12?: number;
  /** Laminate density [kg/m³]. Default: 1600 kg/m³. */
  densityKgM3?: number;
}

/**
 * Equivalent orthotropic properties of a symmetric 0/±45/90 unidirectional
 * carbon/epoxy laminate via classical laminate theory (Jones Ch. 4).
 */
export function compositeLaminate({
  fraction0,
  fraction45,
  allowableStrain = 0.004,
  e1Pa = 126e9,
  e2Pa = 11e9,
  g12Pa = 6.6e9,
  nu12 = 0.28,
  densityKgM3 = 1600,
}: LaminateOptions): StructuralMaterial {
  const fraction90 = 1 - fraction0 - fraction45;
  if (
    fraction0 < -1e-9 ||
    fraction45 < -1e-9 ||
    fraction90 < -1e-9
  ) {
    throw new Error(
      "Ply fractions must be non-negative and sum to at most 1."
    );
  }
  const f0 = Math.max(0, fraction0);
  const f45 = Math.max(0, fraction45);
  const f90 = Math.max(0, fraction90);

  const nu21 = (nu12 * e2Pa) / e1Pa;
  const denom = 1 - nu12 * nu21;
  const q11 = e1Pa / denom;
  const q22 = e2Pa / denom;
  const q12 = nu12 * q22;
  const q66 = g12Pa;

  const qxx45 = (q11 + q22 + 2 * q12) / 4 + q66;
  const qxy45 = (q11 + q22 + 2 * q12) / 4 - q66;
  const qss45 = (q11 + q22 - 2 * q12) / 4;

  const axx = f0 * q11 + f90 * q22 + f45 * qxx45;
  const ayy = f0 * q22 + f90 * q11 + f45 * qxx45;
  const axy = (f0 + f90) * q12 + f45 * qxy45;
  const ass = (f0 + f90) * q66 + f45 * qss45;

  const elasticModulusPa = axx - (axy * axy) / ayy;
  const transverseModulusPa = ayy - (axy * axy) / axx;

  return {
    elasticModulusPa,
    shearModulusPa: ass,
    densityKgM3,
    axialStrengthPa: elasticModulusPa * allowableStrain,
    shearStrengthPa: ass * 2 * allowableStrain,
    transverseModulusPa,
    poissonsRatio: axy / ayy,
  };
}

function poissonsProduct(m: StructuralMaterial): number {
  return (m.poissonsRatio ** 2 * m.transverseModulusPa) / m.elasticModulusPa;
}

/**
 * Critical buckling stresses [Pa] for a long flat plate (isotropic or
 * symmetric laminate) with sides along the span.
 * NASA TN D-8257 Table III Eqs. 24-27; Timoshenko & Gere §9.6.
 */
export function plateBucklingStresses(
  material: StructuralMaterial,
  widthM: number,
  thicknessM: number
): {
  compressionPa: number;
  bendingPa: number;
  shearPa: number;
  compressionWithFreeSidePa: number;
} {
  const nuProd = poissonsProduct(material);
  const q11 = material.elasticModulusPa / (1 - nuProd);
  const q22 = material.transverseModulusPa / (1 - nuProd);
  const q12 = material.poissonsRatio * q22;
  const q66 = material.shearModulusPa;

  const theta = Math.sqrt(q11 * q22) / (q12 + 2 * q66);
  const shearCoeff =
    theta > 1
      ? Math.pow(q11 * q22 ** 3, 0.25) * (8.125 + 5.045 / theta)
      : Math.sqrt(q22 * (q12 + 2 * q66)) *
        (11.7 + 0.532 * theta + 0.938 * theta ** 2);
  const compressionCoeff =
    2 * Math.PI ** 2 * (Math.sqrt(q11 * q22) + q12 + 2 * q66);

  const scale = (thicknessM / widthM) ** 2 / 12;
  return {
    compressionPa: compressionCoeff * scale,
    bendingPa: (23.9 / 4) * compressionCoeff * scale,
    shearPa: 4 * shearCoeff * scale,
    compressionWithFreeSidePa: 12 * q66 * scale,
  };
}

/**
 * Equivalent isotropic modulus for orthotropic cylindrical shell buckling
 * (Vinson & Sierakowski Ch. 5).
 */
export function shellBucklingModulus(material: StructuralMaterial): number {
  const meanModulus = Math.sqrt(
    material.elasticModulusPa * material.transverseModulusPa
  );
  const shearRatio =
    (2 * material.shearModulusPa * (1 + Math.sqrt(poissonsProduct(material)))) /
    meanModulus;
  return meanModulus * Math.sqrt(Math.min(1, shearRatio));
}

export interface TubeSectionResult {
  areaM2: number;
  massPerLengthKgM: number;
  momentOfInertiaM4: number;
  eiNm2: number;
  gjNm2: number;
  axialStressPa: number;
  shearStressPa: number;
  axialBucklingStressPa: number;
  shearBucklingStressPa: number;
  axialStrengthIndex: number;
  shearStrengthIndex: number;
  bucklingIndex: number;
  maxFailureIndex: number;
}

/**
 * Round thin-walled tube section stresses, crippling/torsion buckling
 * (Raymer Eq. 14.33 + NASA SP-8007 Eqs. 4, 5, 27, 28, 32), and failure indices.
 */
export function analyzeTubeSection({
  outerDiameterM,
  wallThicknessM,
  material,
  bendingMomentNm = 0,
  shearN = 0,
  torqueNm = 0,
}: {
  outerDiameterM: number;
  wallThicknessM: number;
  material: StructuralMaterial;
  bendingMomentNm?: number;
  shearN?: number;
  torqueNm?: number;
}): TubeSectionResult {
  const meanDiameterM = outerDiameterM - wallThicknessM;
  const outerRadiusM = outerDiameterM / 2;
  const meanRadiusM = meanDiameterM / 2;
  const areaM2 = Math.PI * meanDiameterM * wallThicknessM;
  const momentOfInertiaM4 =
    (areaM2 * (meanDiameterM ** 2 + wallThicknessM ** 2)) / 8;
  const eiNm2 = material.elasticModulusPa * momentOfInertiaM4;
  const gjNm2 = material.shearModulusPa * 2 * momentOfInertiaM4;
  const massPerLengthKgM = material.densityKgM3 * areaM2;

  const axialStressPa =
    (Math.abs(bendingMomentNm) * outerRadiusM) / momentOfInertiaM4;
  const shearStressPa =
    (Math.abs(torqueNm) * outerRadiusM) / (2 * momentOfInertiaM4) +
    (2 * Math.abs(shearN)) / areaM2;

  const rOverT = meanRadiusM / wallThicknessM;
  const thinWallFactor = 1 - 0.901 * (1 - Math.exp(-Math.sqrt(rOverT) / 16));
  const eShell = shellBucklingModulus(material);
  const cripplingStressPa = 0.3 * eShell * (wallThicknessM / meanRadiusM);
  const axialBucklingStressPa =
    cripplingStressPa * Math.min(1, (0.605 / 0.3) * thinWallFactor);

  const nuProd = poissonsProduct(material);
  const shearBucklingStressPa =
    ((0.67 *
      Math.pow(
        material.elasticModulusPa * material.transverseModulusPa ** 3,
        0.25
      )) /
      (3 * Math.SQRT2 * Math.pow(1 - nuProd, 0.75))) *
    Math.pow(wallThicknessM / meanRadiusM, 1.5);

  const axialStrengthIndex = axialStressPa / material.axialStrengthPa;
  const shearStrengthIndex = shearStressPa / material.shearStrengthPa;
  const bucklingIndex =
    axialStressPa / axialBucklingStressPa +
    shearStressPa / shearBucklingStressPa;

  return {
    areaM2,
    massPerLengthKgM,
    momentOfInertiaM4,
    eiNm2,
    gjNm2,
    axialStressPa,
    shearStressPa,
    axialBucklingStressPa,
    shearBucklingStressPa,
    axialStrengthIndex,
    shearStrengthIndex,
    bucklingIndex,
    maxFailureIndex: Math.max(
      axialStrengthIndex,
      shearStrengthIndex,
      bucklingIndex
    ),
  };
}

export interface BeamSectionResult {
  areaM2: number;
  massPerLengthKgM: number;
  eiNm2: number;
  gjNm2: number;
  capAxialStressPa: number;
  webAxialStressPa: number;
  capShearStressPa: number;
  webShearStressPa: number;
  capAxialStrengthIndex: number;
  webAxialStrengthIndex: number;
  capShearStrengthIndex: number;
  webShearStrengthIndex: number;
  capBucklingIndex: number;
  webBucklingIndex: number;
  maxFailureIndex: number;
}

/**
 * Rectangular box (2 webs) or I-beam (1 web) spar section analysis with
 * combined axial/shear/torsion stresses and NASA TN D-8257 plate buckling.
 */
export function analyzeCapsAndWebsSection({
  kind,
  widthM,
  heightM,
  capThicknessM,
  webThicknessM,
  capMaterial,
  webMaterial = capMaterial,
  bendingMomentNm = 0,
  shearN = 0,
  torqueNm = 0,
}: {
  kind: "box" | "ibeam";
  widthM: number;
  heightM: number;
  capThicknessM: number;
  webThicknessM: number;
  capMaterial: StructuralMaterial;
  webMaterial?: StructuralMaterial;
  bendingMomentNm?: number;
  shearN?: number;
  torqueNm?: number;
}): BeamSectionResult {
  const nWebs = kind === "box" ? 2 : 1;
  const webHeightM = heightM - 2 * capThicknessM;
  const eCap = capMaterial.elasticModulusPa;
  const eWeb = webMaterial.elasticModulusPa;

  const areaM2 =
    2 * widthM * capThicknessM + nWebs * webHeightM * webThicknessM;
  const massPerLengthKgM =
    capMaterial.densityKgM3 * 2 * widthM * capThicknessM +
    webMaterial.densityKgM3 * nWebs * webHeightM * webThicknessM;
  const eiNm2 =
    (eCap * widthM * (heightM ** 3 - webHeightM ** 3)) / 12 +
    (eWeb * nWebs * webThicknessM * webHeightM ** 3) / 12;

  let gjNm2: number;
  let capTorqueShearPa: number;
  let webTorqueShearPa: number;

  if (kind === "box") {
    const enclosedArea = (widthM - webThicknessM) * (heightM - capThicknessM);
    const flexibility =
      (2 * (widthM - webThicknessM)) /
        (capThicknessM * capMaterial.shearModulusPa) +
      (2 * (heightM - capThicknessM)) /
        (webThicknessM * webMaterial.shearModulusPa);
    gjNm2 = (4 * enclosedArea ** 2) / flexibility;
    const shearFlow = Math.abs(torqueNm) / (2 * enclosedArea);
    capTorqueShearPa = shearFlow / capThicknessM;
    webTorqueShearPa = shearFlow / webThicknessM;
  } else {
    gjNm2 =
      (capMaterial.shearModulusPa * 2 * widthM * capThicknessM ** 3 +
        webMaterial.shearModulusPa * webHeightM * webThicknessM ** 3) /
      3;
    const twistRate = Math.abs(torqueNm) / gjNm2;
    capTorqueShearPa = twistRate * capMaterial.shearModulusPa * capThicknessM;
    webTorqueShearPa = twistRate * webMaterial.shearModulusPa * webThicknessM;
  }

  const curvature = Math.abs(bendingMomentNm) / eiNm2;
  const capAxialStressPa = eCap * curvature * (heightM / 2);
  const webBendingStrain = curvature * (webHeightM / 2);
  const webAxialStressPa = eWeb * webBendingStrain;

  const eq =
    (eCap * widthM * capThicknessM * (heightM - capThicknessM)) / 2 +
    (eWeb * nWebs * webThicknessM * webHeightM ** 2) / 8;
  const webShearStressPa =
    webTorqueShearPa +
    (Math.abs(shearN) * eq) / (eiNm2 * nWebs * webThicknessM);
  const capShearStressPa = capTorqueShearPa;

  let capBucklingIndex: number;
  if (kind === "box") {
    const critCap = plateBucklingStresses(capMaterial, widthM, capThicknessM);
    capBucklingIndex =
      capAxialStressPa / critCap.compressionPa +
      (capShearStressPa / critCap.shearPa) ** 2;
  } else {
    const critCap = plateBucklingStresses(
      capMaterial,
      widthM / 2,
      capThicknessM
    );
    capBucklingIndex = capAxialStressPa / critCap.compressionWithFreeSidePa;
  }

  const critWeb = plateBucklingStresses(webMaterial, webHeightM, webThicknessM);
  const webBucklingIndex =
    (webAxialStressPa / critWeb.bendingPa) ** 2 +
    (webShearStressPa / critWeb.shearPa) ** 2;

  const capAxialStrengthIndex = capAxialStressPa / capMaterial.axialStrengthPa;
  const webAxialStrengthIndex = webAxialStressPa / webMaterial.axialStrengthPa;
  const capShearStrengthIndex = capShearStressPa / capMaterial.shearStrengthPa;
  const webShearStrengthIndex = webShearStressPa / webMaterial.shearStrengthPa;

  return {
    areaM2,
    massPerLengthKgM,
    eiNm2,
    gjNm2,
    capAxialStressPa,
    webAxialStressPa,
    capShearStressPa,
    webShearStressPa,
    capAxialStrengthIndex,
    webAxialStrengthIndex,
    capShearStrengthIndex,
    webShearStrengthIndex,
    capBucklingIndex,
    webBucklingIndex,
    maxFailureIndex: Math.max(
      capAxialStrengthIndex,
      webAxialStrengthIndex,
      capShearStrengthIndex,
      webShearStrengthIndex,
      capBucklingIndex,
      webBucklingIndex
    ),
  };
}
