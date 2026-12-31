import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import {
  analyzeAerodynamicsLab,
  buildTrapezoidalSurface as trapezoid,
} from "../aerodynamicsLab";
import { localCalculationClient } from "../../api/localCalculationClient";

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

  it("refuses a request without surfaces or with a design value missing", async () => {
    const complete = {
      surfaces: [
        surface({
          id: "wing",
          label: "Wing",
          role: "wing",
          spanM: 2,
          rootChordM: 0.3,
          tipChordM: 0.2,
        }),
      ],
      alphaDeg: 3,
      airspeedMps: 20,
      ...SEA_LEVEL,
    };
    const refusal = (request: unknown) =>
      localCalculationClient.aerodynamicsLab(request as Request).then(
        () => null,
        (error: unknown) =>
          error instanceof ZodError ? error.issues[0].path : error
      );

    expect(await refusal(complete)).toBeNull();
    expect(await refusal({ ...complete, surfaces: [] })).toEqual(["surfaces"]);
    expect(await refusal({ ...complete, altitudeM: undefined })).toEqual([
      "altitudeM",
    ]);
  });
});
