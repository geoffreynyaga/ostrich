import { usePlanDimensions } from "./PlanDimensions";
import { controlPlan, type ControlSurface } from "../model/controlSurfaces";
import {
  BODY,
  BOOM_SPACING,
  FIN,
  foreplaneOf,
  ROOT_CHORD,
  SPAN,
  TIP_CHORD,
  type Body,
  type Geometry,
  type Surface,
} from "../model/designFields";
import { toText } from "../model/fields";
import {
  bendsOf,
  bodyCutAt,
  bodyCuts,
  bodyLoop,
  cutRing,
  panelTiltsDeg,
  type Station,
} from "../model/geometry";
import { seatOf, type Point } from "../model/mesh";
import type { BalanceMark } from "./sceneBalance";
import {
  sectionLoop,
  SMOOTH_SECTION,
  surfaceThickness,
} from "../model/section";

const WIDTH = 900;
const HEIGHT = 500;
const OUTLINE_CUTS = 48;
const MARGIN = { side: 112, top: 50, bottom: 24 };

const partsOf = ({ surfaces, wing }: Geometry) =>
  [...surfaces, wing].filter((part) => part !== null);

const tipOf = ({ stations }: Surface) => stations[stations.length - 1];

/** Lowest and highest point of a section from its chord line, over the chord. */
function depthOf(part: Surface, thickness: number): [number, number] {
  const heights = sectionLoop(
    part.airfoil,
    surfaceThickness(part, thickness),
    SMOOTH_SECTION,
    part.incidenceDeg
  ).map(([, z]) => z);
  return [Math.min(...heights), Math.max(...heights)];
}

/** Where each fin stands across the aircraft. */
const finPlaces = ({ pairY }: Surface) => (pairY ? [-pairY, pairY] : [0]);

const riseOf = (part: Surface) => tipOf(part).z;

const finBase = (part: Surface, { body }: Geometry) => seatOf(part, body).base;

/** Corner points of the right side, root leading edge first. */
const rightOutline = ({ stations }: Surface) => [
  ...stations.map(({ x, y }) => ({ x, y })),
  ...stations.map(({ x, y, chord }) => ({ x: x + chord, y })).reverse(),
];

/** Half-width, and the first and last drawn heights, in metres. */
function extent(shape: Geometry, view: "plan" | "front") {
  const { body } = shape;
  const parts = partsOf(shape);
  const half = Math.max(
    ...parts.filter(({ vertical }) => !vertical).map((part) => tipOf(part).y),
    (body?.width ?? 0) / 2
  );
  const downs =
    view === "plan"
      ? parts.flatMap((part) => rightOutline(part).map(({ x }) => x))
      : parts.flatMap((part) =>
          part.vertical
            ? [-(finBase(part, shape) + tipOf(part).y)]
            : part.stations.flatMap((s) => {
                const up = seatOf(part, body).centre + s.z;
                return depthOf(part, shape.thickness ?? 0).map(
                  (height) => -up - height * s.chord
                );
              })
        );
  if (body)
    downs.push(
      ...(view === "plan"
        ? [body.noseX, body.noseX + body.length]
        : bodyCuts(body, OUTLINE_CUTS).flatMap((along) => {
            const { centre, height } = bodyCutAt(body, along);
            return [-centre - height / 2, -centre + height / 2];
          }))
    );
  return { half, first: Math.min(...downs), last: Math.max(...downs) };
}

/** The body from the front: each cross-section, or its widest when smooth. */
function frontLoops(body: Body): [number, number][][] {
  const cuts = body.sections?.map(({ at }) => at * body.length) ?? [
    body.length / 2,
  ];
  return cuts.map((along) => {
    const cut = bodyCutAt(body, along);
    return cutRing(cut, 96).map(([y, z]) => [-cut.centre - z, y]);
  });
}

const CG_RADIUS = 7;
/** Half the length of a limit line, in the units of the drawing. */
const LIMIT_REACH = 26;

