import { describe, expect, it } from "vitest";

import {
  analyzeAerodynamicsLab,
  buildTrapezoidalSurface as trapezoid,
  compareWingDesigns,
} from "../aerodynamicsLab";
import { aerodynamicsLabRequestSchema } from "../../api/aerodynamicsLab";
import { localCalculationClient } from "../../api/localCalculationClient";
import { densityKgM3 } from "../../domain/atmosphere";

type SurfaceInput = Parameters<typeof trapezoid>[0];
type Request = Parameters<typeof analyzeAerodynamicsLab>[0];

const LEVEL = {
  sweep: { about: "leadingEdge" as const, deg: 0 },
  dihedralDeg: 0,
  rootX: 0,
  rootZ: 0,
  incidenceDeg: 0,
  twistDeg: 0,
  zeroLiftAlphaDeg: 0,
};
const surface = (
  input: Partial<SurfaceInput> & Omit<SurfaceInput, keyof typeof LEVEL>
) => trapezoid({ ...LEVEL, ...input });

const SEA_LEVEL = { altitudeM: 0, twistDeg: 0, zeroLiftAlphaDeg: 0 };
const solve = (
  request: Partial<Request> & Omit<Request, keyof typeof SEA_LEVEL>
) => analyzeAerodynamicsLab({ ...SEA_LEVEL, ...request });

