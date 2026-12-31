import { aileronSpan, boomBands, elevatorReach, spansMeet } from "./aileronSpan";
import {
  AILERON_CHORD_PCT,
  AILERON_INNER_PCT,
  AILERON_MAX_DEFLECTION,
  AILERON_OUTER_PCT,
  ELEVATOR_CHORD_PCT,
  LEAST_SPAN_PCT,
  noRudder,
  numOr,
  RUDDER_CHORD_PCT,
  RUDDER_LOWER_PCT,
  RUDDER_MAX_DEFLECTION,
  RUDDER_UPPER_PCT,
} from "./controlFields";
import {
  FIN_BELOW,
  type Body,
  type Geometry,
  type Surface,
  type TailBooms,
} from "./designFields";
import { drawnSize, type Part } from "./equipment";
import {
  numberOrUsual,
  readNumber,
  toText,
  type NumberField,
} from "./fields";
import { bendsOf, stationAt } from "./geometry";
import { seatOf, sidesOf, type Point } from "./mesh";
import { bodySide } from "./ribs";
import {
  isWing,
  incidenceRise,
  sectionLoop,
  SMOOTH_SECTION,
  surfaceThickness,
} from "./section";
import type { Draft } from "./study";
import { isVee, onBooms } from "./tail";
import { MM_PER_M } from "./tube";
import { sectionAt } from "./vortexLattice";

/** One control surface in neutral. The left half mirrors a wing or level tail. */
export interface ControlSurface {
  id: "aileron" | "elevator" | "rudder";
  label: string;
  /** The surface that carries it. */
  on: Surface;
  /** Inner and outer ends out from the root of `on`, or up the fin, in metres. */
  ends: [number, number];
  /** Distance of each end from the aircraft centreline. Heights for a rudder. */
  fromCentrelineMm: [number, number];
  /** Distance of each end from the side of the body, or from its top. */
  fromBodyMm: [number, number];
  /** Share of the chord that moves. At 100% the whole surface does. */
  chordPct: number;
  /** Chord at the inner and the outer end. */
  chordMm: [number, number];
  /** The hinge line from the inner to the outer end. Null when all of it moves. */
  hinge: [Point, Point] | null;
  /** By the way it turns: up and down, or left and right. */
  maxDeflectionDeg: Record<string, number>;
  /** What no entry settles, with where its value comes from. */
  estimated: Record<string, string>;
}

/** Elevator travel, Sadraey, Aircraft Design, Table 12.3, p. 637. */
const ELEVATOR_TRAVEL = { up: 25, down: 20 };
const ELEVATOR_BASIS = "Sadraey, Aircraft Design, Table 12.3, p. 637";

/** How far out a level surface comes out of the body or starts, in metres. */
const coveredTo = (on: Surface, body: Body | null) =>
  on.vertical || !body || on.seatZ !== undefined
    ? on.stations[0].y
    : bodySide(body, on.stations[0]);

function surfaceOn(
  on: Surface,
  body: Body | null,
  ends: [number, number],
  chordPct: number
) {
  const { base, centre } = seatOf(on, body);
  const share = 1 - chordPct / 100;
  const inset = coveredTo(on, body);
  const raise = on.vertical ? base - centre : 0;
  const at = (y: number): Point => {
    const { x, chord, z } = stationAt(on.stations, y);
    const aft = x + share * chord;
    const rise = incidenceRise(on.incidenceDeg ?? 0, share) * chord;
    return on.vertical
      ? [aft, on.pairY ?? 0, base + y]
      : [aft, y, centre + z + rise];
  };
  const inMm = (measure: (y: number) => number) =>
    ends.map((y) => measure(y) * MM_PER_M) as [number, number];
  return {
    on,
    ends,
    fromCentrelineMm: inMm((y) => raise + y),
    fromBodyMm: inMm((y) => y - inset),
    chordPct,
    chordMm: inMm((y) => (sectionAt(on, y).chord * chordPct) / 100),
    hinge: chordPct < 100 ? (ends.map(at) as [Point, Point]) : null,
  };
}

/**
 * Where every control surface is, how large it is and how far it turns. The
 * drawings, the ribs and the exported file all read this. A blank entry takes
 * its usual value and is named in `estimated`. The booms among `parts`
 * move a blank aileron end.
 */
