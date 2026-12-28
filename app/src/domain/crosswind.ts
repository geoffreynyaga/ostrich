/**
 * The rudder and crab angle that hold an aircraft straight on a crosswind
 * landing. Side force and yawing moment both have to balance, and one crab
 * angle does that. Method from Sadraey, Aircraft Design: A Systems Engineering
 * Approach (Wiley, 2012), section 12.6.2.3, printed pages 694 to 697.
 */

/** The bracket the crab angle is searched over, wide enough for a sign change. */
const CRAB_SEARCH_RAD = 1.2;

export interface FinAndRudder {
  finLiftSlopePerRad: number;
  finAreaM2: number;
  /** From the centre of gravity to the aerodynamic centre of the fin. */
  finArmM: number;
  /** Dynamic pressure at the fin over that of the free stream. */
  finEfficiency: number;
  sidewashSlope: number;
  /** Rudder effectiveness for its share of the chord. */
  tau: number;
  /** Rudder span over fin span. */
  spanFraction: number;
  /** Effect of the body on yaw stiffness, K_f1. */
  yawInterference: number;
  /** Effect of the body on side force, K_f2. */
  sideForceInterference: number;
  wingAreaM2: number;
  wingspanM: number;
}

/** Side force and yawing moment derivatives, Sadraey Eqs. (12.100), (12.116) to (12.118). */
export function yawDerivatives(inputs: FinAndRudder) {
  const { finLiftSlopePerRad, finAreaM2, wingAreaM2, wingspanM } = inputs;
  const finVolumeCoefficient =
    (finAreaM2 * inputs.finArmM) / (wingspanM * wingAreaM2);
  return {
    sideForcePerRudderRad:
      (finLiftSlopePerRad *
        inputs.finEfficiency *
        inputs.tau *
        inputs.spanFraction *
        finAreaM2) /
      wingAreaM2,
    yawMomentPerRudderRad:
      -finLiftSlopePerRad *
      finVolumeCoefficient *
      inputs.finEfficiency *
      inputs.tau *
      inputs.spanFraction,
    yawStiffnessPerRad:
      (inputs.yawInterference *
        finLiftSlopePerRad *
        (1 - inputs.sidewashSlope) *
        inputs.finEfficiency *
        inputs.finArmM *
        finAreaM2) /
      (wingAreaM2 * wingspanM),
    sideForcePerSideslipRad:
      (-inputs.sideForceInterference *
        finLiftSlopePerRad *
        (1 - inputs.sidewashSlope) *
        inputs.finEfficiency *
        finAreaM2) /
      wingAreaM2,
  };
}

export interface CrosswindCase extends ReturnType<typeof yawDerivatives> {
  crosswindForceN: number;
  /** Dynamic pressure of the resultant speed times the wing area. */
  dynamicSideN: number;
  wingspanM: number;
  sideslipRad: number;
  /** From the centre of gravity aft to the centre of the side area. */
  crosswindArmM: number;
  yawMomentAtZero: number;
  /**
   * Which angle turns the nose into the wind. `relative` is the sideslip less
   * the crab angle, as Eq. (12.114) is printed. `full` is the whole sideslip,
   * which is what gives the printed answers of Examples 12.2 and 12.6.
   */
  yawAngle: "relative" | "full";
}

/**
 * Finds the crab angle where a residual changes sign, by bisection. Returns
 * NaN when it does not cross inside the bracket.
 */
function solveCrab(residualAt: (crabRad: number) => number): number {
  let low = -CRAB_SEARCH_RAD;
  let high = CRAB_SEARCH_RAD;
  let atLow = residualAt(low);
  if (atLow * residualAt(high) > 0) return NaN;

  for (let step = 0; step < 200; step += 1) {
    const middle = (low + high) / 2;
    const atMiddle = residualAt(middle);
    if (atLow * atMiddle <= 0) {
      high = middle;
    } else {
      low = middle;
      atLow = atMiddle;
    }
  }
  return (low + high) / 2;
}

/** Solves Sadraey Eqs. (12.114) and (12.115) together. */
export function crosswindBalance(at: CrosswindCase) {
  const {
    crosswindForceN,
    dynamicSideN,
    sideslipRad,
    sideForcePerRudderRad,
    sideForcePerSideslipRad,
  } = at;

  /** The rudder that closes the side-force equation, Eq. (12.115). */
  const rudderAt = (crabRad: number) =>
    crosswindForceN / (dynamicSideN * sideForcePerRudderRad) -
    (sideForcePerSideslipRad * sideslipRad) / sideForcePerRudderRad +
    (sideForcePerSideslipRad * crabRad) / sideForcePerRudderRad;

  /** What the yawing moment then fails to close by, Eq. (12.114). */
  const residualAt = (crabRad: number) =>
    dynamicSideN *
      at.wingspanM *
      (at.yawMomentAtZero +
        at.yawStiffnessPerRad *
          (at.yawAngle === "full" ? sideslipRad : sideslipRad - crabRad) +
        at.yawMomentPerRudderRad * rudderAt(crabRad)) +
    crosswindForceN * at.crosswindArmM * Math.cos(crabRad);

  const crabRad = solveCrab(residualAt);
  return { crabRad, rudderRad: rudderAt(crabRad), rudderAt, residualAt };
}
