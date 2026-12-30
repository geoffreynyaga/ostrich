import {
  densityKgM3,
  dynamicViscosityPaS,
  speedOfSoundMps,
} from "../../domain/atmosphere";
import {
  GRAVITY_MPS2,
  KG_PER_LB,
  SEA_LEVEL_DENSITY_KG_M3,
} from "../../domain/constants";

/** Mixed laminar (Blasius) + turbulent (Prandtl-Schlichting) flat-plate Cf. */
function mixedSkinFriction(
  re: number,
  mach: number,
  laminarFraction: number
): number {
  const safeRe = Math.max(re, 1e3);
  const cfLam = 1.328 / Math.sqrt(safeRe);
  const cfTurb =
    0.455 / (Math.log10(safeRe) ** 2.58 * (1 + 0.144 * mach * mach) ** 0.65);
  return laminarFraction * cfLam + (1 - laminarFraction) * cfTurb;
}

/** Raymer 6th ed., Eq. 12.30 lifting-surface form factor. */
function surfaceFormFactor(
  tc: number,
  maxThicknessX: number,
  mach: number,
  sweepDeg: number
): number {
  const sweepRad = (sweepDeg * Math.PI) / 180;
  const machTerm =
    mach > 0.05 ? 1.34 * mach ** 0.18 * Math.cos(sweepRad) ** 0.28 : 1;
  return (
    (1 + (0.6 / maxThicknessX) * tc + 100 * tc ** 4) * Math.max(1, machTerm)
  );
}

/** Raymer 6th ed., Eq. 12.31 fuselage form factor from fineness ratio f = L/D. */
function fuselageFormFactor(fineness: number): number {
  const f = Math.max(1.5, fineness);
  return 1 + 60 / f ** 3 + f / 400;
}

export interface VnGuideInputs {
  massKg: number;
  wingAreaM2: number;
  aspectRatio: number;
  clMax: number;
  clMaxNeg: number;
  cruiseSpeedMps: number;
  diveRatio: number;
  nLimitPos: number;
  nLimitNeg: number;
  gustVcMps: number;
  gustVdMps: number;
}

export interface VnCurvePoint {
  speedMps: number;
  upperN: number;
  lowerN: number;
}

export interface VnGuideResult {
  wingLoadingKgM2: number;
  meanChordM: number;
  liftSlopePerRad: number;
  massRatioMu: number;
  gustAlleviationKg: number;
  far23FloorG: number;
  vsMps: number;
  vsNegMps: number;
  vaMps: number;
  vcMps: number;
  vdMps: number;
  nLimitPos: number;
  nLimitNeg: number;
  nGustVcPos: number;
  nGustVcNeg: number;
  nGustVdPos: number;
  nGustVdNeg: number;
  governingLimitG: number;
  ultimateLoadFactor: number;
  gustGoverns: boolean;
  manoeuvreCurve: VnCurvePoint[];
  warnings: string[];
}

export const VN_PRESETS: Record<
  "ga" | "uav",
  { label: string; summary: string; inputs: VnGuideInputs }
> = {
  ga: {
    label: "Light GA aircraft (1,150 kg)",
    summary: "Four-seat single-engine trainer at sea level (FAR 23 normal)",
    inputs: {
      massKg: 1150,
      wingAreaM2: 16.2,
      aspectRatio: 7.4,
      clMax: 1.5,
      clMaxNeg: -1.1,
      cruiseSpeedMps: 62,
      diveRatio: 1.4,
      nLimitPos: 3.8,
      nLimitNeg: -1.52,
      gustVcMps: 15.24,
      gustVdMps: 7.62,
    },
  },
  uav: {
    label: "Fixed-wing survey UAV (5.5 kg)",
    summary: "Composite mapping drone at 72 km/h cruise (low wing loading)",
    inputs: {
      massKg: 5.5,
      wingAreaM2: 0.52,
      aspectRatio: 9.2,
      clMax: 1.25,
      clMaxNeg: -0.94,
      cruiseSpeedMps: 20,
      diveRatio: 1.25,
      nLimitPos: 3.8,
      nLimitNeg: -1.52,
      gustVcMps: 15.24,
      gustVdMps: 7.62,
    },
  },
};