describe("extended VLM engine (aerodynamicsLab)", () => {
  it("reproduces Bertin & Cummings 45 deg swept wing worked example (CL_alpha = 3.443 /rad)", () => {
    const wing = surface({
      id: "wing",
      label: "Swept wing",
      role: "wing",
      spanM: 5,
      rootChordM: 1,
      tipChordM: 1,
      sweep: { about: "leadingEdge", deg: 45 },
    });

    const { baseline } = solve({
      surfaces: [wing],
      alphaDeg: 5,
      airspeedMps: 40,
      altitudeM: 0,
      spanwisePanels: 4,
      chordwisePanels: 1,
      spacing: "uniform",
    });

    expect(baseline.liftSlopePerRad).toBeCloseTo(3.443, 2);
    expect(baseline.cl).toBeCloseTo((3.443 * 5 * Math.PI) / 180, 2);
    expect(baseline.panels).toHaveLength(8); // 4 starboard + 4 port
    expect(baseline.strips).toHaveLength(4);
    expect(baseline.wakeLines.length).toBeGreaterThan(0);
  });

  it("matches tapered planar wing span efficiency (< 1) and Trefftz dihedral arc-length correction", () => {
    const flatWing = surface({
      id: "wing",
      label: "Tapered wing",
      role: "wing",
      spanM: 3,
      rootChordM: 0.4,
      tipChordM: 0.2,
      dihedralDeg: 0,
    });

    const { baseline: flat } = solve({
      surfaces: [flatWing],
      alphaDeg: 4,
      airspeedMps: 25,
      altitudeM: 0,
      spanwisePanels: 16,
      chordwisePanels: 4,
      spacing: "cosine",
    });

    const { baseline: steep } = solve({
      surfaces: [{ ...flatWing, dihedralDeg: 30 }],
      alphaDeg: 4,
      airspeedMps: 25,
      altitudeM: 0,
      spanwisePanels: 16,
      chordwisePanels: 4,
      spacing: "cosine",
    });

    expect(flat.spanEfficiency).toBeGreaterThan(0.98);
    expect(flat.spanEfficiency).toBeLessThan(1.0);
    expect(steep.spanEfficiency / flat.spanEfficiency).toBeGreaterThan(1.04);
    expect(steep.spanEfficiency / flat.spanEfficiency).toBeLessThan(1.06);
  });

  it("applies airfoil zero-lift angle, linear washout, and sweep delta consistently", () => {
    const wing = surface({
      id: "wing",
      label: "Main wing",
      role: "wing",
      spanM: 10,
      rootChordM: 1.6,
      tipChordM: 0.8,
    });

    const symmetric = solve({
      surfaces: [wing],
      alphaDeg: 4,
      airspeedMps: 60,
      altitudeM: 1000,
      zeroLiftAlphaDeg: 0,
      twistDeg: 0,
      sweepDeltaDeg: 0,
      spanwisePanels: 12,
      chordwisePanels: 3,
    }).baseline;

    const cambered = solve({
      surfaces: [wing],
      alphaDeg: 4,
      airspeedMps: 60,
      altitudeM: 1000,
      zeroLiftAlphaDeg: -2.1,
      twistDeg: 0,
      sweepDeltaDeg: 0,
      spanwisePanels: 12,
      chordwisePanels: 3,
    }).baseline;

    const washedOut = solve({
      surfaces: [wing],
      alphaDeg: 4,
      airspeedMps: 60,
      altitudeM: 1000,
      zeroLiftAlphaDeg: 0,
      twistDeg: -4,
      sweepDeltaDeg: 0,
      spanwisePanels: 12,
      chordwisePanels: 3,
    }).baseline;

    const swept = solve({
      surfaces: [wing],
      alphaDeg: 4,
      airspeedMps: 60,
      altitudeM: 1000,
      zeroLiftAlphaDeg: 0,
      twistDeg: 0,
      sweepDeltaDeg: 20,
      spanwisePanels: 12,
      chordwisePanels: 3,
    }).baseline;

    // Negative zero-lift angle increases lift at the same AoA.
    expect(cambered.cl).toBeGreaterThan(symmetric.cl + 0.15);
    // Washout reduces total lift and shifts load inboard (lower root bending per unit lift).
    expect(washedOut.cl).toBeLessThan(symmetric.cl);
    expect(washedOut.rootBendingNm / washedOut.liftN).toBeLessThan(
      symmetric.rootBendingNm / symmetric.liftN
    );
    // Positive sweep moves the neutral point aft.
    expect(swept.neutralX).toBeGreaterThan(symmetric.neutralX + 0.5);
  });

  it("integrates spanwise strips to total lift and elliptical reference matches wing lift", () => {
    const wing = surface({
      id: "wing",
      label: "Main wing",
      role: "wing",
      spanM: 4,
      rootChordM: 0.5,
      tipChordM: 0.25,
    });

    const { baseline } = solve({
      surfaces: [wing],
      alphaDeg: 5,
      airspeedMps: 30,
      altitudeM: 500,
      spanwisePanels: 16,
      chordwisePanels: 4,
    });

    const stripLift = baseline.strips.reduce(
      (sum, strip) => sum + 2 * strip.newtonsPerMetre * strip.width,
      0
    );
    const ellipticalLift = baseline.strips.reduce(
      (sum, strip) => sum + 2 * strip.ellipticalNewtonsPerMetre * strip.width,
      0
    );

    expect(stripLift).toBeCloseTo(baseline.liftN, 4);
    expect(ellipticalLift / baseline.liftN).toBeCloseTo(1, 2);

    // Every panel should have 4 corners, bound vortex, finite cl, and normalizedLoading in [0, 1].
    for (const panel of baseline.panels) {
      expect(panel.corners).toHaveLength(4);
      expect(panel.boundVortex).toHaveLength(2);
      expect(panel.normalizedLoading).toBeGreaterThanOrEqual(0);
      expect(panel.normalizedLoading).toBeLessThanOrEqual(1);
    }
  });

  it("computes physically signed longitudinal and lateral stability derivatives for wing + tail + fin", () => {
    const wing = surface({
      id: "wing",
      label: "Wing",
      role: "wing",
      spanM: 11,
      rootChordM: 1.8,
      tipChordM: 0.9,
      sweep: { about: "quarterChord", deg: 4 },
      dihedralDeg: 5,
    });
    const tail = surface({
      id: "tailplane",
      label: "Horizontal tail",
      role: "tail",
      spanM: 3.6,
      rootChordM: 0.9,
      tipChordM: 0.6,
      rootX: 5.0,
      rootZ: 0.2,
    });

    const { baseline } = solve({
      surfaces: [wing, tail],
      alphaDeg: 4,
      airspeedMps: 70,
      altitudeM: 3000,
      cgX: 0.45,
      verticalTail: { areaM2: 1.8, armM: 5.0, aspectRatio: 1.5 },
      spanwisePanels: 12,
      chordwisePanels: 3,
    });

    expect(baseline.staticMargin).not.toBeNull();
    expect(baseline.staticMargin!).toBeGreaterThan(0);
    // Longitudinal stability & pitch damping
    expect(baseline.stability.clAlpha).toBeGreaterThan(3.5);
    expect(baseline.stability.cmAlpha).toBeLessThan(0);
    expect(baseline.stability.clq).toBeGreaterThan(0);
    expect(baseline.stability.cmq).toBeLessThan(0);
    // Lateral-directional stability (positive dihedral + fin)
    expect(baseline.stability.cyBeta).toBeLessThan(0);
    expect(baseline.stability.clBeta).toBeLessThan(0);
    expect(baseline.stability.cnBeta).toBeGreaterThan(0);
  });

  it("keeps the sideslip derivatives when the aircraft is scaled up", () => {
    const solveAt = (scale: number) =>
      solve({
        surfaces: [
          surface({
            id: "wing",
            label: "Wing",
            role: "wing",
            spanM: 2 * scale,
            rootChordM: 0.3 * scale,
            tipChordM: 0.2 * scale,
            sweep: { about: "quarterChord", deg: 10 },
            dihedralDeg: 5,
          }),
        ],
        alphaDeg: 4,
        airspeedMps: 20,
        verticalTail: {
          areaM2: 0.04 * scale ** 2,
          armM: 0.7 * scale,
          aspectRatio: 1.5,
        },
      }).baseline.stability;
    const [small, large] = [solveAt(1), solveAt(5)];
    expect(large.clBeta).toBeCloseTo(small.clBeta, 8);
    expect(large.cyBeta!).toBeCloseTo(small.cyBeta!, 8);
    expect(large.cnBeta!).toBeCloseTo(small.cnBeta!, 8);
  });

  it("approaches strip theory for the dihedral effect of a slender wing", () => {
    const wing = surface({
      id: "wing",
      label: "Wing",
      role: "wing",
      spanM: 40,
      rootChordM: 1,
      tipChordM: 1,
      dihedralDeg: 5,
    });
    const { stability } = solve({
      surfaces: [wing],
      alphaDeg: 4,
      airspeedMps: 20,
    }).baseline;
    // Strip theory for a rectangular wing gives -a0 · dihedral / 4.
    const strip = (-2 * Math.PI * ((5 * Math.PI) / 180)) / 4;
    expect(stability.clBeta / strip).toBeGreaterThan(0.8);
    expect(stability.clBeta / strip).toBeLessThan(1);
    expect(stability.cyBeta).toBeNull();
    expect(stability.cnBeta).toBeNull();
  });

  it("supports side-by-side wing comparison and reports deltas", () => {
    const wing = surface({
      id: "wing",
      label: "Baseline wing",
      role: "wing",
      spanM: 3,
      rootChordM: 0.35,
      tipChordM: 0.35,
    });

    const result = compareWingDesigns(
      {
        surfaces: [wing],
        alphaDeg: 5,
        airspeedMps: 25,
        altitudeM: 200,
        twistDeg: 0,
        zeroLiftAlphaDeg: 0,
        spanwisePanels: 12,
        chordwisePanels: 3,
      },
      {
        label: "Higher AR wing",
        aspectRatioScale: 1.3,
        twistDeltaDeg: -2,
      }
    );

    expect(result.comparison).not.toBeNull();
    expect(result.comparison!.label).toBe("Higher AR wing");
    expect(result.comparison!.solution.aspectRatio).toBeGreaterThan(
      result.baseline.aspectRatio
    );
    expect(result.comparison!.deltas.liftSlopePerRad).toBeGreaterThan(0);
    expect(result.comparison!.deltas.cdi).toBeLessThan(0);
  });

  it("validates requests via localCalculationClient with Zod", async () => {
    const wing = surface({
      id: "wing",
      label: "Wing",
      role: "wing",
      spanM: 2.5,
      rootChordM: 0.3,
      tipChordM: 0.2,
    });

    const res = await localCalculationClient.aerodynamicsLab({
      surfaces: [wing],
      alphaDeg: 3,
      airspeedMps: 22,
      altitudeM: 100,
      twistDeg: 0,
      zeroLiftAlphaDeg: 0,
      spanwisePanels: 8,
      chordwisePanels: 2,
    });
    expect(res.baseline.liftN).toBeGreaterThan(0);

    await expect(
      localCalculationClient.aerodynamicsLab({
        surfaces: [],
        alphaDeg: 3,
        airspeedMps: 22,
        altitudeM: 100,
        twistDeg: 0,
        zeroLiftAlphaDeg: 0,
      })
    ).rejects.toThrow();
  });

  it("rejects a request with a design value missing", () => {
    const wing = surface({
      id: "wing",
      label: "Wing",
      role: "wing",
      spanM: 2,
      rootChordM: 0.3,
      tipChordM: 0.2,
    });
    const complete = {
      surfaces: [wing],
      alphaDeg: 3,
      airspeedMps: 20,
      ...SEA_LEVEL,
      verticalTail: { areaM2: 0.1, armM: 1, aspectRatio: 1.5 },
    };
    const accepts = (value: unknown) =>
      aerodynamicsLabRequestSchema.safeParse(value).success;
    const without = (value: object, key: string) =>
      Object.fromEntries(Object.entries(value).filter(([k]) => k !== key));

    expect(accepts(complete)).toBe(true);
    for (const key of ["altitudeM", "twistDeg", "zeroLiftAlphaDeg"])
      expect(accepts(without(complete, key))).toBe(false);
    for (const key of [
      "dihedralDeg",
      "incidenceDeg",
      "rootZ",
      "twistDeg",
      "zeroLiftAlphaDeg",
    ])
      expect(
        accepts({ ...complete, surfaces: [without(wing, key)] })
      ).toBe(false);
    expect(
      accepts({
        ...complete,
        verticalTail: without(complete.verticalTail, "aspectRatio"),
      })
    ).toBe(false);
  });

  it("computes ISA air density accurately from sea level into stratosphere", () => {
    expect(densityKgM3(0)).toBeCloseTo(1.225, 3);
    expect(densityKgM3(5000)).toBeLessThan(densityKgM3(0));
    expect(densityKgM3(15000)).toBeLessThan(densityKgM3(11000));
  });
});
