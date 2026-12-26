import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import type {
  AerodynamicsLabRequest,
  AerodynamicsLabResult,
  AeroSurfaceInput,
  VerticalTailInput,
} from "../../api/aerodynamicsLab";
import { getCalculationClient } from "../../api/client";

export type MeshResolutionId = "coarse" | "standard" | "fine";

export const MESH_RESOLUTIONS: Record<
  MeshResolutionId,
  { label: string; spanwise: number; chordwise: number }
> = {
  coarse: { label: "Fast (10×2)", spanwise: 10, chordwise: 2 },
  standard: { label: "Standard (16×4)", spanwise: 16, chordwise: 4 },
  fine: { label: "Fine (24×6)", spanwise: 24, chordwise: 6 },
};

export interface AerodynamicsLabSeed {
  surfaces: AeroSurfaceInput[];
  referenceAreaM2?: number;
  referenceSpanM?: number;
  referenceMacM?: number;
  airspeedMps: number;
  altitudeM: number;
  alphaDeg: number;
  zeroLiftAlphaDeg: number;
  twistDeg: number;
  cgX?: number | null;
  cgZ?: number | null;
  verticalTail?: VerticalTailInput;
}

export interface AerodynamicsControlsState {
  alphaDeg: number;
  airspeedMps: number;
  altitudeM: number;
  twistDeg: number;
  sweepDeltaDeg: number;
  dihedralDeltaDeg: number;
  zeroLiftAlphaDeg: number;
  resolution: MeshResolutionId;
  comparisonEnabled: boolean;
  comparisonTwistDeltaDeg: number;
  comparisonSweepDeltaDeg: number;
  comparisonAspectRatioScale: number;
  comparisonTaperOverride: number | null;
}

const signed = (value: number) =>
  `${value > 0 ? "+" : "−"}${Math.abs(value)}`;

/** Names the comparison wing by what is changed on it. */
function comparisonLabel(controls: AerodynamicsControlsState) {
  const changes = [
    controls.comparisonTwistDeltaDeg !== 0 &&
      `${signed(controls.comparisonTwistDeltaDeg)}° twist`,
    controls.comparisonSweepDeltaDeg !== 0 &&
      `${signed(controls.comparisonSweepDeltaDeg)}° sweep`,
    controls.comparisonAspectRatioScale !== 1 &&
      `aspect ratio × ${controls.comparisonAspectRatioScale}`,
    controls.comparisonTaperOverride !== null &&
      `taper ${controls.comparisonTaperOverride}`,
  ].filter(Boolean);
  return changes.length ? changes.join(", ") : "same wing";
}

function initialControls(seed: AerodynamicsLabSeed | null): AerodynamicsControlsState {
  return {
    alphaDeg: seed ? Number(seed.alphaDeg.toFixed(1)) : 4,
    airspeedMps: seed ? Number(seed.airspeedMps.toFixed(1)) : 25,
    altitudeM: seed ? Math.round(seed.altitudeM) : 0,
    twistDeg: seed ? seed.twistDeg : 0,
    sweepDeltaDeg: 0,
    dihedralDeltaDeg: 0,
    zeroLiftAlphaDeg: seed ? Number(seed.zeroLiftAlphaDeg.toFixed(2)) : 0,
    resolution: "standard",
    comparisonEnabled: false,
    comparisonTwistDeltaDeg: -3,
    comparisonSweepDeltaDeg: 0,
    comparisonAspectRatioScale: 1,
    comparisonTaperOverride: null,
  };
}

export function useAerodynamicsLab(
  scopeKey: string,
  seed: AerodynamicsLabSeed | null
) {
  const [overrides, setOverrides] = useState<
    Partial<AerodynamicsControlsState>
  >({});

  const defaults = useMemo(() => initialControls(seed), [seed]);
  const controls: AerodynamicsControlsState = useMemo(
    () => ({ ...defaults, ...overrides }),
    [defaults, overrides]
  );

  const patchControls = (patch: Partial<AerodynamicsControlsState>) => {
    setOverrides((prev) => ({ ...prev, ...patch }));
  };

  const resetControls = () => setOverrides({});

  const request = useMemo<AerodynamicsLabRequest | null>(() => {
    if (!seed || seed.surfaces.length === 0) return null;
    const mesh = MESH_RESOLUTIONS[controls.resolution];
    return {
      surfaces: seed.surfaces,
      referenceAreaM2: seed.referenceAreaM2,
      referenceSpanM: seed.referenceSpanM,
      referenceMacM: seed.referenceMacM,
      alphaDeg: controls.alphaDeg,
      airspeedMps: Math.max(1, controls.airspeedMps),
      altitudeM: controls.altitudeM,
      twistDeg: controls.twistDeg,
      sweepDeltaDeg: controls.sweepDeltaDeg,
      dihedralDeltaDeg: controls.dihedralDeltaDeg,
      zeroLiftAlphaDeg: controls.zeroLiftAlphaDeg,
      spanwisePanels: mesh.spanwise,
      chordwisePanels: mesh.chordwise,
      spacing: "cosine",
      cgX: seed.cgX ?? undefined,
      cgZ: seed.cgZ ?? undefined,
      verticalTail: seed.verticalTail,
      comparison: controls.comparisonEnabled
        ? {
            enabled: true,
            label: comparisonLabel(controls),
            twistDeltaDeg: controls.comparisonTwistDeltaDeg,
            sweepDeltaDeg: controls.comparisonSweepDeltaDeg,
            dihedralDeltaDeg: 0,
            aspectRatioScale: controls.comparisonAspectRatioScale,
            taperRatioOverride: controls.comparisonTaperOverride ?? undefined,
          }
        : undefined,
    };
  }, [controls, seed]);

  const query = useQuery<AerodynamicsLabResult>({
    queryKey: ["aerodynamicsLab", scopeKey, request],
    enabled: request !== null,
    placeholderData: (previous) => previous,
    queryFn: () => getCalculationClient().aerodynamicsLab(request!),
  });

  const hasOverrides = Object.keys(overrides).length > 0;

  return {
    controls,
    patchControls,
    resetControls,
    hasOverrides,
    request,
    result: query.data ?? null,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error instanceof Error ? query.error.message : null,
  };
}
