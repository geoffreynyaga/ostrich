import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { getCalculationClient } from "../../api/client";
import type {
  FlightMotion,
  FlightSample,
  FlightStabilityRequest,
  FlightStabilityResult,
  MotionId,
} from "../../api/flightStability";

/** Plain names, with the usual term after them where there is one. */
export const MOTION_NAMES: Record<MotionId, { plain: string; term?: string }> = {
  shortPeriod: { plain: "Quick nose bob", term: "short period" },
  phugoid: { plain: "Slow pitch and speed swing", term: "phugoid" },
  fastPitch: { plain: "Fast pitch change" },
  slowPitch: { plain: "Slow pitch change" },
  dutchRoll: { plain: "Tail wag with roll", term: "Dutch roll" },
  rollSpiral: { plain: "Slow roll and turn swing", term: "roll-spiral" },
  roll: { plain: "Roll settling", term: "roll mode" },
  spiral: { plain: "Slow turn drift", term: "spiral" },
  yaw: { plain: "Yaw change" },
};

export type ShownId = MotionId | "upGust" | "sideGust";

/** One thing the aircraft can be shown doing. */
export interface ShownMotion {
  id: ShownId;
  label: string;
  axis: "pitch" | "sideways";
  history: FlightSample[];
}

const SIDEWAYS: MotionId[] = [
  "dutchRoll",
  "rollSpiral",
  "roll",
  "spiral",
  "yaw",
];

export const allMotions = ({
  pitchMotions,
  sideways,
}: FlightStabilityResult): FlightMotion[] => [
  ...pitchMotions,
  ...(sideways?.motions ?? []),
];

export function shownMotions(result: FlightStabilityResult): ShownMotion[] {
  const { upGust, sideways } = result;
  return [
    ...allMotions(result).map(
      ({ id, history }): ShownMotion => ({
        id,
        label: MOTION_NAMES[id].plain,
        axis: SIDEWAYS.includes(id) ? "sideways" : "pitch",
        history,
      })
    ),
    { id: "upGust", label: "Upward gust", axis: "pitch", history: upGust },
    ...(sideways
      ? [
          {
            id: "sideGust",
            label: "Side gust",
            axis: "sideways",
            history: sideways.gust,
          } as const,
        ]
      : []),
  ];
}

/** The stability of one flight condition, and the motion on show. */
export function useFlightStability(
  scopeKey: string,
  request: FlightStabilityRequest | null
) {
  const query = useQuery({
    queryKey: ["flightStability", scopeKey, request],
    enabled: request !== null,
    queryFn: () => getCalculationClient().flightStability(request!),
  });
  const [chosen, setChosen] = useState<ShownId | null>(null);
  const result = (request && query.data) || null;
  const motions = result ? shownMotions(result) : [];
  const worst = result && allMotions(result).find(({ grows }) => grows);
  return {
    result,
    error: query.error instanceof Error ? query.error.message : null,
    motions,
    shown:
      motions.find(({ id }) => id === chosen) ??
      motions.find(({ id }) => id === worst?.id) ??
      motions[0],
    /** Whether someone picked the motion, so it may start by itself. */
    picked: chosen !== null,
    choose: setChosen,
  };
}
