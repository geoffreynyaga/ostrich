import { describe, expect, it, vi } from "vitest";
import { localCalculationClient as client } from "../../api/localCalculationClient";
import {
  LOW_CONFIDENCE_THRESHOLD,
  sectionAnalysisSchema,
  type SectionPoint,
} from "../../api/neuralfoil";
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
  it("sweeps the requested interval with the same endpoint predictions as individual calls", async () => {
    const points = await client.sectionAnalysis({ ...input, endDeg: 9.3 });
    expect(points).toHaveLength(41);
    expect(points[0]).toEqual((await client.sectionAnalysis(input))[0]);
    expect(points.at(-1)).toEqual(
      (await client.sectionAnalysis({ ...input, alphaDeg: 9.3 }))[0]
    );
  });
  it.each([
    { designation: "" },
    { designation: "4410X" },
    { reynolds: 0 },
    { nCrit: -1 },
    { alphaDeg: -41 },
    { mach: 0.71 },
    { endDeg: 4 },
    { endDeg: NaN },
  ])("rejects invalid or unsupported requests %j", async (change) => {
    await expect(
      client.sectionAnalysis({ ...input, ...change })
    ).rejects.toThrow();
  });
  it("distinguishes zero, blank and non-decimal entries", () => {
    for (const key of Object.keys(input)) {
      expect(
        sectionAnalysisSchema.safeParse({ ...input, [key]: "  " }).success
      ).toBe(false);
    }
    expect(
      sectionAnalysisSchema.safeParse({ ...input, mach: "0x0" }).success
    ).toBe(false);
    expect(
      sectionAnalysisSchema.parse({ ...input, mach: " 0 ", alphaDeg: "0" })
    ).toMatchObject({ mach: 0, alphaDeg: 0 });
  });
});

describe("summarizeSectionPolar", () => {
  it("returns null for an empty sweep", () => {
    expect(summarizeSectionPolar([])).toBeNull();
  });

  it("summarizes a full NACA 2412 sweep with bracketed stall, zero-lift angle, min CD, and max L/D", async () => {
    const points = await client.sectionAnalysis({
      designation: "2412",
      reynolds: 500_000,
      mach: 0.05,
      nCrit: 9,
      alphaDeg: -4,
      endDeg: 22,
    });
    const summary = summarizeSectionPolar(points);
    expect(summary).not.toBeNull();
    expect(summary!.stallAtBoundary).toBe(false);
    expect(summary!.clMax).toBeGreaterThan(1.2);
    expect(summary!.alphaStallDeg).toBeGreaterThan(10);
    expect(summary!.alphaStallDeg).toBeLessThan(22);
    expect(summary!.alphaZeroLiftDeg).not.toBeNull();
    expect(summary!.alphaZeroLiftDeg!).toBeLessThan(-1);
    expect(summary!.alphaZeroLiftDeg!).toBeGreaterThan(-4);
    expect(summary!.cdMin).toBeGreaterThan(0);
    expect(summary!.cdMin).toBeLessThan(0.02);
    expect(summary!.maxLd).toBeGreaterThan(50);
    expect(summary!.alphaMaxLdDeg).toBeGreaterThan(0);
    expect(summary!.alphaMaxLdDeg).toBeLessThan(12);
    expect(summary!.minConfidence).toBeLessThanOrEqual(summary!.confidenceAtStall);
    expect(summary!.confidenceAtMaxLd).toBeGreaterThan(LOW_CONFIDENCE_THRESHOLD);
    expect(summary!.lowConfidenceCount).toBe(
      points.filter((p) => p.confidence < LOW_CONFIDENCE_THRESHOLD).length
    );

    // Order-independent: reversed input yields the same summary.
    expect(summarizeSectionPolar([...points].reverse())).toEqual(summary);
  });

  it("marks boundary stall and omits zero-lift angle when outside the sweep", async () => {
    const points = await client.sectionAnalysis({
      ...input,
      alphaDeg: 4,
      endDeg: 8,
    });
    const summary = summarizeSectionPolar(points);
    expect(summary).not.toBeNull();
    expect(summary!.stallAtBoundary).toBe(true);
    expect(summary!.alphaStallDeg).toBeCloseTo(8, 6);
    expect(summary!.alphaZeroLiftDeg).toBeNull();
  });

  it("interpolates exact zero-lift crossing and counts low-confidence points accurately", () => {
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
  });
});
