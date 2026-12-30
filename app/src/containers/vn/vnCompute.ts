/**
 * Sheet 05 — V-n. The manoeuvre envelope: how much load factor the wing can
 * pull at each airspeed before it stalls, and where the structural limit caps
 * that curve off.
 *
 * Closed-form throughout — two parabolas clipped by two horizontal limits — so
 * the diagram redraws live. Cruise speed arrives as a seed until its owning
 * stage supplies it.
 *
 * This stage is a source: the ultimate and landing load factors on C4 and C5
 * are what Detailed Weights reads for every one of its component equations.
 *
 * Provenance is the "V-n" sheet of `spreadsheets/1. initial sizing.xlsx`.
 */

const FT2_PER_M2 = 10.7639;
const FT_PER_M = 3.28084;
/** Knots to ft/s. The workbook writes this constant out longhand everywhere. */
const FPS_PER_KNOT = 1.688;
const GRAVITY_FPS2 = 32.174;

export interface VnInputs {
  /** MTOW & WEIGHTS I32 header, lb. */
  mtowLb: number;
  /** Sref and POWER SIZING H80, m². */
  wingAreaM2: number;
  /** Sref and POWER SIZING B2, slug/ft³. */
  seaLevelDensity: number;
  /** Sref and POWER SIZING B10 — maximum lift coefficient. */
  clMax: number;
  /** Workbook C8 — the negative-g maximum lift coefficient. */
  negativeClMax: number;
  /** Sref and POWER SIZING B11 — stall speed, KCAS. */
  stallSpeedKcas: number;
  /** [1]take-off B16 — cruise speed, KCAS. Seeded until that sheet is ported. */
  cruiseSpeedKcas: number;
  /** Workbook C3 — the limit load factor the designer chose. */
  limitLoadFactor: number;
  /** Workbook C6 — the landing gear load factor. */
  gearLoadFactor: number;
}

export interface VnDerived {
  /**
   * Workbook C2 — FAR 23's floor on the limit load factor,
   * 2.1 + 24000/(W + 10000). The chosen C3 must not sit below it.
   */
  minimumLimitLoadFactor: number;
  /** Workbook C4 — 1.5 x the limit load factor. */
  ultimateLoadFactor: number;
  /** Workbook C5 — 1.5 x the gear load factor. */
  landingLoadFactor: number;
  /** Workbook C7 — the workbook takes 40% of the positive limit, negated. */
  maxNegativeLoadFactor: number;
  /** Workbook C9 — 1.4 x cruise speed. */
  diveSpeedKcas: number;
  /**
   * Workbook G36 — load factor per (ft/s)², positive stall parabola:
   * (0.5 rho S CLmax) / W.
   */
  upperCurveCoefficient: number;
  /** Workbook I36 — the same with the negative CLmax, so it is negative. */
  lowerCurveCoefficient: number;
  /** Workbook F3 — corner speed, where the stall parabola meets the limit. */
  cornerSpeedKcas: number;
  /** Workbook F5 — the inverted stall speed. */
  invertedStallSpeedKcas: number;
  /** Workbook F6 — where the negative parabola meets the negative limit. */
  negativeCornerSpeedKcas: number;
}

export function deriveVn(inputs: VnInputs): VnDerived {
  const wingAreaFt2 = inputs.wingAreaM2 * FT2_PER_M2;
  const upperCurveCoefficient =
    (0.5 * inputs.seaLevelDensity * wingAreaFt2 * inputs.clMax) / inputs.mtowLb;
  const lowerCurveCoefficient =
    (0.5 * inputs.seaLevelDensity * wingAreaFt2 * inputs.negativeClMax) /
    inputs.mtowLb;
  const maxNegativeLoadFactor = -(inputs.limitLoadFactor * 0.4);

  return {
    minimumLimitLoadFactor: 2.1 + 24000 / (inputs.mtowLb + 10000),
    ultimateLoadFactor: 1.5 * inputs.limitLoadFactor,
    landingLoadFactor: 1.5 * inputs.gearLoadFactor,
    maxNegativeLoadFactor,
    diveSpeedKcas: 1.4 * inputs.cruiseSpeedKcas,
    upperCurveCoefficient,
    lowerCurveCoefficient,
    cornerSpeedKcas:
      Math.sqrt(inputs.limitLoadFactor / upperCurveCoefficient) / FPS_PER_KNOT,
    invertedStallSpeedKcas:
      Math.sqrt(
        (-2 * inputs.mtowLb) /
          (inputs.seaLevelDensity * wingAreaFt2 * inputs.negativeClMax)
      ) / FPS_PER_KNOT,
    negativeCornerSpeedKcas:
      Math.sqrt(maxNegativeLoadFactor / lowerCurveCoefficient) / FPS_PER_KNOT,
  };
}

