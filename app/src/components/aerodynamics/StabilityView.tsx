import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import type { AeroPoint } from "../../api/aerodynamicsLab";
import type {
  FlightMotion,
  FlightSample,
  FlightStabilityResult,
  Inertia,
} from "../../api/flightStability";
import tokens from "../../design-tokens";
import { LineChart, niceDomain, type Series } from "../chart/LineChart";
import { CHOICE_OPTION, CHOICE_TRACK } from "../choiceOption";
import { DataTable } from "../sheet/DataTable";
import type { HintSpec } from "../sheet/Hint";
import { Figure, Panel } from "../sheet/Panel";
import { QUIET_BUTTON } from "../sheet/quietButton";
import { LIMITS_CITE, pilotedLimit } from "./motionLimits";
import {
  allMotions,
  MOTION_NAMES,
  type ShownId,
  type ShownMotion,
} from "./useFlightStability";
import {
  VortexLatticeScene,
  type AircraftPose,
  type BalanceLimitMark,
  type LatticeDisplayOptions,
} from "./VortexLatticeScene";

const { colors } = tokens;

/** Speeds are shown in the workspace's own unit. */
export interface SpeedUnit {
  label: string;
  perMps: number;
}

/** A quantity a result waits for, and where it is set. */
export interface Need {
  to: string;
  label: string;
  need: string;
}

const SCENE: LatticeDisplayOptions = {
  camera: "3D",
  showGrid: true,
  showVortices: false,
  showWake: false,
  showComparison: false,
};

/** The climb is drawn no higher than this share of the span. */
const HIGHEST_RISE = 0.15;
const PLAY_SPEEDS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100];
/** A motion plays in real time when it lasts between these times. */
const PLAY_SECONDS = { least: 3, most: 15 };

const LINK =
  "text-ink underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink";

const COUNTS = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
];

