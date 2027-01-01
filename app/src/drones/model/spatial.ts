import { removalFindings } from "./access";
import { checkView, viewFindings } from "./cameraView";
import { controlSurfaces } from "./controlSurfaces";
import { eachWing, type Geometry } from "./designFields";
import {
  exposureOf,
  roomOver,
  spansAt,
  type Enclosure,
  type Exposure,
  type Side,
} from "./enclosure";
import { balance, enteredAxes, keyFor, type Part } from "./equipment";
import { isLocked, readNumber, toText } from "./fields";
import { liftsInHover, partsOn } from "./hover";
import { isInternal, ruledClashes, type RuledClash } from "./packaging";
import { COMPASS_GAP_M, nearestTo } from "./resting";
import { readRibs, ribSets } from "./ribs";
import { isWing } from "./section";
import {
  boxGapMm,
  enclosuresFor,
  isMounted,
  spatialContext,
  tubeGapMm,
  type Finding,
  type Measure,
  type SpatialContext,
} from "./spatialContext";
import { SIDE_LIMIT } from "./spatialFields";
import type { Draft } from "./study";
import { MM_PER_M } from "./tube";
import { jointsOf } from "./wingBuild";

export type { Finding, Measure, SpatialContext } from "./spatialContext";

/** Less than anyone can build or measure, so it is not reported. */
const TOUCH_MM = 0.1;
/** Smallest sideways offset shown without a limit to compare it with. */
const SIDE_REVIEW_MM = 1;

const SIDES = Object.keys({
  above: 0,
  below: 0,
  ahead: 0,
  behind: 0,
  left: 0,
  right: 0,
} satisfies Record<Side, number>) as Side[];

/** How far a part stands out and the height it has, as measurements. */
export function exposureMeasures(
  part: Part,
  { outMm, roomMm }: Exposure
): Measure[] {
  if (roomMm === null && !Object.keys(outMm).length)
    return [
      {
        label: "Inside the airframe",
        actual: 0,
        limit: 100,
        bound: "least",
        unit: "%",
      },
    ];
  return [
    ...SIDES.flatMap((side): Measure[] => {
      const mm = outMm[side];
      return mm === undefined
        ? []
        : [
            {
              label: `Stands out ${side}`,
              actual: mm,
              limit: 0,
              bound: "most",
              unit: "mm",
            },
          ];
    }),
    ...(roomMm !== null && roomMm < part.sizeMm![2]
      ? [
          {
            label: "Height there",
            actual: roomMm,
            limit: part.sizeMm![2],
            bound: "least" as const,
            unit: "mm" as const,
          },
        ]
      : []),
  ];
}

const AXES = ["fore and aft", "sideways", "in height"];

/** The shortest move that parts two boxes, as a measurement. */
function overlapMeasure(a: Part, b: Part): Measure {
  const depths = a.point.map(
    (at, i) =>
      (a.sizeMm![i] + b.sizeMm![i]) / 2 - Math.abs(at - b.point[i]) * MM_PER_M
  );
  const axis = depths.indexOf(Math.min(...depths));
  return {
    label: `Overlap ${AXES[axis]}`,
    actual: depths[axis],
    limit: 0,
    bound: "most",
    unit: "mm",
  };
}

function measuresOf(context: SpatialContext, hit: RuledClash): Measure[] {
  const [a, b] = hit.ids.map((id) => context.known.find((p) => p.id === id));
  if (hit.rule === "containment" && a) {
    const exposure = exposureOf(enclosuresFor(context, a), a);
    return exposure ? exposureMeasures(a, exposure) : [];
  }
  if (hit.rule === "overlap" && a && b) return [overlapMeasure(a, b)];
  if (hit.rule === "compass" && a && b)
    return [
      {
        label: "Distance",
        actual: nearestTo(a, [b])!.apart * MM_PER_M,
        limit: COMPASS_GAP_M * MM_PER_M,
        bound: "least",
        unit: "mm",
      },
    ];
  return [];
}