export interface VnPoint {
  /** KCAS. */
  speedKcas: number;
  /** Workbook column H — the positive stall parabola, clipped at the limit. */
  upperLoadFactor: number;
  /** Workbook column J — the negative parabola, clipped at the negative limit. */
  lowerLoadFactor: number;
}

/**
 * Workbook E36:E49 — the abscissa. It is not a uniform sweep: it steps in 20s
 * to the stall, then names each characteristic speed so the envelope's corners
 * land exactly on a sample, then runs out to the dive speed.
 */
export function envelopeSpeeds(
  inputs: VnInputs,
  derived: VnDerived
): number[] {
  return [
    0,
    20,
    40,
    inputs.stallSpeedKcas,
    derived.invertedStallSpeedKcas,
    derived.negativeCornerSpeedKcas,
    derived.cornerSpeedKcas,
    120,
    inputs.cruiseSpeedKcas,
    170,
    175,
    180,
    190,
    derived.diveSpeedKcas,
  ];
}

/**
 * The envelope. Below the corner speed the wing stalls before it reaches the
 * limit, so the parabola governs; above it the structure governs and the curve
 * flattens.
 */
export function vnEnvelope(inputs: VnInputs, derived: VnDerived): VnPoint[] {
  return envelopeSpeeds(inputs, derived).map((speedKcas) => {
    const qFactor = (speedKcas * FPS_PER_KNOT) ** 2;
    return {
      speedKcas,
      upperLoadFactor: Math.min(
        derived.upperCurveCoefficient * qFactor,
        inputs.limitLoadFactor
      ),
      lowerLoadFactor: Math.max(
        derived.lowerCurveCoefficient * qFactor,
        derived.maxNegativeLoadFactor
      ),
    };
  });
}

export interface VnWarning {
  key: string;
  severity: "defect" | "check";
  /** Names the quantity, never a cell — the reader has no workbook open. */
  message: string;
  /** The workbook cell, for whoever is auditing. Shown only on hover. */
  cell?: string;
}

export interface VnGustInputs {
  /** Mean aerodynamic chord, m. */
  meanChordM: number;
  /** Wing aspect ratio, used for Helmbold lift slope when liftSlopePerRad is omitted. */
  aspectRatio: number;
  /** Optional 3D wing lift-curve slope, rad⁻¹. */
  liftSlopePerRad?: number;
  /** Derived vertical gust velocity at cruise speed VC, ft/s (FAR 23.333: 50 ft/s up to 20,000 ft). */
  cruiseGustFps: number;
  /** Derived vertical gust velocity at dive speed VD, ft/s (FAR 23.333: 25 ft/s up to 20,000 ft). */
  diveGustFps: number;
}

export interface VnGustDerived {
  liftSlopePerRad: number;
  wingLoadingPsf: number;
  massRatioMu: number;
  gustAlleviationKg: number;
  nGustVcPos: number;
  nGustVcNeg: number;
  nGustVdPos: number;
  nGustVdNeg: number;
  governingPositiveLimit: number;
  governingNegativeLimit: number;
  governingUltimateLoadFactor: number;
  gustGovernsPositive: boolean;
  gustGovernsNegative: boolean;
}

export const DEFAULT_GUST_INPUTS: VnGustInputs = {
  meanChordM: 1.6,
  aspectRatio: 8.5,
  cruiseGustFps: 50,
  diveGustFps: 25,
};

/**
 * Pratt gust alleviation factor and gust load lines at VC and VD
 * (FAR 23.333(c) & 23.341; Raymer 6th ed., §14.3).
 */
