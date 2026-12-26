import type { Prediction } from "../../packages/neuralfoil/src/neuralfoil";
import { z } from "zod";
import { isGeneratable, nacaSection } from "../domain/naca";

export const NEURALFOIL_VERSION = "0.4.3 small";

/** NeuralFoil confidence below this value flags sensitive or unfamiliar flow conditions. */
export const LOW_CONFIDENCE_THRESHOLD = 0.8;

// The same schema accepts entry text or resolved numbers at the client boundary.
// In particular, neither an empty Mach field nor a blank angle means zero.
const numeric = z
  .union([
    z.number(),
    z
      .string()
      .trim()
      .min(1, "Enter a value.")
      .regex(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i, "Enter a number.")
      .transform(Number),
  ])
  .pipe(z.number().finite());
const angle = numeric.pipe(
  z
    .number()
    .min(-40, "NeuralFoil needs at least −40°.")
    .max(40, "NeuralFoil supports up to 40°.")
);

/** Scope of NeuralFoil's training data, not limits on an aircraft.
 * https://github.com/peterdsharpe/NeuralFoil/tree/v0.4.3#valid-range */
export const sectionAnalysisSchema = z
  .object({
    designation: z
      .string()
      .trim()
      .refine(isGeneratable, "Choose a NACA 4- or 5-digit section."),
    reynolds: numeric.pipe(
      z.number().positive("Reynolds number must be positive.")
    ),
    mach: numeric.pipe(
      z
        .number()
        .nonnegative("Mach cannot be negative.")
        .max(0.7, "NeuralFoil supports Mach up to 0.7.")
    ),
    nCrit: numeric.pipe(z.number().nonnegative("Ncrit cannot be negative.")),
    alphaDeg: angle,
    endDeg: angle.optional(),
  })
  .refine(({ alphaDeg, endDeg }) => endDeg === undefined || endDeg > alphaDeg, {
    path: ["endDeg"],
    message: "Choose an end angle above the starting angle.",
  });

export const compareDesignationSchema = z
  .string()
  .trim()
  .min(1, "Enter a NACA 4- or 5-digit section.")
  .refine(isGeneratable, "Choose a NACA 4- or 5-digit section.")
  .transform((value) => nacaSection(value).designation);

export type SectionAnalysis = z.output<typeof sectionAnalysisSchema>;
export interface SectionPoint extends Prediction {
  alphaDeg: number;
}

export interface SectionPolarSummary {
  clMax: number;
  alphaStallDeg: number;
  stallAtBoundary: boolean;
  alphaZeroLiftDeg: number | null;
  cdMin: number;
  clAtCdMin: number;
  maxLd: number;
  alphaMaxLdDeg: number;
  minConfidence: number;
  lowConfidenceCount: number;
  confidenceAtStall: number;
  confidenceAtMaxLd: number;
}

/**
 * Summarizes an angle-of-attack sweep into stall, zero-lift, minimum-drag,
 * maximum lift-to-drag, and model-confidence metrics.
 */
export function summarizeSectionPolar(
  points: readonly SectionPoint[],
  lowConfidenceThreshold = LOW_CONFIDENCE_THRESHOLD
): SectionPolarSummary | null {
  if (points.length === 0) return null;

  const sorted = [...points].sort((a, b) => a.alphaDeg - b.alphaDeg);

  let maxClIndex = 0;
  let minCdIndex = 0;
  let maxLdIndex = 0;
  let maxLd = Number.NEGATIVE_INFINITY;
  let minConfidence = sorted[0].confidence;
  let lowConfidenceCount = 0;

  for (let i = 0; i < sorted.length; i += 1) {
    const point = sorted[i];
    if (point.cl > sorted[maxClIndex].cl) maxClIndex = i;
    if (point.cd < sorted[minCdIndex].cd) minCdIndex = i;
    const ld = point.cd > 0 ? point.cl / point.cd : Number.NEGATIVE_INFINITY;
    if (ld > maxLd) {
      maxLd = ld;
      maxLdIndex = i;
    }
    if (point.confidence < minConfidence) minConfidence = point.confidence;
    if (point.confidence < lowConfidenceThreshold) lowConfidenceCount += 1;
  }

  let alphaZeroLiftDeg: number | null = null;
  let bestPositiveCrossingDist = Number.POSITIVE_INFINITY;
  let bestAnyCrossingDist = Number.POSITIVE_INFINITY;
  let fallbackZeroLiftDeg: number | null = null;

  for (let i = 0; i < sorted.length; i += 1) {
    const curr = sorted[i];
    if (curr.cl === 0) {
      const dist = Math.abs(curr.alphaDeg);
      if (dist < bestPositiveCrossingDist) {
        bestPositiveCrossingDist = dist;
        alphaZeroLiftDeg = curr.alphaDeg;
      }
      continue;
    }
    if (i === 0) continue;
    const prev = sorted[i - 1];
    if (prev.cl === 0) continue;
    if ((prev.cl < 0 && curr.cl > 0) || (prev.cl > 0 && curr.cl < 0)) {
      const zeroAlpha =
        prev.alphaDeg +
        ((0 - prev.cl) / (curr.cl - prev.cl)) * (curr.alphaDeg - prev.alphaDeg);
      const dist = Math.abs(zeroAlpha);
      if (prev.cl < 0 && curr.cl > 0) {
        if (dist < bestPositiveCrossingDist) {
          bestPositiveCrossingDist = dist;
          alphaZeroLiftDeg = zeroAlpha;
        }
      } else if (dist < bestAnyCrossingDist) {
        bestAnyCrossingDist = dist;
        fallbackZeroLiftDeg = zeroAlpha;
      }
    }
  }

  const stallPoint = sorted[maxClIndex];
  const minCdPoint = sorted[minCdIndex];
  const maxLdPoint = sorted[maxLdIndex];

  return {
    clMax: stallPoint.cl,
    alphaStallDeg: stallPoint.alphaDeg,
    stallAtBoundary:
      sorted.length <= 1 ||
      maxClIndex === 0 ||
      maxClIndex === sorted.length - 1,
    alphaZeroLiftDeg: alphaZeroLiftDeg ?? fallbackZeroLiftDeg,
    cdMin: minCdPoint.cd,
    clAtCdMin: minCdPoint.cl,
    maxLd: Number.isFinite(maxLd) ? maxLd : 0,
    alphaMaxLdDeg: maxLdPoint.alphaDeg,
    minConfidence,
    lowConfidenceCount,
    confidenceAtStall: stallPoint.confidence,
    confidenceAtMaxLd: maxLdPoint.confidence,
  };
}
