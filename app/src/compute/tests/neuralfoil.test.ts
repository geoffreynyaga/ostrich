import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import { localCalculationClient as client } from "../../api/localCalculationClient";
import type { SectionPoint } from "../../api/neuralfoil";
import { summarizeSectionPolar } from "../neuralfoil";
import reference from "./neuralfoilReference.json";

const input = {
  designation: "2412",
  reynolds: 500_000,
  mach: 0.05,
  nCrit: 9,
  alphaDeg: 4,
};

describe("NeuralFoil 0.4.3 small, through the offline client", () => {
  it("reproduces six Python outputs at 180 conditions without a network request", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    try {
      // NeuralFoil 0.4.3 small, regenerated with neuralfoilReference.py.
      // This checks implementation parity, not accuracy against wind-tunnel data.
      expect(reference).toHaveLength(180);
      for (const row of reference) {
        const [designation, reynolds, mach, alphaDeg, ...expected] = row as [
          string,
          number,
          number,
          number,
          ...number[],
        ];
        const [p] = await client.sectionAnalysis({
          designation,
          reynolds,
          mach,
          alphaDeg,
          nCrit: 9,
        });
        const values = [
          p.cl,
          p.cd,
          p.cm,
          p.confidence,
          p.upperTransition,
          p.lowerTransition,
        ];
        values.forEach((value, i) =>
          expect(value, row.slice(0, 4).join("/")).toBeCloseTo(expected[i], 9)
        );
      }
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
  it("refuses blank, non-finite and unsupported conditions", async () => {
    for (const change of [
      { designation: "4410X" },
      { reynolds: "  " as unknown as number },
      { mach: 0.71 },
      { endDeg: NaN },
    ])
      await expect(
        client.sectionAnalysis({ ...input, ...change })
      ).rejects.toThrow(ZodError);
  });
});

describe("summarizeSectionPolar", () => {
  it("reads stall, zero lift and best glide off a polar and says when the sweep misses them", () => {
    const synthetic: SectionPoint[] = [
      {
        alphaDeg: -2,
        cl: -0.2,
        cd: 0.01,
        cm: -0.05,
        upperTransition: 0.5,
        lowerTransition: 0.5,
        confidence: 0.95,
      },
      {
        alphaDeg: 2,
        cl: 0.2,
        cd: 0.008,
        cm: -0.05,
        upperTransition: 0.5,
        lowerTransition: 0.5,
        confidence: 0.92,
      },
      {
        alphaDeg: 10,
        cl: 1.0,
        cd: 0.012,
        cm: -0.04,
        upperTransition: 0.2,
        lowerTransition: 0.8,
        confidence: 0.72,
      },
      {
        alphaDeg: 14,
        cl: 0.85,
        cd: 0.03,
        cm: -0.08,
        upperTransition: 0.1,
        lowerTransition: 0.9,
        confidence: 0.61,
      },
    ];
    const summary = summarizeSectionPolar(synthetic)!;
    expect(summary.alphaZeroLiftDeg).toBeCloseTo(0, 9);
    expect(summary.clMax).toBe(1.0);
    expect(summary.alphaStallDeg).toBe(10);
    expect(summary.stallAtBoundary).toBe(false);
    expect(summary.cdMin).toBe(0.008);
    expect(summary.clAtCdMin).toBe(0.2);
    expect(summary.maxLd).toBeCloseTo(1.0 / 0.012, 9);
    expect(summary.alphaMaxLdDeg).toBe(10);
    expect(summary.minConfidence).toBe(0.61);
    expect(summary.lowConfidenceCount).toBe(2);
    expect(summary.confidenceAtStall).toBe(0.72);
    expect(summary.confidenceAtMaxLd).toBe(0.72);

    expect(summarizeSectionPolar(synthetic.slice(1, 3))).toMatchObject({
      stallAtBoundary: true,
      alphaZeroLiftDeg: null,
    });
    expect(summarizeSectionPolar([])).toBeNull();
  });
});