export function deriveVnGusts(
  inputs: VnInputs,
  derived: VnDerived,
  gust: VnGustInputs
): VnGustDerived {
  const wingAreaFt2 = inputs.wingAreaM2 * FT2_PER_M2;
  const wingLoadingPsf = inputs.mtowLb / wingAreaFt2;
  const meanChordFt = gust.meanChordM * FT_PER_M;
  const ar = gust.aspectRatio;
  const liftSlopePerRad =
    gust.liftSlopePerRad ??
    (2 * Math.PI * ar) / (2 + Math.sqrt(ar * ar + 4));

  const massRatioMu =
    (2 * wingLoadingPsf) /
    (inputs.seaLevelDensity * meanChordFt * liftSlopePerRad * GRAVITY_FPS2);
  const gustAlleviationKg = (0.88 * massRatioMu) / (5.3 + massRatioMu);

  const deltaN = (speedKcas: number, gustFps: number) =>
    (gustAlleviationKg *
      gustFps *
      (speedKcas * FPS_PER_KNOT) *
      liftSlopePerRad *
      inputs.seaLevelDensity) /
    (2 * wingLoadingPsf);

  const dVc = deltaN(inputs.cruiseSpeedKcas, gust.cruiseGustFps);
  const dVd = deltaN(derived.diveSpeedKcas, gust.diveGustFps);

  const nGustVcPos = 1 + dVc;
  const nGustVcNeg = 1 - dVc;
  const nGustVdPos = 1 + dVd;
  const nGustVdNeg = 1 - dVd;

  const maxGustPos = Math.max(nGustVcPos, nGustVdPos);
  const minGustNeg = Math.min(nGustVcNeg, nGustVdNeg);
  const governingPositiveLimit = Math.max(inputs.limitLoadFactor, maxGustPos);
  const governingNegativeLimit = Math.min(
    derived.maxNegativeLoadFactor,
    minGustNeg
  );

  return {
    liftSlopePerRad,
    wingLoadingPsf,
    massRatioMu,
    gustAlleviationKg,
    nGustVcPos,
    nGustVcNeg,
    nGustVdPos,
    nGustVdNeg,
    governingPositiveLimit,
    governingNegativeLimit,
    governingUltimateLoadFactor: 1.5 * governingPositiveLimit,
    gustGovernsPositive: maxGustPos > inputs.limitLoadFactor,
    gustGovernsNegative: minGustNeg < derived.maxNegativeLoadFactor,
  };
}

export function vnWarnings(
  inputs: VnInputs,
  derived: VnDerived,
  gusts?: VnGustDerived
): VnWarning[] {
  const warnings: VnWarning[] = [];

  if (inputs.limitLoadFactor < derived.minimumLimitLoadFactor) {
    warnings.push({
      key: "below-far23-floor",
      severity: "check",
      cell: "C2",
      message:
        `The chosen limit load factor ${inputs.limitLoadFactor} sits below the ` +
        `${derived.minimumLimitLoadFactor.toFixed(3)} that ` +
        "2.1 + 24000/(W + 10000) requires at this weight.",
    });
  }

  if (derived.cornerSpeedKcas > derived.diveSpeedKcas) {
    warnings.push({
      key: "corner-beyond-dive",
      severity: "check",
      cell: "F3",
      message:
        "The corner speed is past the dive speed, so the envelope never " +
        "reaches its limit load factor before redline.",
    });
  }

  if (gusts?.gustGovernsPositive) {
    warnings.push({
      key: "gust-governs-positive",
      severity: "check",
      message:
        `Positive gust loads (${gusts.governingPositiveLimit.toFixed(2)} g) ` +
        `exceed the ${inputs.limitLoadFactor.toFixed(2)} g maneuver limit, ` +
        `raising the governing ultimate load factor to ` +
        `${gusts.governingUltimateLoadFactor.toFixed(2)} g.`,
    });
  }

  if (gusts?.gustGovernsNegative) {
    warnings.push({
      key: "gust-governs-negative",
      severity: "check",
      message:
        `Negative gust loads (${gusts.governingNegativeLimit.toFixed(2)} g) ` +
        `exceed the ${derived.maxNegativeLoadFactor.toFixed(2)} g negative maneuver limit.`,
    });
  }

  return warnings;
}