/** Parts that lie between the skins of a wing rather than in a body. */
const inWing = (wing: Enclosure, part: Part) => {
  const [x, y, z] = part.point;
  const [length, , height] = part.sizeMm!.map((mm) => mm / MM_PER_M);
  return [-0.5, -0.25, 0, 0.25, 0.5].some((share) =>
    spansAt([wing], x + share * length, y).some(
      ([low, high]) => z - height / 2 < high && z + height / 2 > low
    )
  );
};

/** Parts a rib or a joint piece has to make room for. */
const fillsWing = (part: Part) => !isMounted(part) && part.seat !== "floor";

/** Parts that pass through a rib, told apart by what the rib carries. */
function ribFindings(context: SpatialContext): Finding[] {
  const { draft, geometry, known, enclosures } = context;
  const reading = readRibs(draft);
  if (reading.status !== "ok") return [];
  const { ribs } = reading;
  const half = ribs.thicknessMm / 2 / MM_PER_M;
  const controls = controlSurfaces(draft, geometry, known);
  return ribSets(draft, geometry, known, ribs, controls).flatMap(
    ({ on, plan }) => {
      const wing = enclosures.find(({ id }) => id === on.id);
      if (!isWing(on) || plan.status !== "ok" || !wing) return [];
      const places = [...plan.places.map((y) => -y), ...plan.places].sort(
        (a, b) => a - b
      );
      const arms = partsOn(on, known).filter(
        (part) => part.kind === "motor" || liftsInHover(part)
      );
      const carriedBy = (rib: number) =>
        arms.find((arm) => {
          const wide = liftsInHover(arm)
            ? (arm.jointMm ?? arm.boomMm ?? 0)
            : arm.sizeMm![1];
          const edge = wide / 2 / MM_PER_M + half;
          return (
            Math.abs(Math.abs(rib - arm.point[1]) - edge) < 1e-6
          );
        });
      return known
        .filter((part) => fillsWing(part) && inWing(wing, part))
        .flatMap((part): Finding[] => {
          const reach = part.sizeMm![1] / 2 / MM_PER_M;
          const y = part.point[1];
          const crossed = places.filter(
            (rib) => Math.abs(rib - y) < reach + half - 1e-6
          );
          if (!crossed.length) return [];
          const arm = crossed.map(carriedBy).find(Boolean);
          const bays = places.slice(1).flatMap((outer, i) => {
            const low = places[i] + half + reach;
            const high = outer - half - reach;
            return low <= high ? [Math.min(high, Math.max(low, y))] : [];
          });
          const to = bays.sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0];
          const key = keyFor(part.id, "y");
          // A part on the centreline is there for balance, so the rib gives way.
          const moves =
            to !== undefined &&
            y !== 0 &&
            part.kind !== "servo" &&
            enteredAxes(part).includes("y") &&
            !isLocked(draft, key);
          const ribsAt = [
            ...new Set(
              crossed.map((rib) => toText(Math.abs(rib) * MM_PER_M, 0))
            ),
          ].join(", ");
          return [
            {
              rule: arm ? "motor-rib" : "rib",
              severity: "review",
              ids: [part.id, ...(arm ? [arm.id] : [])],
              message: arm
                ? `${part.name} crosses a rib that carries ${arm.name}. Keep that rib whole.`
                : `${part.name} crosses ${crossed.length === 1 ? "the rib" : "the ribs"} ${ribsAt} mm from the centreline. ${moves ? "Move it or cut an opening." : "Each needs an opening."}`,
              measures: [
                {
                  label: "Into the rib",
                  actual: Math.max(
                    ...crossed.map(
                      (rib) => (reach + half - Math.abs(rib - y)) * MM_PER_M
                    )
                  ),
                  limit: 0,
                  bound: "most",
                  unit: "mm",
                },
              ],
              ...(moves && {
                move: {
                  label: `Move it ${toText(Math.abs(to - y) * MM_PER_M, 1)} mm ${to > y ? "right" : "left"}`,
                  // Rounded away from the rib, so the written place is clear.
                  changes: {
                    [key]: toText(
                      (to > y ? Math.ceil : Math.floor)(to * MM_PER_M * 10) /
                        10,
                      1
                    ),
                  },
                },
              }),
            },
          ];
        });
    }
  );
}