/**
 * Computes the SI manoeuvre and Pratt-gust V-n flight envelope using the same
 * FAR 23 / Raymer §14.3 equations implemented in Ostrich's flight envelope solver.
 */
export function computeVnGuideEnvelope(
  inputs: VnGuideInputs
): VnGuideResult | null {
  const {
    massKg,
    wingAreaM2,
    aspectRatio,
    clMax,
    clMaxNeg,
    cruiseSpeedMps,
    diveRatio,
    nLimitPos,
    nLimitNeg,
    gustVcMps,
    gustVdMps,
  } = inputs;

  if (
    !(massKg > 0) ||
    !(wingAreaM2 > 0) ||
    !(aspectRatio > 0) ||
    !(clMax > 0) ||
    !(clMaxNeg < 0) ||
    !(cruiseSpeedMps > 0) ||
    !(diveRatio >= 1.1) ||
    !(nLimitPos >= 1) ||
    !(nLimitNeg < 0) ||
    gustVcMps < 0 ||
    gustVdMps < 0 ||
    !Object.values(inputs).every(Number.isFinite)
  ) {
    return null;
  }

  const rho0 = SEA_LEVEL_DENSITY_KG_M3;
  const ws = massKg / wingAreaM2;
  const spanM = Math.sqrt(aspectRatio * wingAreaM2);
  const meanChordM = wingAreaM2 / spanM;
  const liftSlopePerRad =
    (2 * Math.PI * aspectRatio) / (2 + Math.sqrt(aspectRatio * aspectRatio + 4));

  const weightN = massKg * GRAVITY_MPS2;
  const kPos = (0.5 * rho0 * wingAreaM2 * clMax) / weightN;
  const kNeg = (0.5 * rho0 * wingAreaM2 * clMaxNeg) / weightN;

  const vsMps = Math.sqrt(1 / kPos);
  const vsNegMps = Math.sqrt(-1 / kNeg);
  const vaMps = Math.sqrt(nLimitPos / kPos);
  const vcMps = cruiseSpeedMps;
  const vdMps = cruiseSpeedMps * diveRatio;

  const weightLb = massKg / KG_PER_LB;
  const far23FloorG = Math.min(3.8, 2.1 + 24000 / (weightLb + 10000));

  const massRatioMu = (2 * ws) / (rho0 * meanChordM * liftSlopePerRad);
  const gustAlleviationKg = (0.88 * massRatioMu) / (5.3 + massRatioMu);
  const deltaN = (vMps: number, uMps: number) =>
    (gustAlleviationKg * uMps * vMps * liftSlopePerRad * rho0) /
    (2 * ws * GRAVITY_MPS2);

  const dVc = deltaN(vcMps, gustVcMps);
  const dVd = deltaN(vdMps, gustVdMps);
  const nGustVcPos = 1 + dVc;
  const nGustVcNeg = 1 - dVc;
  const nGustVdPos = 1 + dVd;
  const nGustVdNeg = 1 - dVd;

  const governingLimitG = Math.max(nLimitPos, nGustVcPos, nGustVdPos);
  const ultimateLoadFactor = 1.5 * governingLimitG;
  const gustGoverns = Math.max(nGustVcPos, nGustVdPos) > nLimitPos;

  const count = 49;
  const manoeuvreCurve: VnCurvePoint[] = Array.from({ length: count }, (_, i) => {
    const speedMps = (vdMps * i) / (count - 1);
    return {
      speedMps,
      upperN: Math.min(kPos * speedMps * speedMps, nLimitPos),
      lowerN: Math.max(kNeg * speedMps * speedMps, nLimitNeg),
    };
  });

  const warnings: string[] = [];
  if (nLimitPos < far23FloorG - 1e-3) {
    warnings.push(
      `Chosen positive limit (${nLimitPos.toFixed(2)} g) sits below the FAR 23 normal-category floor (${far23FloorG.toFixed(2)} g) for this weight.`
    );
  }
  if (vaMps > vdMps) {
    warnings.push(
      `Manoeuvring speed VA (${vaMps.toFixed(1)} m/s) exceeds dive speed VD (${vdMps.toFixed(1)} m/s).`
    );
  }
  if (gustGoverns) {
    warnings.push(
      `Gust loads (${governingLimitG.toFixed(2)} g) exceed the ${nLimitPos.toFixed(1)} g manoeuvre limit at ${ws.toFixed(1)} kg/m² wing loading.`
    );
  }

  return {
    wingLoadingKgM2: ws,
    meanChordM,
    liftSlopePerRad,
    massRatioMu,
    gustAlleviationKg,
    far23FloorG,
    vsMps,
    vsNegMps,
    vaMps,
    vcMps,
    vdMps,
    nLimitPos,
    nLimitNeg,
    nGustVcPos,
    nGustVcNeg,
    nGustVdPos,
    nGustVdNeg,
    governingLimitG,
    ultimateLoadFactor,
    gustGoverns,
    manoeuvreCurve,
    warnings,
  };
}