export function controlSurfaces(
  draft: Draft,
  { wing, body, surfaces, booms }: Geometry,
  parts: Part[]
): ControlSurface[] {
  const blanks = (named: Record<string, NumberField>) =>
    Object.fromEntries(
      Object.entries(named)
        .filter(([, field]) => readNumber(draft, field).status !== "ok")
        .map(([key, field]) => [key, field.cite ?? ""])
    );
  const tail = surfaces.find(({ vertical }) => !vertical);
  const fin = surfaces.find(({ vertical }) => vertical);
  const found: ControlSurface[] = [];

  if (wing) {
    const half = wing.stations[wing.stations.length - 1].y;
    const side = body ? bodySide(body, wing.stations[0]) : 0;
    const [inner, outer] = aileronSpan(
      draft,
      { wing, body, booms },
      parts
    );
    const travel = numberOrUsual(draft, AILERON_MAX_DEFLECTION);
    found.push({
      id: "aileron",
      label: tail ? "Aileron" : "Elevon",
      ...surfaceOn(
        wing,
        body,
        [Math.max(side, (inner / 100) * half), (outer / 100) * half],
        numberOrUsual(draft, AILERON_CHORD_PCT)
      ),
      maxDeflectionDeg: { up: travel, down: travel },
      estimated: blanks({
        inner: AILERON_INNER_PCT,
        outer: AILERON_OUTER_PCT,
        chord: AILERON_CHORD_PCT,
        maxDeflection: AILERON_MAX_DEFLECTION,
      }),
    });
  }
  if (tail) {
    found.push({
      id: "elevator",
      label: isVee(draft) ? "Ruddervator" : "Elevator",
      ...surfaceOn(
        tail,
        body,
        [
          coveredTo(tail, body),
          tail.stations[tail.stations.length - 1].y *
            elevatorReach(draft, tail, parts),
        ],
        numberOrUsual(draft, ELEVATOR_CHORD_PCT)
      ),
      maxDeflectionDeg: ELEVATOR_TRAVEL,
      estimated: {
        ...blanks({ chord: ELEVATOR_CHORD_PCT }),
        span: isWing(tail)
          ? "From the body to the lift booms, or to the tip without them"
          : "The full span outside the body. Keane et al., section 13.6.2",
        maxDeflection: ELEVATOR_BASIS,
      },
    });
  }
  if (fin && !noRudder(draft)) {
    const height = fin.stations[fin.stations.length - 1].y;
    // A whole rudder would turn into a boom that ends at the fin.
    const boomPct = onBooms(draft) ? numOr(draft, FIN_BELOW, 0) : 0;
    const lower = numOr(
      draft,
      RUDDER_LOWER_PCT,
      Math.min(boomPct, 100 - LEAST_SPAN_PCT)
    );
    const upper = Math.max(
      lower + LEAST_SPAN_PCT,
      numOr(draft, RUDDER_UPPER_PCT, 100)
    );
    const travel = numOr(draft, RUDDER_MAX_DEFLECTION, 30);
    found.push({
      id: "rudder",
      label: "Rudder",
      ...surfaceOn(
        fin,
        body,
        [(lower / 100) * height, (upper / 100) * height],
        numberOrUsual(draft, RUDDER_CHORD_PCT)
      ),
      maxDeflectionDeg: { left: travel, right: travel },
      estimated: blanks({
        lower: RUDDER_LOWER_PCT,
        upper: RUDDER_UPPER_PCT,
        chord: RUDDER_CHORD_PCT,
        maxDeflection: RUDDER_MAX_DEFLECTION,
      }),
    });
  }
  return found;
}

/** How far a drawn line stands off the skin, so that it is not hidden by it. */
const CLEAR_M = 0.0004;
const STEPS = 8;

/** Heights of the upper and lower skin at a share of the chord, over the chord. */
function skinsAt(loop: [number, number][], share: number): [number, number] {
  const tail = loop.findIndex(([along]) => along === 1);
  const upper = loop.slice(0, tail + 1);
  const lower = [loop[0], ...loop.slice(tail).reverse()];
  return [upper, lower].map((side) => {
    const next = Math.max(
      1,
      side.findIndex(([along]) => along >= share)
    );
    const [[x0, z0], [x1, z1]] = [side[next - 1], side[next]];
    return z0 + ((share - x0) / (x1 - x0)) * (z1 - z0);
  }) as [number, number];
}

/** The hinge and both ends of each control surface, as lines over the skin. */
export function controlLines(
  controls: ControlSurface[],
  thickness: number,
  body: Body | null
): Point[][] {
  const steps = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
  return controls.flatMap(({ on, ends: [inner, outer], hinge }) => {
    if (!hinge) return [];
    const loop = sectionLoop(
      on.airfoil,
      surfaceThickness(on, thickness),
      SMOOTH_SECTION,
      on.incidenceDeg
    );
    const { base, centre } = seatOf(on, body);
    const [from, to] = hinge.map(([x]) => x);
    const hingeAt = (y: number) =>
      from + ((y - inner) / (outer - inner)) * (to - from);
    const end = (y: number) => {
      const { x, chord } = sectionAt(on, y);
      const start = hingeAt(y);
      return steps.map((n) => [y, start + n * (x + chord - start)]);
    };
    const path = [
      ...end(inner).reverse(),
      ...steps.slice(1, -1).map((n) => {
        const y = inner + n * (outer - inner);
        return [y, hingeAt(y)];
      }),
      ...end(outer),
    ];
    return sidesOf(on).flatMap((side) =>
      [0, 1].map((skin) =>
        path.map(([y, aft]): Point => {
          const { x, chord, z } = stationAt(on.stations, y);
          const share = Math.min(1, (aft - x) / chord);
          const off =
            skinsAt(loop, share)[skin] * chord + (skin ? -CLEAR_M : CLEAR_M);
          return on.vertical
            ? [aft, side * (on.pairY ?? 0) + off, base + y]
            : [aft, side * y, centre + z + off];
        })
      )
    );
  });
}

