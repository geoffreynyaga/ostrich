import type { FlightMotion } from "../../api/flightStability";

export interface MotionLimit {
  text: string;
  met: boolean;
}

export const LIMITS_CITE =
  "Sadraey, Aircraft Design (2012), Tables 12.10, 12.11 and 12.14 to 12.16, pp. 646–654";

/**
 * What a piloted aircraft needs in cruise for good handling: Level 1, flight
 * phase B, every aircraft class. See `LIMITS_CITE`.
 */
export function pilotedLimit({
  id,
  dampingRatio,
  frequencyRadS,
  grows,
  halfOrDoubleS,
}: FlightMotion): MotionLimit | null {
  const damping = dampingRatio ?? 0;
  const frequency = frequencyRadS ?? 0;
  switch (id) {
    case "shortPeriod":
      return {
        text: "Damping 0.3 to 2",
        met: damping >= 0.3 && damping <= 2,
      };
    case "phugoid":
      return { text: "Damping over 0.04", met: damping >= 0.04 };
    case "roll": {
      const constant = halfOrDoubleS / Math.LN2;
      return {
        text: "Halves within 0.97 s",
        met: !grows && constant <= 1.4,
      };
    }
    case "spiral":
      return {
        text: "Doubles in over 20 s",
        met: !grows || halfOrDoubleS >= 20,
      };
    case "dutchRoll": {
      const rules = [
        { text: "Damping over 0.08", met: damping >= 0.08 },
        { text: "Halves within 4.6 s", met: damping * frequency >= 0.15 },
        { text: "Frequency over 0.4 rad/s", met: frequency >= 0.4 },
      ];
      return rules.find(({ met }) => !met) ?? rules[0];
    }
    default:
      return null;
  }
}