/** The balance point from above, with its allowed range and any alert. */
function PlanBalance({
  x,
  y,
  mark,
  down,
}: {
  x: number;
  y: number;
  mark: BalanceMark;
  down: (metres: number) => number;
}) {
  const { forward, aft, alert } = mark;
  const colour = alert ? "#e8452b" : "#14171a";
  const r = CG_RADIUS;
  const limits = [forward, aft].filter((limit) => limit !== null);
  return (
    <g pointerEvents="none">
      {forward !== null && aft !== null && forward < aft ? (
        <rect
          x={x - LIMIT_REACH}
          y={down(forward)}
          width={2 * LIMIT_REACH}
          height={down(aft) - down(forward)}
          fill="#f1f0ec"
        />
      ) : null}
      <path
        d={limits
          .map((at) => `M${x - LIMIT_REACH} ${down(at)}h${2 * LIMIT_REACH}`)
          .join("")}
        stroke="#b7361f"
        strokeWidth="1.6"
        strokeDasharray="5 3"
      />
      <circle
        cx={x}
        cy={y}
        r={r}
        fill="#fff"
        stroke={colour}
        strokeWidth="1.4"
      />
      <path
        d={`M${x} ${y}V${y - r}A${r} ${r} 0 0 1 ${x + r} ${y}ZM${x} ${y}V${
          y + r
        }A${r} ${r} 0 0 1 ${x - r} ${y}Z`}
        fill={colour}
      />
      {alert ? (
        <text
          x={x + LIMIT_REACH + 8}
          y={y + 4}
          fill="#b7361f"
          fontWeight="600"
          stroke="#fdfcfa"
          strokeWidth="4"
          paintOrder="stroke"
        >
          {alert}
        </text>
      ) : null}
    </g>
  );
}