/** Ailerons and elevators from above, as aft and right in metres. */
export const controlPlan = (controls: ControlSurface[]): [number, number][][] =>
  controls.flatMap(({ on, ends, hinge }) => {
    if (!hinge || on.vertical) return [];
    const [inner, outer] = ends.map((y): [number, number] => {
      const { x, chord } = sectionAt(on, y);
      return [x + chord, y];
    });
    const right = [
      inner,
      ...hinge.map(([x, y]): [number, number] => [x, y]),
      outer,
    ];
    return [right, right.map(([x, y]): [number, number] => [x, -y])];
  });

/** The booms that cross the aileron or elevon, as one message. */
export function boomsOnAileron(
  controls: ControlSurface[],
  parts: Part[],
  booms?: TailBooms
) {
  const aileron = controls.find(({ id }) => id === "aileron");
  if (!aileron) return null;
  const crossing = boomBands(parts, booms).filter(({ span }) =>
    spansMeet(aileron.ends, span)
  );
  if (!crossing.length) return null;
  const name = aileron.label.toLowerCase();
  return {
    ids: crossing.flatMap(({ ids }) => ids),
    message: `The ${booms ? "" : "lift "}booms cross the ${name}s. Move the ends of the ${name}s or the ${booms ? "booms" : "lift motors"}.`,
  };
}

/** An aileron across a change of dihedral, which no straight hinge can follow. */
export function bendOnAileron(controls: ControlSurface[]): string | null {
  const aileron = controls.find(({ id }) => id === "aileron");
  if (!aileron) return null;
  const [inner, outer] = aileron.ends;
  const bend = bendsOf(aileron.on.stations).find(
    ({ y }) => y > inner + 1e-9 && y < outer - 1e-9
  );
  if (!bend) return null;
  const name = aileron.label.toLowerCase();
  return `The dihedral changes ${toText(bend.y * MM_PER_M, 0)} mm from the centreline, inside the ${name}s, and a hinge has to be straight. Move the ends of the ${name}s or the wing break.`;
}

/**
 * Servos whose box, as drawn, reaches behind the hinge line of the aileron or
 * elevon it drives.
 */
export function servosOnHinge(controls: ControlSurface[], parts: Part[]) {
  const aileron = controls.find(({ id }) => id === "aileron");
  if (!aileron?.hinge) return [];
  const { ends, hinge, label } = aileron;
  const [inner, outer] = hinge;
  const found = parts.flatMap((part) => {
    const size = drawnSize(part);
    if (part.kind !== "servo" || part.invalid || !size) return [];
    const [x, y] = part.point;
    const halfWidth = size[1] / 2 / MM_PER_M;
    const reach = [Math.abs(y) - halfWidth, Math.abs(y) + halfWidth];
    if (reach[1] <= ends[0] || reach[0] >= ends[1]) return [];
    const hingeX = Math.min(
      ...reach.map((at) => {
        const within = Math.min(ends[1], Math.max(ends[0], at));
        const share = (within - ends[0]) / (ends[1] - ends[0]);
        return inner[0] + share * (outer[0] - inner[0]);
      })
    );
    const overMm = x * MM_PER_M + size[0] / 2 - hingeX * MM_PER_M;
    if (overMm <= 0) return [];
    return [{ id: part.id, name: part.name, overMm, over: toText(overMm, 1) }];
  });
  const surface = label.toLowerCase();
  return [...new Set(found.map(({ over }) => over))].map((over) => {
    const servos = found.filter((servo) => servo.over === over);
    const names = new Intl.ListFormat("en-GB").format(
      servos.map(({ name }, i) => (i ? name.toLowerCase() : name))
    );
    const [reach, them] = servos.length === 1 ? ["reaches", "it"] : ["reach", "them"];
    return {
      ids: servos.map(({ id }) => id),
      overMm: servos[0].overMm,
      message: `${names} ${reach} ${over} mm behind the ${surface} hinge line. Move ${them} forward, or make the ${surface} chord smaller.`,
    };
  });
}
