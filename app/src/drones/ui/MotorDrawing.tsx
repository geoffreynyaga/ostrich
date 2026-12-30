import type { DrivePlace } from "../model/powerSystem";
import { LayoutDrawing } from "./LayoutDrawing";

/** Where each layout's nose and main wing edges lie, in drawing units. */
const WINGS: Record<
  string,
  {
    nose: number;
    lead: [number, number];
    trail: [number, number];
    /** Leading edge of a front wing, which the front lift motors stand ahead of. */
    front?: [number, number];
    at: [number, number];
    /** Distance out of an H of lift motors, and how far it reaches past a square one. */
    long: { out: number; ahead: number; behind: number };
  }
> = {
  "flying-wing": {
    nose: 34,
    at: [0, 118],
    lead: [34, 92],
    trail: [88, 106],
    long: { out: 28, ahead: 0, behind: 0 },
  },
  bwb: {
    nose: 18,
    at: [32, 122],
    lead: [62, 102],
    trail: [110, 113],
    long: { out: 34, ahead: 10, behind: 0 },
  },
  canard: {
    nose: 10,
    at: [9, 120],
    lead: [84, 98],
    trail: [114, 110],
    long: { out: 24, ahead: 0, behind: 6 },
  },
  tandem: {
    nose: 10,
    at: [9, 120],
    lead: [92, 96],
    trail: [112, 108],
    front: [30, 34],
    long: { out: 40, ahead: 0, behind: 0 },
  },
  conventional: {
    nose: 10,
    at: [10, 122],
    lead: [50, 55],
    trail: [74, 70],
    long: { out: 24, ahead: 10, behind: 6 },
  },
};
const LIFT_RADIUS = 13;
const PUSH_RADIUS = 14;
const GAP = 4;
/** Where a conventional body ends, and a short one ahead of booms. */
const BODY_END = 130;
const POD_END = 88;

/** Distance out of a cruise pair that has lift motors inside it. */
const OUTSIDE = 84;

/** Distance out of each cruise motor, by how many there are. */
const DRIVES: Record<number, number[]> = {
  1: [0],
  2: [-40, 40],
  3: [0, -40, 40],
  4: [-36, 36, -112, 112],
};

function LiftRotor({ x, y, tilts }: { x: number; y: number; tilts?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={tilts ? "motor-tilt" : undefined}>
        <circle r={LIFT_RADIUS} fill="#2A9DB0" fillOpacity=".18" stroke="none" />
        <path
          className={tilts ? "motor-spin" : "motor-lift"}
          d={`M0 ${-LIFT_RADIUS}V${LIFT_RADIUS}`}
          stroke={tilts ? "#C8503C" : "#2A9DB0"}
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>
      <circle r="3.5" fill="#14171a" stroke="none" />
    </g>
  );
}

/**
 * The layout from above with its motors. Lift rotors turn first, then the
 * cruise propellers. A tilting pair swings from flat to upright between them.
 */
export function MotorDrawing({
  layout,
  drives,
  lift,
  double = false,
  square = false,
  framed = false,
  booms = false,
  pusher = false,
  place = "wing",
}: {
  layout: string;
  /** Motors that only push. */
  drives: number;
  lift: "separate" | "tilt" | null;
  /** Whether the lift motors stand at the corners of a square. */
  double?: boolean;
  square?: boolean;
  /** Whether to outline the shape the lift motors make. */
  framed?: boolean;
  /** Whether two booms carry the tail. */
  booms?: boolean;
  /** Whether a motor on the centreline pushes from behind the body. */
  pusher?: boolean;
  /** Where a pair of cruise motors sits. */
  place?: DrivePlace;
}) {
  const wing = WINGS[layout] ?? WINGS.conventional;
  const edge = (line: [number, number], x: number) =>
    line[0] +
    ((x - wing.at[0]) / (wing.at[1] - wing.at[0])) * (line[1] - line[0]);
  const ends = (at: number) => [
    edge(wing.front ?? wing.lead, at - LIFT_RADIUS) - LIFT_RADIUS - GAP,
    edge(wing.trail, at + LIFT_RADIUS) + LIFT_RADIUS + GAP,
  ];
  // Four cruise motors leave room for the lift motors only between them.
  const wide = lift === "separate" && drives === 4;
  let out = wide ? 78 : wing.long.out;
  if (double) out = 28;
  if (square)
    for (let i = 0; i < 12; i++) {
      const [ahead, behind] = ends(out);
      out = (behind - ahead) / 2;
    }
  const stretch = square || wide ? { ahead: 0, behind: 0 } : wing.long;
  const [front, rear] = [
    ends(out)[0] - stretch.ahead,
    ends(out)[1] + stretch.behind,
  ];
  const boomEnd = booms && drives === 2 ? place : "wing";
  const pushers = DRIVES[drives].map((x) => {
    if (boomEnd !== "wing") return Math.sign(x) * out;
    return lift && !wide ? Math.sign(x) * OUTSIDE : x;
  });
  const boomFront = lift ? front - LIFT_RADIUS : edge(wing.lead, out) - 3 * GAP;
  const tailEnd = booms ? POD_END : BODY_END;
  const placeOf = (x: number) => {
    if (boomEnd === "front") return `translate(${x} ${boomFront - GAP})`;
    if (boomEnd === "rear")
      return `translate(${x} ${BODY_END + 2 * GAP}) scale(1 -1)`;
    if (x)
      return `translate(${x} ${edge(wing.lead, Math.abs(x) - PUSH_RADIUS) - GAP})`;
    return pusher
      ? `translate(0 ${tailEnd + GAP}) scale(1 -1)`
      : `translate(0 ${wing.nose - GAP})`;
  };
  return (
    <LayoutDrawing
      layout={WINGS[layout] ? layout : "conventional"}
      boomsOut={booms ? out : undefined}
    >
      {lift
        ? (double ? [-60, -out, out, 60] : [-out, out]).map((x) => (
            <g key={x}>
              <path d={`M${x} ${front}V${rear}`} strokeWidth="4" />
              <LiftRotor x={x} y={front} tilts={lift === "tilt"} />
              <LiftRotor x={x} y={rear} />
            </g>
          ))
        : null}
      {lift && framed ? (
        <path
          className="motor-frame"
          pathLength="1"
          d={`M${-out} ${front}H${out}V${rear}H${-out}Z`}
          stroke="#2A9DB0"
          strokeWidth="2.5"
          fill="none"
        />
      ) : null}
      {boomEnd === "front"
        ? pushers.map((x) => (
            <path key={x} d={`M${x} ${boomFront}V60`} strokeWidth="4" />
          ))
        : null}
      {lift === "tilt"
        ? null
        : pushers.map((x) => (
            <g
              key={x}
              transform={placeOf(x)}
            >
              <path d="M0 0V9" strokeWidth="6" />
              <g className={lift ? "motor-push-late" : undefined}>
                <path
                  className="motor-push"
                  d={`M${-PUSH_RADIUS} 0H${PUSH_RADIUS}`}
                  stroke="#C8503C"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </g>
            </g>
          ))}
    </LayoutDrawing>
  );
}