export interface DragGuideInputs {
  cruiseSpeedMps: number;
  altitudeM: number;
  wingAreaM2: number;
  wingMacM: number;
  wingTc: number;
  wingSweepDeg: number;
  wingLaminarPct: number;
  fuselageLengthM: number;
  fuselageDiameterM: number;
  fuselageWettedM2: number;
  fuselageLaminarPct: number;
  tailWettedM2: number;
  tailMacM: number;
  tailTc: number;
  tailInterferenceQ: number;
  gearFrontalM2: number;
  gimbalFrontalM2: number;
  stoppedRotorCount: number;
  stoppedRotorDiameterMm: number;
  excrescencePct: number;
}

export interface DragGuideRow {
  id: string;
  label: string;
  reynolds: number | null;
  cf: number | null;
  formFactor: number | null;
  wettedM2: number | null;
  cd0: number;
  sharePct: number;
  note: string;
}

export interface DragGuideResult {
  densityKgM3: number;
  mach: number;
  wingReynolds: number;
  totalWettedM2: number;
  subtotalCd0: number;
  excrescenceCd0: number;
  totalCd0: number;
  equivalentCfe: number;
  items: DragGuideRow[];
}

export const DRAG_PRESETS: Record<
  "ga" | "vtol",
  { label: string; summary: string; inputs: DragGuideInputs }
> = {
  ga: {
    label: "Single-engine GA aircraft",
    summary: "Four-seat metal piston cruise at 62 m/s and 2,400 m",
    inputs: {
      cruiseSpeedMps: 62,
      altitudeM: 2400,
      wingAreaM2: 16.2,
      wingMacM: 1.5,
      wingTc: 0.12,
      wingSweepDeg: 0,
      wingLaminarPct: 10,
      fuselageLengthM: 8.2,
      fuselageDiameterM: 1.35,
      fuselageWettedM2: 24.5,
      fuselageLaminarPct: 5,
      tailWettedM2: 8.8,
      tailMacM: 1.05,
      tailTc: 0.09,
      tailInterferenceQ: 1.04,
      gearFrontalM2: 0.14,
      gimbalFrontalM2: 0,
      stoppedRotorCount: 0,
      stoppedRotorDiameterMm: 0,
      excrescencePct: 7,
    },
  },
  vtol: {
    label: "Fixed-wing VTOL survey UAV",
    summary: "Composite quadplane at 22 m/s with 4 stopped lift rotors and gimbal",
    inputs: {
      cruiseSpeedMps: 22,
      altitudeM: 150,
      wingAreaM2: 0.68,
      wingMacM: 0.27,
      wingTc: 0.12,
      wingSweepDeg: 2,
      wingLaminarPct: 25,
      fuselageLengthM: 1.35,
      fuselageDiameterM: 0.16,
      fuselageWettedM2: 0.54,
      fuselageLaminarPct: 10,
      tailWettedM2: 0.28,
      tailMacM: 0.15,
      tailTc: 0.09,
      tailInterferenceQ: 1.08,
      gearFrontalM2: 0,
      gimbalFrontalM2: 0.008,
      stoppedRotorCount: 4,
      stoppedRotorDiameterMm: 430,
      excrescencePct: 5,
    },
  },
};

