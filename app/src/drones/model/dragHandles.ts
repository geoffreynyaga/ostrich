import {
  BOOM_SPACING,
  breaksOf,
  DIHEDRAL,
  extraSurfaces,
  FIN,
  ROOT_CHORD,
  SPAN,
  SWEEP,
  TAILPLANE,
  tailPosition,
  TIP_CHORD,
  WINGLET,
  WINGLET_ID,
  type Geometry,
  type Surface,
} from "./designFields";
import { isLocked, toText, type NumberField } from "./fields";
import type { Station } from "./geometry";
import { seatOf, type Point } from "./mesh";
import type { Draft } from "./study";

type Changes = Record<string, string>;

/** One straight way to drag a handle, and the entry it sets. */
export interface HandleAxis {
  label: string;
  /** The entry as it is now, with its unit. */
  value: string;
  /** Which way is more, along x aft, y out to the right or z up. */
  along: "x" | "y" | "z";
  /** The entries that put the handle this many metres along. */
  to: (metres: number) => Changes;
}

/** A point on the right half of the aircraft that can be dragged. */
export interface DragHandle {
  id: string;
  at: Point;
  axes: HandleAxis[];
}

const DEGREES = Math.PI / 180;
const LEAST_LENGTH_M = 0.01;
/** Steepest angle a drag gives, short of the limit of the entries. */
const MOST_ANGLE = 80;
/** Least room between two breaks, as a percentage of the half-span. */
const BREAK_ROOM = 1;

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/** The points of the wing, the tail and the booms that set an entry each. */
export function dragHandles(draft: Draft, geometry: Geometry): DragHandle[] {
  const axis = (
    field: NumberField,
    along: HandleAxis["along"],
    now: number,
    to: (metres: number) => number,
    decimals: number,
    linked: NumberField[] = []
  ): HandleAxis[] =>
    [field, ...linked].some(({ id }) => isLocked(draft, id))
      ? []
      : [
          {
            label: field.label,
            value: `${toText(now, decimals)}${field.unit === "m" ? " m" : field.unit}`,
            along,
            to: (metres) => {
              const text = toText(to(metres), decimals);
              return Object.fromEntries(
                [field, ...linked].map(({ id }) => [id, text])
              );
            },
          },
        ];
  const length = (
    field: NumberField,
    along: HandleAxis["along"],
    now: number,
    perMetre = 1
  ) =>
    axis(
      field,
      along,
      now,
      (metres) => Math.max(LEAST_LENGTH_M, now + perMetre * metres),
      3
    );
  /** The angle of the straight line from the last station out to this one. */
  const angle = (
    field: NumberField,
    along: "x" | "z",
    inner: Station,
    outer: Station
  ) => {
    const run = outer.y - inner.y;
    const rise = outer[along] - inner[along];
    const at = (metres: number) =>
      clamp(Math.atan2(rise + metres, run) / DEGREES, -MOST_ANGLE, MOST_ANGLE);
    return axis(field, along, at(0), at, 1);
  };

  const wingHandles = ({ stations }: Surface): DragHandle[] => {
    const breaks = breaksOf(draft);
    const chords = [ROOT_CHORD, ...breaks.map((entry) => entry.chord), TIP_CHORD];
    const half = stations[stations.length - 1].y;
    const shareOf = ({ y }: Station) => (100 * y) / half;
    return stations.flatMap((station, index) => {
      const { x, y, z, chord } = station;
      const rear: DragHandle = {
        id: `wing-rear-${index}`,
        at: [x + chord, y, z],
        axes: length(chords[index], "x", chord),
      };
      if (index === 0) return [rear];
      const inner = stations[index - 1];
      const outer = stations[index + 1];
      const panel = breaks[index - 2];
      return [
        {
          id: `wing-front-${index}`,
          at: [x, y, z],
          axes: [
            ...(outer
              ? axis(
                  breaks[index - 1].share,
                  "y",
                  shareOf(station),
                  (metres) =>
                    clamp(
                      shareOf({ ...station, y: y + metres }),
                      shareOf(inner) + BREAK_ROOM,
                      shareOf(outer) - BREAK_ROOM
                    ),
                  1
                )
              : length(SPAN, "y", 2 * y, 2)),
            ...angle(panel?.sweep ?? SWEEP, "x", inner, station),
            ...angle(panel?.dihedral ?? DIHEDRAL, "z", inner, station),
          ],
        },
        rear,
      ];
    });
  };

  const { wing, surfaces, booms, body } = geometry;
  const position = tailPosition(draft);
  const parts = extraSurfaces(draft);
  const finFollows = position === TAILPLANE.position && parts.includes(FIN);
  const moves = (field: NumberField, x: number, side: number) =>
    axis(
      field,
      "x",
      x * side,
      (metres) => (x + metres) * side,
      3,
      field === TAILPLANE.position && finFollows ? [FIN.position] : []
    );

  const tailHandles = (surface: Surface): DragHandle[] => {
    const part = parts.find(({ id }) => id === surface.id);
    if (!part) return [];
    const { base, centre } = seatOf(surface, body);
    const [root, tip] = surface.stations;
    const at = ({ x, y, z }: Station, aft = 0): Point =>
      part.vertical ? [x + aft, 0, base + y] : [x + aft, y, centre + z];
    return [
      ...(part === FIN && finFollows
        ? []
        : [
            {
              id: `${part.id}-position`,
              at: at(root),
              axes: moves(part.position, root.x, part.side),
            },
          ]),
      {
        id: `${part.id}-front`,
        at: at(tip),
        axes: [
          ...(part.vertical
            ? length(part.span, "z", tip.y)
            : length(part.span, "y", 2 * tip.y, 2)),
          ...angle(part.sweep, "x", root, tip),
        ],
      },
      {
        id: `${part.id}-rear`,
        at: at(tip, tip.chord),
        axes: length(part.tip, "x", tip.chord),
      },
    ];
  };

  const wingletHandles = ({ stations, pairY = 0, seatZ = 0 }: Surface) => {
    const [root, tip] = stations;
    return [
      {
        id: "winglet-front",
        at: [tip.x, pairY, seatZ + tip.y] as Point,
        axes: [
          ...length(WINGLET.height, "z", tip.y),
          ...angle(WINGLET.sweep, "x", root, tip),
        ],
      },
    ];
  };

  const boomHandles = (): DragHandle[] => {
    const tail = surfaces.filter(({ id }) => id !== WINGLET_ID).at(-1)
      ?.stations[0];
    if (!booms || !tail) return [];
    return [
      {
        id: "booms",
        at: [booms.toX, booms.y, booms.z],
        axes: [
          ...length(BOOM_SPACING, "y", 2 * booms.y, 2),
          ...moves(position, tail.x, 1),
        ],
      },
    ];
  };

  return [
    ...(wing ? wingHandles(wing) : []),
    ...surfaces.filter(({ id }) => id === WINGLET_ID).flatMap(wingletHandles),
    ...(booms ? boomHandles() : surfaces.flatMap(tailHandles)),
  ].filter(({ axes }) => axes.length > 0);
}
