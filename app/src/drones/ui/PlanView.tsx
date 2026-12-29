import { controlPlan, type ControlSurface } from "../model/controlSurfaces";
import type { Geometry, TailBooms } from "../model/designFields";
import { boomTubes } from "../model/boom";
import type { Part } from "../model/equipment";
import { bodyLoop } from "../model/geometry";
import { outlinesOf } from "../model/mesh";

const PADDING = 1.06;
/** Height of the drawing over its width. */
const PROPORTION = 0.75;

const propRadius = ({ propDiameterMm }: Part) => (propDiameterMm ?? 0) / 2000;

/** Front and back of the drawing in metres, propellers included. */
function lengthwise({ wing, surfaces, body }: Geometry, drives: Part[]) {
  const parts = [wing, ...surfaces].filter((part) => part !== null);
  const xs = parts.flatMap(({ stations }) =>
    stations.flatMap(({ x, chord }) => [x, x + chord])
  );
  if (body) xs.push(body.noseX, body.noseX + body.length);
  drives.forEach((part) => {
    const reach =
      part.kind === "lift" ? propRadius(part) : (part.sizeMm?.[0] ?? 0) / 2000;
    xs.push(part.point[0] - reach, part.point[0] + reach);
  });
  return [Math.min(...xs), Math.max(...xs)];
}

/** Half of the drawing width, in metres, that the aircraft fits inside. */
export function planReach(geometry: Geometry, drives: Part[] = []): number {
  const { wing, surfaces } = geometry;
  const [front, back] = lengthwise(geometry, drives);
  const ys = [wing, ...surfaces]
    .filter((part) => part !== null)
    .filter(({ vertical }) => !vertical)
    .flatMap(({ stations }) => stations.map(({ y }) => y));
  drives.forEach((part) => ys.push(Math.abs(part.point[1]) + propRadius(part)));
  return Math.max(...ys, (back - front) / 2 / PROPORTION, 0) * PADDING;
}

/**
 * The aircraft from above in a drawing of half-width `reach` metres. Give
 * several views the same reach to compare their sizes.
 */
export function PlanView({
  geometry,
  drives = [],
  controls = [],
  reach,
  label,
}: {
  geometry: Geometry;
  controls?: ControlSurface[];
  /** Motors with their propellers, drawn where they are placed. */
  drives?: Part[];
  reach: number;
  label: string;
}) {
  const { wing, surfaces, body } = geometry;
  if (!wing)
    return (
      <div className="flex aspect-[4/3] items-center justify-center text-copy text-ink-muted">
        No dimensions yet
      </div>
    );
  const pairs = surfaces.filter(({ pairY }) => pairY);
  const level = surfaces.filter(({ vertical }) => !vertical);
  const [front, back] = lengthwise(geometry, drives);
  const middle = (front + back) / 2;
  const height = reach * PROPORTION;
  return (
    <svg
      viewBox={`${-reach} ${middle - height} ${2 * reach} ${2 * height}`}
      role="img"
      aria-label={label}
      className="block w-full overflow-visible"
      fill="#fbfaf6"
      stroke="#14171a"
      strokeWidth="1.2"
      strokeLinejoin="round"
    >
      <Booms drives={drives} tail={geometry.booms} />
      {outlinesOf({ ...geometry, surfaces: level })
        .reverse()
        .map((loop) => (
          <path
            key={loop[0].join()}
            vectorEffect="non-scaling-stroke"
            d={`M${loop.map(([x, y]) => `${y} ${x}`).join("L")}Z`}
          />
        ))}
      <path
        vectorEffect="non-scaling-stroke"
        d={pairs
          .flatMap(({ pairY = 0, stations: [{ x, chord }] }) =>
            [-pairY, pairY].map((y) => `M${y} ${x}V${x + chord}`)
          )
          .join("")}
      />
      <path
        data-controls=""
        fill="none"
        vectorEffect="non-scaling-stroke"
        d={controlPlan(controls)
          .map((line) => `M${line.map(([x, y]) => `${y} ${x}`).join("L")}`)
          .join("")}
      />
      {body ? (
        <path
          vectorEffect="non-scaling-stroke"
          d={`M${bodyLoop(body)
            .map(([x, y]) => `${y} ${x}`)
            .join("L")}Z`}
        />
      ) : null}
      {drives.map((part) => (
        <Drive key={part.id} part={part} />
      ))}
    </svg>
  );
}

/** The tubes that carry the lift motors, the tail or both. */
function Booms({ drives, tail }: { drives: Part[]; tail?: TailBooms }) {
  return boomTubes(drives, tail).map(({ from, to, outerMm }) => {
    const width = outerMm / 1000;
    return (
      <rect
        key={from[1]}
        vectorEffect="non-scaling-stroke"
        x={from[1] - width / 2}
        y={from[0]}
        width={width}
        height={to[0] - from[0]}
      />
    );
  });
}

/** A motor from above. A cruise propeller is seen edge on, a lift one as a disc. */
function Drive({ part }: { part: Part }) {
  const [x, y] = part.point;
  const [length, width] = (part.sizeMm ?? [0, 0]).map((mm) => mm / 1000);
  const radius = propRadius(part);
  if (part.kind === "lift")
    return (
      <g data-drive={part.id}>
        <circle
          vectorEffect="non-scaling-stroke"
          cx={y}
          cy={x}
          r={radius}
          fill="none"
        />
        <circle cx={y} cy={x} r={width / 2} fill="#14171a" stroke="none" />
      </g>
    );
  const front = x - length / 2;
  const blades = part.pusher ? x + length / 2 : front;
  return (
    <g data-drive={part.id}>
      <rect
        x={y - width / 2}
        y={front}
        width={width}
        height={length}
        fill="#14171a"
        stroke="none"
      />
      <path
        vectorEffect="non-scaling-stroke"
        d={`M${y - radius} ${blades}H${y + radius}`}
      />
    </g>
  );
}
