/** Root chord of a straight-tapered wing, from its mean geometric chord (area / span). */
export const rootChord = (meanChord: number, taperRatio: number): number =>
  (2 * meanChord) / (1 + taperRatio);
