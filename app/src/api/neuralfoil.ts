import type { Prediction } from "../../packages/neuralfoil/src/neuralfoil";
import { z } from "zod";
import { airfoilSection, isAirfoil } from "../domain/airfoil";

const CHOOSE_SECTION = "Choose Clark Y or a NACA 4- or 5-digit section.";

export const NEURALFOIL_VERSION = "0.4.3 small";

/** This app's own choice of where to mark a prediction, and the page says so. */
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
    designation: z.string().trim().refine(isAirfoil, CHOOSE_SECTION),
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
    thickness: z.number().positive().lt(1).optional(),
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
  .min(1, "Enter an airfoil.")
  .refine(isAirfoil, CHOOSE_SECTION)
  .transform((value) => airfoilSection(value).designation);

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
  let maxLd = sorted[0].cl / sorted[0].cd;
  let minConfidence = sorted[0].confidence;
  let lowConfidenceCount = 0;

  for (let i = 0; i < sorted.length; i += 1) {
    const point = sorted[i];
    if (point.cl > sorted[maxClIndex].cl) maxClIndex = i;
    if (point.cd < sorted[minCdIndex].cd) minCdIndex = i;
    const ld = point.cl / point.cd;
    if (ld > maxLd) {
      maxLd = ld;
      maxLdIndex = i;
    }
    if (point.confidence < minConfidence) minConfidence = point.confidence;
    if (point.confidence < lowConfidenceThreshold) lowConfidenceCount += 1;
  }

  // Only a crossing from negative to positive lift is the zero-lift angle.
  let alphaZeroLiftDeg: number | null = null;
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (prev.cl <= 0 && curr.cl >= 0 && curr.cl > prev.cl) {
      const crossing =
        prev.alphaDeg -
        (prev.cl * (curr.alphaDeg - prev.alphaDeg)) / (curr.cl - prev.cl);
      if (
        alphaZeroLiftDeg === null ||
        Math.abs(crossing) < Math.abs(alphaZeroLiftDeg)
      )
        alphaZeroLiftDeg = crossing;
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
    alphaZeroLiftDeg,
    cdMin: minCdPoint.cd,
    clAtCdMin: minCdPoint.cl,
    maxLd,
    alphaMaxLdDeg: maxLdPoint.alphaDeg,
    minConfidence,
    lowConfidenceCount,
    confidenceAtStall: stallPoint.confidence,
    confidenceAtMaxLd: maxLdPoint.confidence,
  };
}