/** Parts in a joint piece that the joint check does not look at, and booms. */
function jointFindings({
  geometry,
  known,
  enclosures,
  booms,
}: SpatialContext): Finding[] {
  const inJoint = eachWing(geometry).flatMap((view) => {
    const wing = enclosures.find(({ id }) => id === view.wing?.id);
    if (!view.wing || !wing) return [];
    const parts = partsOn(view.wing, known);
    return jointsOf(view, parts)
      .filter(({ fits, span }) => fits && span[1] > span[0])
      .flatMap(({ side, span }) =>
        known
          .filter(
            (part) =>
              fillsWing(part) &&
              part.kind !== "servo" &&
              part.kind !== "esc" &&
              inWing(wing, part)
          )
          .flatMap((part): Finding[] => {
            const reach = part.sizeMm![1] / 2 / MM_PER_M;
            const out = side * part.point[1];
            const into = Math.min(out + reach - span[0], span[1] - out + reach);
            return into * MM_PER_M <= TOUCH_MM
              ? []
              : [
                  {
                    rule: "wing-joint",
                    severity: "problem",
                    ids: [part.id],
                    message: `${part.name} is inside the ${side < 0 ? "left" : "right"} wing joint piece. Move it along the wing.`,
                    measures: [
                      {
                        label: "Into the joint",
                        actual: into * MM_PER_M,
                        limit: 0,
                        bound: "most",
                        unit: "mm",
                      },
                    ],
                  },
                ];
          })
      );
  });
  const onBoom = known
    .filter((part) => !isMounted(part))
    .flatMap((part): Finding[] => {
      const gap = Math.min(...booms.map((boom) => tubeGapMm(part, boom)));
      return gap >= -TOUCH_MM
        ? []
        : [
            {
              rule: "boom",
              severity: "problem",
              ids: [part.id],
              message: `${part.name} is in the way of a boom. Move it clear of the tube.`,
              measures: [
                {
                  label: "Into the boom",
                  actual: -gap,
                  limit: 0,
                  bound: "most",
                  unit: "mm",
                },
              ],
            },
          ];
    });
  return [...inJoint, ...onBoom];
}

/** A load carried outside that is drawn into the skin. */
function buriedFindings(context: SpatialContext): Finding[] {
  const { draft, known, enclosures } = context;
  return known
    .filter((part) => part.group === "Payload" && !isInternal(draft, part))
    .flatMap((part): Finding[] => {
      const [x, y, z] = part.point;
      const [dx, dy, dz] = part.sizeMm!.map((mm) => mm / 2 / MM_PER_M);
      const into = Math.max(
        0,
        ...[-1, -0.5, 0, 0.5, 1].flatMap((u) =>
          [-1, -0.5, 0, 0.5, 1].flatMap((v) =>
            spansAt(enclosures, x + u * dx, y + v * dy).map(
              ([low, high]) =>
                (Math.min(high, z + dz) - Math.max(low, z - dz)) * MM_PER_M
            )
          )
        )
      );
      return into <= SIDE_REVIEW_MM
        ? []
        : [
            {
              rule: "buried",
              severity: "review",
              ids: [part.id],
              message: `${part.name} is carried outside but goes into the skin. Lower it, or carry it inside.`,
              measures: [
                {
                  label: "Into the skin",
                  actual: into,
                  limit: 0,
                  bound: "most",
                  unit: "mm",
                },
              ],
            },
          ];
    });
}

