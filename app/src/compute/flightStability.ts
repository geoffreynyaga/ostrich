/**
 * How an aircraft moves after a small upset in steady level flight, and the
 * elevator that holds it steady. The forces come from the vortex lattice.
 */

import {
  flightStabilityRequestSchema,
  type ElevatorPoint,
  type FlightMotion,
  type FlightSample,
  type FlightStabilityRequest,
  type FlightStabilityResult,
  type Inertia,
  type MotionId,
} from "../api/flightStability";
import type { VlmStabilityDerivatives } from "../api/aerodynamicsLab";
import { GRAVITY_MPS2 } from "../domain/constants";
import { analyzeAerodynamicsLab } from "./aerodynamicsLab";

type Matrix = number[][];

export interface Complex {
  re: number;
  im: number;
}

const complex = (re: number, im = 0): Complex => ({ re, im });
const add = (a: Complex, b: Complex) => complex(a.re + b.re, a.im + b.im);
const subtract = (a: Complex, b: Complex) => complex(a.re - b.re, a.im - b.im);
const times = (a: Complex, b: Complex) =>
  complex(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const size = ({ re, im }: Complex) => Math.hypot(re, im);
const over = (a: Complex, b: Complex) => {
  const square = b.re ** 2 + b.im ** 2;
  return complex(
    (a.re * b.re + a.im * b.im) / square,
    (a.im * b.re - a.re * b.im) / square
  );
};

/** What the equations of motion need to know about the flight, in SI units. */
export interface FlightState {
  speedMps: number;
  densityKgM3: number;
  massKg: number;
  areaM2: number;
  spanM: number;
  chordM: number;
  inertia: Inertia;
}

/** Forces along the flight path and pitching moments, per radian. */
export interface PitchDerivatives
  extends Pick<
    VlmStabilityDerivatives,
    "clAlpha" | "clAlphaDot" | "clq" | "cmAlpha" | "cmAlphaDot" | "cmq"
  > {
  cl: number;
  cd: number;
  cdAlpha: number;
}

/** Side force, roll and yaw, per radian and per unit of pb/2V or rb/2V. */
export interface SidewaysDerivatives {
  cyBeta: number;
  clBeta: number;
  cnBeta: number;
  cyP: number;
  clP: number;
  cnP: number;
  cyR: number;
  clR: number;
  cnR: number;
}

/**
 * Rates of change of speed (over the flight speed), angle of attack, pitch rate
 * and pitch angle, at constant thrust and low Mach number. Caughey,
 * Introduction to Aircraft Stability and Control (2011), Table 4.1, p. 55, and
 * Eq. 5.44, p. 82.
 */
export function pitchMatrix(at: FlightState, d: PitchDerivatives): Matrix {
  const { speedMps: v, massKg, areaM2, chordM, inertia } = at;
  const pressureArea = 0.5 * at.densityKgM3 * v ** 2 * areaM2;
  const force = pressureArea / (massKg * v);
  const moment = (pressureArea * chordM) / inertia.pitchKgM2;
  const lag = chordM / (2 * v);
  const gravity = GRAVITY_MPS2 / v;

  const lift = [
    -2 * force * d.cl,
    -force * (d.clAlpha + d.cd),
    1 - force * lag * d.clq,
    0,
  ].map((term) => term / (1 + force * lag * d.clAlphaDot));
  const pitch = [0, moment * d.cmAlpha, moment * lag * d.cmq, 0].map(
    (term, i) => term + moment * lag * d.cmAlphaDot * lift[i]
  );
  return [
    [-2 * force * d.cd, force * (d.cl - d.cdAlpha), 0, -gravity],
    lift,
    pitch,
    [0, 0, 1, 0],
  ];
}

/**
 * Rates of change of sideslip, roll rate, yaw rate and bank. Caughey (2011),
 * Table 4.2, p. 60, and Eqs. 5.84 to 5.87, p. 91.
 */
export function sidewaysMatrix(at: FlightState, d: SidewaysDerivatives): Matrix {
  const { speedMps: v, massKg, areaM2, spanM, inertia } = at;
  const pressureArea = 0.5 * at.densityKgM3 * v ** 2 * areaM2;
  const force = pressureArea / (massKg * v);
  const lag = spanM / (2 * v);
  const turning = (about: number, [beta, p, r]: number[]) =>
    [beta, p * lag, r * lag].map((c) => (c * pressureArea * spanM) / about);
  const roll = turning(inertia.rollKgM2, [d.clBeta, d.clP, d.clR]);
  const yaw = turning(inertia.yawKgM2, [d.cnBeta, d.cnP, d.cnR]);
  const rollShare = inertia.rollYawKgM2 / inertia.rollKgM2;
  const yawShare = inertia.rollYawKgM2 / inertia.yawKgM2;
  const coupled = 1 - rollShare * yawShare;
  return [
    [
      force * d.cyBeta,
      force * lag * d.cyP,
      force * lag * d.cyR - 1,
      GRAVITY_MPS2 / v,
    ],
    [...roll.map((term, i) => (term + rollShare * yaw[i]) / coupled), 0],
    [...yaw.map((term, i) => (term + yawShare * roll[i]) / coupled), 0],
    [0, 1, 0, 0],
  ];
}

const multiply = (a: Matrix, b: Matrix): Matrix =>
  a.map((row) =>
    b[0].map((_, column) =>
      row.reduce((sum, value, at) => sum + value * b[at][column], 0)
    )
  );

/** Eigenvalues, from the characteristic polynomial and its roots. */
export function rootsOf(matrix: Matrix): Complex[] {
  const order = matrix.length;
  // Faddeev and LeVerrier build the polynomial from powers of the matrix.
  const polynomial = [1];
  let power: Matrix = matrix.map((row) => row.map(() => 0));
  for (let k = 1; k <= order; k++) {
    const last = polynomial[k - 1];
    power = multiply(
      matrix,
      power.map((row, i) => row.map((v, j) => v + (i === j ? last : 0)))
    );
    polynomial.push(-power.reduce((sum, row, i) => sum + row[i], 0) / k);
  }

  // Durand and Kerner improve all the roots together from points on a circle.
  const radius =
    Math.max(
      ...polynomial.slice(1).map((c, i) => Math.abs(c) ** (1 / (i + 1)))
    ) || 1;
  const valueAt = (x: Complex) =>
    polynomial.reduce((sum, c) => add(times(sum, x), complex(c)), complex(0));
  let roots = polynomial.slice(1).map((_, i) => {
    const angle = (2 * Math.PI * i) / order + 0.4;
    return complex(radius * Math.cos(angle), radius * Math.sin(angle));
  });
  for (let round = 0; round < 500; round++) {
    let moved = 0;
    roots = roots.map((root, i) => {
      const apart = roots.reduce(
        (product, other, j) =>
          i === j ? product : times(product, subtract(root, other)),
        complex(1)
      );
      if (size(apart) === 0) return root;
      const step = over(valueAt(root), apart);
      moved = Math.max(moved, size(step));
      return subtract(root, step);
    });
    if (moved < 1e-13 * radius) break;
  }
  return roots.map(({ re, im }) =>
    complex(re, Math.abs(im) < 1e-6 * radius ? 0 : im)
  );
}

/** The part of `start` that moves with `roots[index]`. */
function shareOf(
  matrix: Matrix,
  roots: Complex[],
  index: number,
  start: number[]
): Complex[] {
  return roots.reduce(
    (vector, other, j) => {
      if (j === index) return vector;
      const gap = subtract(roots[index], other);
      return matrix.map((row, i) =>
        over(
          subtract(
            row.reduce(
              (sum, value, at) => add(sum, times(complex(value), vector[at])),
              complex(0)
            ),
            times(other, vector[i])
          ),
          gap
        )
      );
    },
    start.map((value) => complex(value))
  );
}

/** One root and how it shares into the four states. */
interface Term {
  root: Complex;
  shares: Complex[];
}

const SAMPLES = 360;
const DEGREES = 180 / Math.PI;
/** Small enough for the linear equations, large enough to see. */
export const LARGEST_SWING_DEG = 5;

/** Bank, pitch and flow angles over time, scaled to the largest swing drawn. */
function historyOf(
  axis: "pitch" | "sideways",
  terms: Term[],
  durationS: number,
  speedMps: number,
  centred: boolean
): FlightSample[] {
  const stateAt = (timeS: number) =>
    [0, 1, 2, 3].map((state) =>
      terms.reduce((sum, { root, shares }) => {
        const growth = Math.exp(root.re * timeS);
        const { re, im } = shares[state];
        return (
          sum +
          growth *
            (re * Math.cos(root.im * timeS) - im * Math.sin(root.im * timeS))
        );
      }, 0)
    );
  const states = Array.from({ length: SAMPLES + 1 }, (_, i) =>
    stateAt((i * durationS) / SAMPLES)
  );
  const angles = axis === "pitch" ? [1, 3] : [0, 3];
  const peak = Math.max(
    ...states.flatMap((state) => angles.map((i) => Math.abs(state[i])))
  );
  const scale = LARGEST_SWING_DEG / DEGREES / peak;
  const step = durationS / SAMPLES;
  const drift = states.map((state) =>
    axis === "pitch" ? speedMps * (state[3] - state[1]) : state[2]
  );
  // A swing goes evenly to both sides of its middle, so start from there.
  let path = centred
    ? terms.reduce((sum, { root, shares }) => {
        const flow =
          axis === "pitch" ? subtract(shares[3], shares[1]) : shares[2];
        return (
          sum + (axis === "pitch" ? speedMps : 1) * over(flow, root).re
        );
      }, 0)
    : 0;
  return states.map((state, i) => {
    if (i > 0) path += (step * (drift[i - 1] + drift[i])) / 2;
    const [flow, turn] = angles.map((at) => state[at] * scale * DEGREES);
    const pitching = axis === "pitch";
    return {
      timeS: i * step,
      alphaDeg: pitching ? flow : 0,
      pitchDeg: pitching ? turn : 0,
      sideslipDeg: pitching ? 0 : flow,
      bankDeg: pitching ? 0 : turn,
      headingDeg: pitching ? 0 : path * scale * DEGREES,
      climbM: pitching ? path * scale : 0,
    };
  });
}

/** Swings first, then the rest, each from fast to slow. */
function groupsOf(roots: Complex[]) {
  const fastest = (a: Complex, b: Complex) => size(b) - size(a);
  return {
    swings: roots.filter(({ im }) => im > 0).sort(fastest),
    steady: roots.filter(({ im }) => im === 0).sort(fastest),
  };
}

/** Names each root by how it moves and how fast. */
export function namePitchRoots(roots: Complex[]): [MotionId, Complex][] {
  const { swings, steady } = groupsOf(roots);
  const names: MotionId[] =
    swings.length === 2 || size(swings[0] ?? complex(0)) > size(steady[0])
      ? ["shortPeriod", "phugoid"]
      : ["phugoid"];
  return [
    ...swings.map((root, i): [MotionId, Complex] => [names[i], root]),
    ...steady.map((root, i): [MotionId, Complex] => [
      i % 2 ? "slowPitch" : "fastPitch",
      root,
    ]),
  ];
}

/** Names each sideways root by how it moves and how fast. */
export function nameSidewaysRoots(roots: Complex[]): [MotionId, Complex][] {
  const { swings, steady } = groupsOf(roots);
  const names: MotionId[] = ["dutchRoll", "rollSpiral"];
  return [
    ...swings.map((root, i): [MotionId, Complex] => [names[i], root]),
    ...steady.map((root, i): [MotionId, Complex] => [
      i === 0 ? "roll" : i === steady.length - 1 ? "spiral" : "yaw",
      root,
    ]),
  ];
}

const SWINGS_SHOWN = 3;
const HALVINGS_SHOWN = 5;
const DOUBLINGS_SHOWN = 3;
/** A motion that neither grows nor settles is shown this long. */
const LONGEST_S = 600;

function motionsOf(
  axis: "pitch" | "sideways",
  matrix: Matrix,
  roots: Complex[],
  speedMps: number
): FlightMotion[] {
  const named =
    axis === "pitch" ? namePitchRoots(roots) : nameSidewaysRoots(roots);
  return named.map(([id, root]) => {
    const index = roots.indexOf(root);
    // Any start that holds some of this motion gives its shape.
    const shares = [0, 1, 2, 3]
      .map((state) =>
        shareOf(
          matrix,
          roots,
          index,
          [0, 1, 2, 3].map((i) => Number(i === state))
        )
      )
      .reduce((best, next) =>
        Math.max(...next.map(size)) > Math.max(...best.map(size)) ? next : best
      );
    const swings = root.im > 0;
    const grows = root.re > 0;
    const halfOrDoubleS = Math.LN2 / Math.abs(root.re);
    const periodS = swings ? (2 * Math.PI) / root.im : null;
    const durationS =
      periodS !== null
        ? SWINGS_SHOWN * periodS
        : Math.min(
            LONGEST_S,
            halfOrDoubleS * (grows ? DOUBLINGS_SHOWN : HALVINGS_SHOWN)
          );
    return {
      id,
      periodS,
      dampingRatio: swings ? -root.re / size(root) : null,
      frequencyRadS: swings ? size(root) : null,
      grows,
      halfOrDoubleS,
      history: historyOf(axis, [{ root, shares }], durationS, speedMps, swings),
    };
  });
}

/** What follows a sudden change of the flow direction from level flight. */
function gustOf(
  axis: "pitch" | "sideways",
  matrix: Matrix,
  roots: Complex[],
  motions: FlightMotion[],
  speedMps: number
) {
  const start = axis === "pitch" ? [0, 1, 0, 0] : [1, 0, 0, 0];
  const periods = motions.flatMap(({ periodS }) => periodS ?? []);
  const durationS =
    axis === "pitch" && periods.length
      ? Math.max(...periods)
      : periods.length
        ? SWINGS_SHOWN * Math.min(...periods)
        : HALVINGS_SHOWN * Math.min(...motions.map((m) => m.halfOrDoubleS));
  return historyOf(
    axis,
    roots.map((root, index) => ({
      root,
      shares: shareOf(matrix, roots, index, start),
    })),
    durationS,
    speedMps,
    false
  );
}

const ELEVATOR_POINTS = 48;

/** Motions, gust responses and elevator angles of one aircraft in level flight. */
export function analyzeFlightStability(
  rawRequest: FlightStabilityRequest
): FlightStabilityResult {
  const { aerodynamics, massKg, inertia, zeroLiftDrag, elevator } =
    flightStabilityRequestSchema.parse(rawRequest);
  const solve = (alphaDeg: number) =>
    analyzeAerodynamicsLab({
      ...aerodynamics,
      alphaDeg,
      controlSurface: elevator && {
        surfaceId: elevator.surfaceId,
        spanFraction: elevator.spanFraction,
      },
    }).baseline;

  const level = solve(0);
  const weightN = massKg * GRAVITY_MPS2;
  const liftAt = (speedMps: number) =>
    weightN /
    (0.5 * level.densityKgM3 * speedMps ** 2 * level.referenceAreaM2);
  const cl = liftAt(aerodynamics.airspeedMps);
  const alphaDeg = ((cl - level.cl) / level.stability.clAlpha) * DEGREES;
  if (alphaDeg < -24 || alphaDeg > 29)
    throw new Error("The wing cannot carry this mass at the cruise speed.");

  const solution = solve(alphaDeg);
  const cdAlpha =
    (solve(alphaDeg + 0.5).cdi - solve(alphaDeg - 0.5).cdi) * DEGREES;
  const cd = zeroLiftDrag + solution.cdi;
  const { stability } = solution;
  const state: FlightState = {
    speedMps: aerodynamics.airspeedMps,
    densityKgM3: solution.densityKgM3,
    massKg,
    areaM2: solution.referenceAreaM2,
    spanM: solution.referenceSpanM,
    chordM: solution.referenceMacM,
    inertia,
  };

  const pitch = pitchMatrix(state, { ...stability, cl, cd, cdAlpha });
  const pitchRoots = rootsOf(pitch);
  const pitchMotions = motionsOf("pitch", pitch, pitchRoots, state.speedMps);

  const { cyBeta, clBeta, cnBeta, cyP, clP, cnP, cyR, clR, cnR } = stability;
  let sideways: FlightStabilityResult["sideways"] = null;
  if (
    cyBeta !== null &&
    cnBeta !== null &&
    cyP !== null &&
    clP !== null &&
    cnP !== null &&
    cyR !== null &&
    clR !== null &&
    cnR !== null
  ) {
    const matrix = sidewaysMatrix(state, {
      cyBeta,
      clBeta,
      cnBeta,
      cyP,
      clP,
      cnP,
      cyR,
      clR,
      cnR,
    });
    const roots = rootsOf(matrix);
    const motions = motionsOf("sideways", matrix, roots, state.speedMps);
    sideways = {
      motions,
      gust: gustOf("sideways", matrix, roots, motions, state.speedMps),
    };
  }

  let elevatorPoints: ElevatorPoint[] | null = null;
  const { clControl, cmControl } = level.stability;
  if (elevator && clControl !== null && cmControl !== null) {
    const { clAlpha, cmAlpha } = level.stability;
    const wingId = aerodynamics.surfaces.find(({ role }) => role === "wing")?.id;
    const cambered = elevator.camberedIds ?? [wingId];
    const wing = level.strips.filter(({ surfaceId }) =>
      cambered.includes(surfaceId)
    );
    // The section moment acts over each strip's chord squared.
    const sectionMoment =
      (elevator.sectionMoment *
        2 *
        wing.reduce((sum, { chord, width }) => sum + chord ** 2 * width, 0)) /
      (level.referenceAreaM2 * level.referenceMacM);
    const cm = level.stability.cm + sectionMoment;
    const shared = clAlpha * cmControl - cmAlpha * clControl;
    elevatorPoints = Array.from({ length: ELEVATOR_POINTS + 1 }, (_, i) => {
      const speedMps =
        elevator.stallSpeedMps +
        (i / ELEVATOR_POINTS) *
          (elevator.topSpeedMps - elevator.stallSpeedMps);
      const wanted = liftAt(speedMps) - level.cl;
      const incidence = (-clAlpha * cm - cmAlpha * wanted) / shared;
      return {
        speedMps,
        deflectionDeg: (incidence / elevator.effectiveness) * DEGREES,
      };
    });
  }

  return {
    trim: { alphaDeg, cl, cd },
    solution,
    pitchMotions,
    upGust: gustOf("pitch", pitch, pitchRoots, pitchMotions, state.speedMps),
    sideways,
    elevator: elevatorPoints,
  };
}