function figure(value: number): string {
  const digits = Math.abs(value) < 10 ? 2 : Math.abs(value) < 100 ? 1 : 0;
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function seconds(value: number): string {
  if (value > 3600) return "over 1 h";
  return `${value < 10 ? figure(value) : Math.round(value)} s`;
}

const change = ({ grows, halfOrDoubleS }: FlightMotion) =>
  `${grows ? "Doubles" : "Halves"} in ${seconds(halfOrDoubleS)}`;

/** What the motions mean for the design, in a few words. */
export function stabilityTitle(
  result: FlightStabilityResult,
  piloted: boolean
): string {
  const motions = allMotions(result);
  const growing = motions.find(({ grows }) => grows);
  if (growing)
    return `${MOTION_NAMES[growing.id].plain} ${change(growing).toLowerCase()}`;
  const missed =
    piloted && motions.find((one) => pilotedLimit(one)?.met === false);
  if (missed)
    return `${MOTION_NAMES[missed.id].plain} is outside its handling limit`;
  if (result.sideways) return `All ${COUNTS[motions.length]} motions settle`;
  return motions.length === 2
    ? "Both pitch motions settle"
    : "The pitch motion settles";
}

/** One line for what a result still needs. */
export function Needs({ of, items }: { of: string; items: Need[] }) {
  return (
    <p className="m-0 text-copy text-ink-muted">
      {of} needs{" "}
      {items.map(({ to, label, need }, index) => (
        <span key={`${to}-${need}`}>
          {index ? ", " : ""}
          {need} in{" "}
          <Link to={to} className={LINK}>
            {label}
          </Link>
        </span>
      ))}
    </p>
  );
}

export function MotionPicker({
  motions,
  shown,
  onChoose,
}: {
  motions: ShownMotion[];
  shown: ShownId;
  onChoose: (id: ShownId) => void;
}) {
  return (
    <section className="px-5 py-[18px]">
      <h2 className="m-0 mb-2 text-[16px] font-semibold text-ink">Motion</h2>
      <div
        role="group"
        aria-label="Motion"
        className={`grid gap-0.5 rounded-md p-0.5 ${CHOICE_TRACK}`}
      >
        {motions.map(({ id, label }, index) => (
          <button
            key={`${id}-${index}`}
            type="button"
            aria-pressed={id === shown}
            onClick={() => onChoose(id)}
            className={`min-h-[34px] rounded px-2.5 py-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${CHOICE_OPTION}`}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

const LINES: Record<
  ShownMotion["axis"],
  { label: string; of: keyof FlightSample }[]
> = {
  pitch: [
    { label: "Nose angle", of: "pitchDeg" },
    { label: "Angle of attack", of: "alphaDeg" },
  ],
  sideways: [
    { label: "Bank", of: "bankDeg" },
    { label: "Sideslip", of: "sideslipDeg" },
  ],
};

/** The aircraft at `timeS`, between the two samples around it. */
function sampleAt(history: FlightSample[], timeS: number): FlightSample {
  const last = history.length - 1;
  const place = (timeS / history[last].timeS) * last;
  const index = Math.min(Math.max(0, Math.floor(place)), last - 1);
  const [a, b] = [history[index], history[index + 1]];
  const mix = (of: keyof FlightSample) =>
    a[of] + (place - index) * (b[of] - a[of]);
  return {
    timeS,
    alphaDeg: mix("alphaDeg"),
    pitchDeg: mix("pitchDeg"),
    bankDeg: mix("bankDeg"),
    sideslipDeg: mix("sideslipDeg"),
    headingDeg: mix("headingDeg"),
    climbM: mix("climbM"),
  };
}

function playSpeed(durationS: number): number {
  const { least, most } = PLAY_SECONDS;
  if (durationS < least)
    return (
      PLAY_SPEEDS.findLast((speed) => durationS / speed >= least) ??
      PLAY_SPEEDS[0]
    );
  return (
    PLAY_SPEEDS.find((speed) => speed >= 1 && durationS / speed <= most) ??
    PLAY_SPEEDS[PLAY_SPEEDS.length - 1]
  );
}

const prefersStill = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** The chosen motion in 3D, with its time graph underneath. */
function MotionPlayer({
  result,
  motion,
  about,
  limits,
  shell,
  starts,
}: {
  result: FlightStabilityResult;
  motion: ShownMotion;
  about: AeroPoint;
  limits?: BalanceLimitMark | null;
  shell: AeroPoint[][];
  /** Plays as soon as it is shown. */
  starts: boolean;
}) {
  const { history, axis, label } = motion;
  const durationS = history[history.length - 1].timeS;
  const speed = playSpeed(durationS);
  const [time, setTimeS] = useState(0);
  // A change of balance can shorten the motion on show.
  const timeS = Math.min(time, durationS);
  const [playing, setPlaying] = useState(() => starts && !prefersStill());
  const running = playing && timeS < durationS;

  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // A tab that was hidden carries on from where it stopped.
      const passed = Math.min(0.1, Math.max(0, now - last) / 1000) * speed;
      last = now;
      setTimeS((at) => Math.min(durationS, at + passed));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [durationS, running, speed]);

  const riseScale = useMemo(() => {
    const highest = Math.max(...history.map(({ climbM }) => Math.abs(climbM)));
    const room = HIGHEST_RISE * result.solution.referenceSpanM;
    return highest > room ? room / highest : 1;
  }, [history, result]);

  const pose = useMemo<AircraftPose>(() => {
    const now = sampleAt(history, timeS);
    return {
      about,
      bankDeg: now.bankDeg,
      pitchDeg: now.pitchDeg,
      headingDeg: now.headingDeg,
      riseM: now.climbM * riseScale,
    };
  }, [about, history, riseScale, timeS]);

  const { series, y } = useMemo(() => {
    const lines = LINES[axis].map(({ label: name, of }, index): Series => ({
      label: name,
      points: history.map((sample) => [sample.timeS, sample[of]] as const),
      main: index === 0,
      color: index === 0 ? colors.chart.blue : colors.chart.amber,
    }));
    const values = lines.flatMap(({ points }) => points.map(([, at]) => at));
    return {
      series: lines,
      y: niceDomain(Math.min(0, ...values), Math.max(0, ...values)),
    };
  }, [axis, history]);

  const toggle = () => {
    if (timeS >= durationS) setTimeS(0);
    setPlaying(!running);
  };

  return (
    <>
      <section className="flex flex-col gap-3">
        <VortexLatticeScene
          solution={result.solution}
          options={SCENE}
          shell={shell}
          cgX={limits ? about[0] : undefined}
          balance={limits}
          pose={pose}
        />
        <div className="flex items-center gap-3">
          <button
            type="button"
            className={`${QUIET_BUTTON} min-w-[76px]`}
            onClick={toggle}
          >
            {running ? "Pause" : "Play"}
          </button>
          <input
            type="range"
            aria-label="Time"
            aria-valuetext={`${figure(timeS)} seconds`}
            min={0}
            max={durationS}
            step={durationS / 1000}
            value={timeS}
            onChange={(event) => {
              setPlaying(false);
              setTimeS(Number(event.target.value));
            }}
            className="h-1.5 min-w-0 flex-1 cursor-pointer accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          />
          <span className="min-w-[132px] text-right text-small tabular-nums text-ink-muted">
            {figure(timeS)} s · {speed === 1 ? "real time" : `${speed}× speed`}
          </span>
        </div>
      </section>

      <Figure
        id="stability-motion"
        title={label}
        body="Angles are changes from steady flight, scaled so the largest is 5°. The climb in the 3D view is scaled to fit."
      >
        <LineChart
          label={`${label}: ${LINES[axis].map((line) => line.label.toLowerCase()).join(" and ")} against time`}
          x={[0, durationS]}
          y={y}
          xLabel="Time, s"
          yLabel="Angle, °"
          series={series}
        >
          {(scale) => (
            <path
              d={`M${scale.x(timeS)} ${scale.y(y[0])}V${scale.y(y[1])}`}
              stroke={colors.ink.DEFAULT}
              strokeWidth={1.5}
            />
          )}
        </LineChart>
      </Figure>
    </>
  );
}

function MotionTable({
  motions,
  piloted,
  hint,
}: {
  motions: FlightMotion[];
  piloted: boolean;
  hint: Omit<HintSpec, "label">;
}) {
  return (
    <Panel title="Motions" hint={hint} flush>
      <DataTable
        columns={[
          { id: "name", header: "Motion" },
          { id: "period", header: "Period" },
          { id: "damping", header: "Damping ratio" },
          { id: "change", header: "Change" },
          ...(piloted ? [{ id: "limit", header: "Handling limit" }] : []),
        ]}
        rows={motions.map((motion, index) => {
          const { plain, term } = MOTION_NAMES[motion.id];
          const limit = piloted ? pilotedLimit(motion) : null;
          // A slow spiral is normal in a sound aircraft, so only a limit marks it.
          const fails = motion.grows && motion.id !== "spiral";
          const cells: Record<string, ReactNode> = {
            name: (
              <>
                <span className="font-medium text-ink">{plain}</span>
                {term ? (
                  <span className="text-ink-muted"> ({term})</span>
                ) : null}
              </>
            ),
            period: motion.periodS === null ? "None" : seconds(motion.periodS),
            damping:
              motion.dampingRatio === null
                ? "None"
                : figure(motion.dampingRatio),
            change: (
              <span className={fails ? "font-semibold text-accent-dark" : ""}>
                {change(motion)}
              </span>
            ),
            limit: limit ? (
              <span
                className={limit.met ? "" : "font-semibold text-accent-dark"}
              >
                {limit.text}
              </span>
            ) : (
              "None"
            ),
          };
          return { id: `${motion.id}-${index}`, cells };
        })}
      />
    </Panel>
  );
}

function TrimGraph({
  result,
  cruiseMps,
  unit,
  hint,
}: {
  result: FlightStabilityResult;
  cruiseMps: number;
  unit: SpeedUnit;
  hint: { body: string; cite: string };
}) {
  const points = result.elevator!.map(
    ({ speedMps, deflectionDeg }) =>
      [speedMps * unit.perMps, deflectionDeg] as const
  );
  const angles = points.map(([, at]) => at);
  const cruise = cruiseMps * unit.perMps;
  const after = points.findIndex(([speed]) => speed >= cruise);
  const [a, b] = [points[after - 1], points[after]];
  return (
    <Figure
      id="stability-trim"
      title="Elevator to hold steady flight"
      {...hint}
    >
      <LineChart
        label={`Elevator angle against airspeed, from ${figure(angles[0])}° at the stall speed to ${figure(angles[angles.length - 1])}° at the top speed`}
        x={[points[0][0], points[points.length - 1][0]]}
        y={niceDomain(Math.min(0, ...angles), Math.max(0, ...angles))}
        xLabel={`True airspeed, ${unit.label}`}
        yLabel="Elevator, ° (down is positive)"
        series={[
          {
            label: "Elevator",
            points,
            main: true,
            color: colors.chart.blue,
          },
        ]}
        point={
          a && b
            ? {
                at: [
                  cruise,
                  a[1] + ((cruise - a[0]) / (b[0] - a[0])) * (b[1] - a[1]),
                ],
                label: "Cruise",
              }
            : undefined
        }
      />
    </Figure>
  );
}

function InertiaPanel({
  inertia,
  hint,
}: {
  inertia: Inertia;
  hint: Omit<HintSpec, "label">;
}) {
  const rows = [
    { label: "Roll", value: inertia.rollKgM2 },
    { label: "Pitch", value: inertia.pitchKgM2 },
    { label: "Yaw", value: inertia.yawKgM2 },
  ];
  return (
    <Panel title="Moments of inertia, kg·m²" hint={hint} aside="Estimate">
      <dl className="m-0 grid grid-cols-3 gap-x-6">
        {rows.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-small text-ink-muted">{label}</dt>
            <dd className="m-0 text-copy font-semibold text-ink">
              {value.toLocaleString("en-US", { maximumSignificantDigits: 3 })}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

/** The motion on show, every motion's figures, and the elevator to fly level. */
export function StabilityCanvas({
  result,
  motion,
  picked,
  about,
  limits,
  shell,
  inertia,
  cruiseMps,
  unit,
  piloted,
  hints,
  sidewaysNeeds,
  elevatorNeeds,
}: {
  result: FlightStabilityResult;
  motion: ShownMotion;
  picked: boolean;
  /** The balance point. */
  about: AeroPoint;
  /** Allowed range of the balance point, and what is wrong with it. */
  limits?: BalanceLimitMark | null;
  shell: AeroPoint[][];
  inertia: Inertia;
  cruiseMps: number;
  unit: SpeedUnit;
  /** Handling limits apply to an aircraft with a pilot aboard. */
  piloted: boolean;
  hints: {
    motions: { body: string; cite: string };
    trim: { body: string; cite: string };
    inertia: { body: string; cite: string };
  };
  sidewaysNeeds: Need[];
  elevatorNeeds: Need[];
}) {
  return (
    <div className="flex flex-col gap-7">
      <MotionPlayer
        key={motion.id}
        result={result}
        motion={motion}
        about={about}
        limits={limits}
        shell={shell}
        starts={picked}
      />
      <MotionTable
        motions={allMotions(result)}
        piloted={piloted}
        hint={{
          ...hints.motions,
          cite: piloted
            ? `${hints.motions.cite}. Limits: ${LIMITS_CITE}`
            : hints.motions.cite,
        }}
      />
      {result.sideways ? null : (
        <Needs of="Sideways motion" items={sidewaysNeeds} />
      )}
      {result.elevator ? (
        <TrimGraph
          result={result}
          cruiseMps={cruiseMps}
          unit={unit}
          hint={hints.trim}
        />
      ) : (
        <Needs of="The elevator graph" items={elevatorNeeds} />
      )}
      <InertiaPanel inertia={inertia} hint={hints.inertia} />
    </div>
  );
}