/** A dimensioned plan or front view. `parent` is drawn behind at one scale. */
export function DesignFigure({
  geometry,
  view,
  parent,
  cg,
  balance,
  controls = [],
}: {
  geometry: Geometry;
  view: "plan" | "front";
  /** Drawn on the plan only. */
  controls?: ControlSurface[];
  parent?: Geometry;
  /** Shown from above only. */
  cg?: Point | null;
  balance?: BalanceMark | null;
}) {
  const { wing } = geometry;
  const { dimension, editor, gapMode, position } = usePlanDimensions(geometry);
  if (!wing) return null;
  const tilts = panelTiltsDeg(wing.stations);
  const sizes = [geometry, ...(parent?.wing ? [parent] : [])].map((shape) =>
    extent(shape, view)
  );
  const half = Math.max(...sizes.map((size) => size.half));
  const first = Math.min(...sizes.map((size) => size.first));
  const last = Math.max(...sizes.map((size) => size.last));
  const room =
    HEIGHT -
    MARGIN.top -
    MARGIN.bottom -
    (view === "front" || geometry.booms ? 40 : 0);
  const scale = Math.min(
    (WIDTH / 2 - MARGIN.side) / half,
    last > first ? room / (last - first) : Infinity
  );
  const centre = WIDTH / 2;
  const offset = MARGIN.top + (room - (last - first) * scale) / 2;
  const across = (y: number) => centre + y * scale;
  const down = (x: number) => offset + (x - first) * scale;

  const planOf = (part: Surface) => {
    const [root] = part.stations;
    if (part.vertical)
      return finPlaces(part)
        .map(
          (y) => `M${across(y)} ${down(root.x)}V${down(root.x + root.chord)}`
        )
        .join("");
    const right = rightOutline(part);
    if (part.stations[0].y > 0)
      return [1, -1]
        .map(
          (side) =>
            `M${right
              .map(({ x, y }) => `${across(side * y)} ${down(x)}`)
              .join("L")}Z`
        )
        .join("");
    const left = right.map(({ x, y }) => ({ x, y: -y })).reverse();
    return `M${[...right, ...left]
      .map(({ x, y }) => `${across(y)} ${down(x)}`)
      .join("L")}Z`;
  };
  const frontOf = (part: Surface, shape: Geometry) => {
    const { y } = tipOf(part);
    if (part.vertical) {
      const base = finBase(part, shape);
      return finPlaces(part)
        .map((at) => `M${across(at)} ${down(-base)}V${down(-base - y)}`)
        .join("");
    }
    if (shape.thickness) {
      const { centre: seat } = seatOf(part, shape.body);
      const left = part.stations.map((s) => ({ ...s, y: -s.y })).reverse();
      const apart = part.stations[0].y > 0;
      const outlines = apart
        ? [left, part.stations]
        : [[...left.slice(0, -1), ...part.stations]];
      const [bottom, top] = depthOf(part, shape.thickness);
      const side = (sections: Station[], height: number) =>
        sections.map(
          (s) =>
            across(s.y) +
            "," +
            down(-seat - s.z - height * s.chord)
        );
      return outlines
        .map(
          (at) =>
            "M" +
            [...side(at, top), ...side(at, bottom).reverse()].join("L") +
            "Z"
        )
        .join("");
    }
    const right = part.stations.map((s) => [s.y, down(-s.z)]);
    const left = right.slice(1).map(([out, z]) => [-out, z]);
    return `M${[...left.reverse(), ...right]
      .map(([out, z]) => `${across(out)} ${z}`)
      .join("L")}`;
  };

  const drawing = (shape: Geometry, ghost: boolean) => {
    const { body, booms } = shape;
    const tube = ((booms?.outerMm ?? 0) / 1000) * scale;
    const line = ghost
      ? { stroke: "#a6abb1", strokeDasharray: "5 4", fill: "none" }
      : { stroke: "#14171a", fill: "#fdfcfa" };
    const thick = ghost ? 1 : 2.4;
    return (
      <g strokeWidth={ghost ? 1 : 1.4} strokeLinejoin="round">
        {booms
          ? [-booms.y, booms.y].map((y) =>
              view === "plan" ? (
                <rect
                  key={y}
                  {...line}
                  x={across(y) - tube / 2}
                  y={down(booms.fromX)}
                  width={tube}
                  height={(booms.toX - booms.fromX) * scale}
                />
              ) : (
                <circle
                  key={y}
                  {...line}
                  cx={across(y)}
                  cy={down(-booms.z)}
                  r={tube / 2}
                />
              )
            )
          : null}
        {partsOf(shape).map((part) =>
          view === "plan" ? (
            <path
              key={part.id}
              d={planOf(part)}
              {...line}
              strokeWidth={part.vertical ? thick : undefined}
            />
          ) : (
            <path
              key={part.id}
              d={frontOf(part, shape)}
              {...line}
              fill={part.vertical ? "none" : line.fill}
              strokeWidth={part.vertical ? thick : 1.2}
            />
          )
        )}
        {body ? (
          <path
            d={(view === "plan" ? [bodyLoop(body)] : frontLoops(body))
              .map(
                (loop) =>
                  `M${loop
                    .map(([along, out]) => `${across(out)} ${down(along)}`)
                    .join("L")}Z`
              )
              .join("")}
            {...line}
          />
        ) : null}
      </g>
    );
  };

  const tip = tipOf(wing);
  const left = across(-tip.y);
  const right = across(tip.y);
  const plane = geometry.surfaces.find((part) => !part.vertical);
  const ahead = plane !== undefined && foreplaneOf([plane]) !== undefined;
  const side = ahead ? -1 : 1;
  const { body, booms } = geometry;
  // A tail on two booms is placed by the foot of its fins.
  const placed =
    (booms && geometry.surfaces.find(({ id }) => id === FIN.id)) ?? plane;
  const root = wing.stations[0];
  const edge = across(half);
  const reference = gapMode ? root.chord : 0;
  const tailRoot = plane?.stations[0];
  const overlap =
    tailRoot &&
    !ahead &&
    tailRoot.x < root.chord &&
    tailRoot.x + tailRoot.chord > 0;
  return (
    <>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="group"
        aria-label={`${view === "plan" ? "Plan" : "Front"} view, span ${toText(
          2 * tip.y
        )} m`}
        className="mx-auto block max-h-[72vh] w-full"
        fontSize="13"
      >
        <path
          d={`M${centre} 30V${HEIGHT - 6}`}
          stroke="#c9ccd0"
          strokeDasharray="9 4 2 4"
        />
        {parent?.wing ? drawing(parent, true) : null}
        {drawing(geometry, false)}
        {view === "plan" ? (
          <>
            {overlap && (
              <path
                d={planOf(plane)}
                fill="none"
                stroke="#777e86"
                strokeDasharray="5 4"
                pointerEvents="none"
              />
            )}
            <path
              data-controls=""
              d={[
                ...controlPlan(controls).map(
                  (line) =>
                    `M${line.map(([x, y]) => `${across(y)} ${down(x)}`).join("L")}`
                ),
                ...controls.flatMap(({ on, hinge }) =>
                  on.vertical && hinge
                    ? finPlaces(on).map(
                        (y) => `M${across(y) - 6} ${down(hinge[0][0])}h12`
                      )
                    : []
                ),
              ].join("")}
              fill="none"
              stroke="#14171a"
              pointerEvents="none"
            />
            {dimension(
              SPAN,
              tip.y * 2,
              left,
              right,
              30,
              down(tip.x),
              scale,
              true
            )}
            {dimension(
              ROOT_CHORD,
              wing.stations[0].chord,
              down(0),
              down(wing.stations[0].chord),
              WIDTH - edge - 24,
              centre,
              scale
            )}
            {dimension(
              TIP_CHORD,
              tip.chord,
              down(tip.x),
              down(tip.x + tip.chord),
              edge + 34,
              right,
              scale
            )}
            {body &&
              dimension(
                BODY.length,
                body.length,
                down(body.noseX),
                down(body.noseX + body.length),
                WIDTH - edge - 78,
                centre,
                scale
              )}
            {placed &&
              dimension(
                position,
                (placed.stations[0].x - reference) * side,
                down(reference),
                down(placed.stations[0].x),
                edge + 94,
                centre,
                scale * side
              )}
            {booms &&
              dimension(
                BOOM_SPACING,
                2 * booms.y,
                across(-booms.y),
                across(booms.y),
                HEIGHT - 10,
                down(booms.toX),
                scale,
                true
              )}
            {cg && balance ? (
              <PlanBalance
                x={across(cg[1])}
                y={down(cg[0])}
                mark={balance}
                down={down}
              />
            ) : null}
          </>
        ) : (
          <>
            {body && (
              <>
                {dimension(
                  BODY.width,
                  body.width,
                  across(-body.width / 2),
                  across(body.width / 2),
                  HEIGHT - 10,
                  down(0),
                  scale,
                  true
                )}
                {dimension(
                  BODY.height,
                  body.height,
                  down(-body.height / 2),
                  down(body.height / 2),
                  left - 46,
                  centre,
                  scale
                )}
              </>
            )}
            <path
              d={`M${left} 26H${right}M${left} 20v12M${right} 20v12`}
              stroke="#14171a"
            />
            <text x={centre} y="16" textAnchor="middle" fill="#14171a">
              {toText(2 * tip.y)} m
            </text>
            <text x={right + 8} y={down(-riseOf(wing)) + 4} fill="#5a6068">
              {toText(tilts[tilts.length - 1], 2)}°
            </text>
            {bendsOf(wing.stations).map((bend, index, bends) => (
              <text
                key={bend.y}
                x={across(((bends[index - 1]?.y ?? 0) + bend.y) / 2)}
                y={
                  down(
                    -((bends[index - 1]?.z ?? 0) + bend.z) / 2 -
                      depthOf(wing, geometry.thickness ?? 0)[1] * bend.chord
                  ) - 10
                }
                textAnchor="middle"
                fill="#5a6068"
              >
                {toText(tilts[wing.stations.indexOf(bend) - 1], 2)}°
              </text>
            ))}
          </>
        )}
      </svg>
      {editor}
      {view === "plan" && overlap && (
        <p className="mt-2 text-center text-copy text-accent-dark">
          The tailplane overlaps the wing at the centreline. Set a positive
          clear gap to move it behind the wing.
        </p>
      )}
    </>
  );
}