/** Parts that do not touch but are closer than the gap asked for. */
function gapFindings(context: SpatialContext): Finding[] {
  const { draft, known, gapMm } = context;
  if (!gapMm) return [];
  const inside = known.filter((part) => isInternal(draft, part));
  const gap = (actual: number): Measure => ({
    label: "Gap",
    actual,
    limit: gapMm,
    bound: "least",
    unit: "mm",
  });
  return inside.flatMap((part, i) => {
    const close = inside.slice(i + 1).flatMap((other): Finding[] => {
      const stacked = part.shelfOver === other.id || other.shelfOver === part.id;
      const apart = boxGapMm(part, other);
      return stacked || apart === 0 || apart >= gapMm - TOUCH_MM
        ? []
        : [
            {
              rule: "gap",
              severity: "review",
              ids: [part.id, other.id],
              message: `${part.name} is too close to ${other.name}.`,
              measures: [gap(apart)],
            },
          ];
    });
    const [length, width, height] = part.sizeMm!.map((mm) => mm / MM_PER_M);
    const room = roomOver(enclosuresFor(context, part), part.point, [
      length,
      width,
    ]);
    if (!room) return close;
    const [, , z] = part.point;
    const top = (room[1] - z - height / 2) * MM_PER_M;
    const bottom = (z - height / 2 - room[0]) * MM_PER_M;
    // A part on the floor rests on it, so only the top needs the gap.
    const least = part.seat === "floor" ? top : Math.min(top, bottom);
    return least < 0 || least >= gapMm - TOUCH_MM
      ? close
      : [
          ...close,
          {
            rule: "gap",
            severity: "review",
            ids: [part.id],
            message: `${part.name} is too close to the outer surface.`,
            measures: [gap(least)],
          },
        ];
  });
}

/** How far the balance point of each load is off the centreline. */
function sideFindings(draft: Draft, loads: Part[][]): Finding[] {
  const reading = readNumber(draft, SIDE_LIMIT);
  const limit = reading.status === "ok" ? reading.value : null;
  const worst = loads
    .flatMap((parts, i) => {
      const cg = balance(parts);
      return cg
        ? [{ name: i ? "landing" : "launch", mm: cg[1] * MM_PER_M }]
        : [];
    })
    .sort((a, b) => Math.abs(b.mm) - Math.abs(a.mm))[0];
  if (!worst) return [];
  const off = Math.abs(worst.mm);
  if (off < (limit ?? SIDE_REVIEW_MM) + (limit === null ? 0 : 1e-6)) return [];
  return [
    {
      rule: "side-balance",
      severity: limit === null ? "review" : "problem",
      ids: [],
      message: `The balance point at ${worst.name} is ${toText(off, 1)} mm to the ${worst.mm < 0 ? "left" : "right"}.`,
      measures: [
        {
          label: "Off the centreline",
          actual: off,
          limit,
          bound: "most",
          unit: "mm",
        },
      ],
    },
  ];
}

/**
 * Checks added to the clashes: joints, booms, access and the camera view. They
 * say nothing until there is a boom or a person enters what to check.
 */
export const addedProblems = (context: SpatialContext): Finding[] => [
  ...jointFindings(context),
  ...removalFindings(context),
  ...viewFindings(checkView(context)),
];

/**
 * Everything wrong with where the equipment is, problems first. Plain data, so
 * it can go into a report or a file as it is. `loads` are launch and landing
 * once their masses are settled.
 */
export function spatialFindings(
  draft: Draft,
  geometry: Geometry,
  parts: Part[],
  loads: Part[][] = [],
  context = spatialContext(draft, geometry, parts)
): Finding[] {
  const found: Finding[] = [
    ...ruledClashes(draft, geometry, parts).map((hit) => ({
      rule: hit.rule,
      severity: "problem" as const,
      ids: hit.ids,
      message: hit.message,
      measures: measuresOf(context, hit),
    })),
    ...addedProblems(context),
    ...sideFindings(draft, loads),
    ...ribFindings(context),
    ...buriedFindings(context),
    ...gapFindings(context),
  ];
  const known = new Set(parts.map(({ id }) => id));
  return found
    .map((finding) => ({
      ...finding,
      ids: [...new Set(finding.ids)].filter((id) => known.has(id)),
    }))
    .sort((a, b) => Number(b.severity === "problem") - Number(a.severity === "problem"));
}

/** A measurement with its limit, such as "Gap 2.1 mm, at least 5 mm". */
export function measureText({ label, actual, limit, bound, unit }: Measure) {
  const space = unit === "mm" ? " " : "";
  const value = `${label} ${toText(actual, 1)}${space}${unit}`;
  return limit === null || (bound === "most" && limit === 0)
    ? value
    : `${value}, at ${bound} ${toText(limit, 1)}${space}${unit}`;
}

/** A finding in words, with its measurements after it. */
export const findingText = ({ message, measures }: Finding) =>
  measures.length
    ? `${message} ${measures.map(measureText).join(". ")}.`
    : message;
