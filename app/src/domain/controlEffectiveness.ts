/**
 * Effectiveness, τ, of an aileron, elevator or rudder by its share of the
 * chord. Traced from Sadraey, Aircraft Design: A Systems Engineering Approach
 * (Wiley, 2012), Figure 12.12, printed page 659.
 */
export const CONTROL_EFFECTIVENESS_CURVE: Array<[number, number]> = [
  [0.05, 0.16],
  [0.075, 0.219],
  [0.1, 0.262],
  [0.125, 0.306],
  [0.15, 0.342],
  [0.175, 0.375],
  [0.2, 0.401],
  [0.225, 0.434],
  [0.25, 0.462],
  [0.275, 0.483],
  [0.3, 0.507],
  [0.325, 0.531],
  [0.35, 0.553],
  [0.375, 0.572],
  [0.4, 0.588],
  [0.425, 0.611],
  [0.45, 0.631],
  [0.475, 0.649],
  [0.5, 0.665],
  [0.525, 0.685],
  [0.55, 0.704],
  [0.575, 0.721],
  [0.6, 0.736],
  [0.625, 0.755],
  [0.65, 0.773],
  [0.675, 0.791],
];

const CURVE = CONTROL_EFFECTIVENESS_CURVE;
const FIRST = CURVE[0];
const LAST = CURVE[CURVE.length - 1];

/** τ at a chord ratio, or null where the printed figure does not reach. */
export function tauAtChordRatio(ratio: number): number | null {
  if (!Number.isFinite(ratio) || ratio < FIRST[0] || ratio > LAST[0]) {
    return null;
  }
  for (let i = 1; i < CURVE.length; i += 1) {
    const [x0, y0] = CURVE[i - 1];
    const [x1, y1] = CURVE[i];
    if (ratio <= x1) {
      return y0 + ((y1 - y0) * (ratio - x0)) / (x1 - x0);
    }
  }
  return LAST[1];
}

/** The chord ratio that delivers a wanted τ, reading the figure backwards. */
export function chordRatioForTau(tau: number): number | null {
  if (!Number.isFinite(tau) || tau < FIRST[1] || tau > LAST[1]) return null;
  for (let i = 1; i < CURVE.length; i += 1) {
    const [x0, y0] = CURVE[i - 1];
    const [x1, y1] = CURVE[i];
    if (tau <= y1) {
      return x0 + ((x1 - x0) * (tau - y0)) / (y1 - y0);
    }
  }
  return LAST[0];
}