/**
 * Component parasite drag build-up using Ostrich's exact mixed laminar/turbulent
 * flat-plate Cf, Raymer Eq. 12.30–12.31 form factors, and Raymer Table 12.6 /
 * Gundlach Ch. 5 miscellaneous drag terms.
 */
export function computeDragBuildupGuide(
  inputs: DragGuideInputs
): DragGuideResult | null {
  if (
    !(inputs.cruiseSpeedMps > 0) ||
    inputs.altitudeM < 0 ||
    inputs.altitudeM > 20000 ||
    !(inputs.wingAreaM2 > 0) ||
    !(inputs.wingMacM > 0) ||
    !(inputs.wingTc > 0 && inputs.wingTc < 0.4) ||
    inputs.wingLaminarPct < 0 ||
    inputs.wingLaminarPct > 100 ||
    !(inputs.fuselageLengthM > 0) ||
    !(inputs.fuselageDiameterM > 0) ||
    !(inputs.fuselageWettedM2 > 0) ||
    inputs.fuselageLaminarPct < 0 ||
    inputs.fuselageLaminarPct > 100 ||
    inputs.tailWettedM2 < 0 ||
    !(inputs.tailMacM > 0) ||
    !(inputs.tailTc > 0 && inputs.tailTc < 0.4) ||
    !(inputs.tailInterferenceQ >= 1) ||
    inputs.gearFrontalM2 < 0 ||
    inputs.gimbalFrontalM2 < 0 ||
    inputs.stoppedRotorCount < 0 ||
    inputs.stoppedRotorDiameterMm < 0 ||
    inputs.excrescencePct < 0 ||
    inputs.excrescencePct > 100 ||
    !Object.values(inputs).every(Number.isFinite)
  ) {
    return null;
  }

  const rho = densityKgM3(inputs.altitudeM);
  const mu = dynamicViscosityPaS(inputs.altitudeM);
  const mach = inputs.cruiseSpeedMps / speedOfSoundMps(inputs.altitudeM);
  const sRef = inputs.wingAreaM2;

  const wingLam = inputs.wingLaminarPct / 100;
  const bodyLam = inputs.fuselageLaminarPct / 100;
  const excShare = inputs.excrescencePct / 100;

  // Exposed wing wetted area approximation from Raymer Eq. 12.16:
  // Swet = 2 * S_exp * (1 + 0.25 * t/c) for standard thickness airfoils.
  const wingWettedM2 = 2 * sRef * (1 + 0.25 * inputs.wingTc);
  const wingRe = (rho * inputs.cruiseSpeedMps * inputs.wingMacM) / mu;
  const wingCf = mixedSkinFriction(wingRe, mach, wingLam);
  const wingFf = surfaceFormFactor(inputs.wingTc, 0.3, mach, inputs.wingSweepDeg);
  const wingCd0 = (wingCf * wingFf * 1.0 * wingWettedM2) / sRef;

  const rawItems: Array<Omit<DragGuideRow, "sharePct">> = [
    {
      id: "wing",
      label: "Main wing",
      reynolds: wingRe,
      cf: wingCf,
      formFactor: wingFf,
      wettedM2: wingWettedM2,
      cd0: wingCd0,
      note: `Q = 1.00, laminar ${inputs.wingLaminarPct.toFixed(0)}%`,
    },
  ];

  const fineness = inputs.fuselageLengthM / inputs.fuselageDiameterM;
  const bodyRe = (rho * inputs.cruiseSpeedMps * inputs.fuselageLengthM) / mu;
  const bodyCf = mixedSkinFriction(bodyRe, mach, bodyLam);
  const bodyFf = fuselageFormFactor(fineness);
  const bodyCd0 = (bodyCf * bodyFf * 1.0 * inputs.fuselageWettedM2) / sRef;
  rawItems.push({
    id: "fuselage",
    label: "Fuselage",
    reynolds: bodyRe,
    cf: bodyCf,
    formFactor: bodyFf,
    wettedM2: inputs.fuselageWettedM2,
    cd0: bodyCd0,
    note: `f = L/D = ${fineness.toFixed(1)}, Q = 1.00`,
  });

  if (inputs.tailWettedM2 > 0) {
    const tailRe = (rho * inputs.cruiseSpeedMps * inputs.tailMacM) / mu;
    const tailCf = mixedSkinFriction(tailRe, mach, wingLam);
    const tailFf = surfaceFormFactor(inputs.tailTc, 0.3, mach, 0);
    const tailCd0 =
      (tailCf * tailFf * inputs.tailInterferenceQ * inputs.tailWettedM2) / sRef;
    rawItems.push({
      id: "empennage",
      label: "Empennage (horizontal + vertical tail)",
      reynolds: tailRe,
      cf: tailCf,
      formFactor: tailFf,
      wettedM2: inputs.tailWettedM2,
      cd0: tailCd0,
      note: `Q = ${inputs.tailInterferenceQ.toFixed(2)}`,
    });
  }

  if (inputs.gearFrontalM2 > 0) {
    // Raymer Table 12.6 & p. 430: flat spring leg CDpi = 1.4 with Q = 1.2 interference.
    const gearCd0 = (1.2 * 1.4 * inputs.gearFrontalM2) / sRef;
    rawItems.push({
      id: "landing-gear",
      label: "Fixed landing gear",
      reynolds: null,
      cf: null,
      formFactor: null,
      wettedM2: null,
      cd0: gearCd0,
      note: `CDπ = 1.40, Q = 1.20, frontal ${inputs.gearFrontalM2.toFixed(3)} m²`,
    });
  }

  if (inputs.gimbalFrontalM2 > 0) {
    // Raymer Table 12.6: semi-faired external camera/gimbal turret CDpi = 0.50.
    const gimbalCd0 = (0.5 * inputs.gimbalFrontalM2) / sRef;
    rawItems.push({
      id: "gimbal",
      label: "External gimbal / payload",
      reynolds: null,
      cf: null,
      formFactor: null,
      wettedM2: null,
      cd0: gimbalCd0,
      note: `CDπ = 0.50, frontal ${(inputs.gimbalFrontalM2 * 1e4).toFixed(0)} cm²`,
    });
  }

  if (inputs.stoppedRotorCount > 0 && inputs.stoppedRotorDiameterMm > 0) {
    // Gundlach Ch. 5: stopped 2-blade lift propellers (~3.5% disc frontal projection, CD = 1.1).
    const discArea = Math.PI * (inputs.stoppedRotorDiameterMm / 2000) ** 2;
    const bladeFrontal = inputs.stoppedRotorCount * discArea * 0.035;
    const rotorCd0 = (1.1 * bladeFrontal) / sRef;
    rawItems.push({
      id: "stopped-rotors",
      label: "Stopped VTOL lift propellers",
      reynolds: null,
      cf: null,
      formFactor: null,
      wettedM2: null,
      cd0: rotorCd0,
      note: `${Math.round(inputs.stoppedRotorCount)}× ${Math.round(inputs.stoppedRotorDiameterMm)} mm stopped blades`,
    });
  }

  const subtotalCd0 = rawItems.reduce((sum, item) => sum + item.cd0, 0);
  const excrescenceCd0 = subtotalCd0 * excShare;
  const totalCd0 = subtotalCd0 + excrescenceCd0;
  const totalWettedM2 = wingWettedM2 + inputs.fuselageWettedM2 + inputs.tailWettedM2;
  const equivalentCfe = (totalCd0 * sRef) / totalWettedM2;

  const allItems: DragGuideRow[] = [
    ...rawItems,
    {
      id: "excrescence",
      label: "Leakage, gaps, and protuberances",
      reynolds: null,
      cf: null,
      formFactor: null,
      wettedM2: null,
      cd0: excrescenceCd0,
      note: `${inputs.excrescencePct.toFixed(0)}% of component subtotal (Raymer §12.5.9)`,
    },
  ].map((item) => ({
    ...item,
    sharePct: totalCd0 > 0 ? (item.cd0 / totalCd0) * 100 : 0,
  }));

  return {
    densityKgM3: rho,
    mach,
    wingReynolds: wingRe,
    totalWettedM2,
    subtotalCd0,
    excrescenceCd0,
    totalCd0,
    equivalentCfe,
    items: allItems,
  };
}
