import type { ControlSurface } from "./controlSurfaces";
import { controlLines } from "./controlSurfaces";
import type { Geometry } from "./designFields";
import type { Part } from "./equipment";
import { toText } from "./fields";
import { plateFaces, studsOf } from "./landingGear";
import {
  dot,
  normalOf,
  partFaces,
  type Detail,
  type Face,
  type Point,
} from "./mesh";
import { pointMass } from "./packaging";
import { discsOf } from "./propellerClearance";
import { stationAt } from "./geometry";

/** Across and down on the sheet, in mm of the aircraft. */
type Flat = [number, number];

interface Projection {
  id: "front" | "top" | "right";
  title: string;
  /** Towards the viewer. */
  towards: Point;
  flat: (point: Point) => Flat;
}

const PROJECTIONS: Record<Projection["id"], Projection> = {
  front: {
    id: "front",
    title: "Front",
    towards: [-1, 0, 0],
    flat: ([, y, z]) => [-y * 1000, -z * 1000],
  },
  top: {
    id: "top",
    title: "Top",
    towards: [0, 0, 1],
    flat: ([x, y]) => [y * 1000, x * 1000],
  },
  right: {
    id: "right",
    title: "Right side",
    towards: [0, 1, 0],
    flat: ([x, , z]) => [-x * 1000, -z * 1000],
  },
};

const DETAIL: Detail = { section: 14, span: 16, ring: 32, lengthwise: 36 };
const ROUND = 24;
const INK = "#14171A";
const BLUE = "#3662E3";
const SHELL = [214, 214, 208];
const PART = [88, 96, 104];
const CONTROL = "#E8833A";

const SHEET_WIDTH = 1600;
const MARGIN = 40;
/** Room for dimension lines on each side of a view. */
const ROOM = 96;
const TITLE = 34;
const KEY_WIDTH = 320;
/** Longest name that fits over the key. */
const NAME_LENGTH = 28;

const n = (value: number) => toText(value, 2);
const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** A cylinder along an axis of the aircraft, in metres. */
function cylinder(
  centre: Point,
  axis: 0 | 2,
  lengthM: number,
  radiusM: number
): Face[] {
  const [u, v] = axis === 0 ? [1, 2] : [0, 1];
  const ring = (end: -1 | 1) =>
    Array.from({ length: ROUND }, (_, i): Point => {
      const turn = (2 * Math.PI * i) / ROUND;
      const at: Point = [...centre];
      at[axis] += (end * lengthM) / 2;
      at[u] += radiusM * Math.cos(turn);
      at[v] += radiusM * Math.sin(turn);
      return at;
    });
  const [near, far] = [ring(-1), ring(1)];
  return [
    [...near].reverse(),
    far,
    ...near.map((a, i): Face => {
      const j = (i + 1) % ROUND;
      return [a, near[j], far[j], far[i]];
    }),
  ];
}

function box([x, y, z]: Point, sizeMm: Point): Face[] {
  const [l, w, h] = sizeMm.map((mm) => mm / 2000);
  const corner = (i: number, j: number, k: number): Point => [
    x + i * l,
    y + j * w,
    z + k * h,
  ];
  const ring: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  return [
    ring.map(([i, j]) => corner(i, j, 1)),
    ring.map(([i, j]) => corner(i, j, -1)).reverse(),
    ...ring.map(([i, j], at) => {
      const [p, q] = ring[(at + 1) % 4];
      return [corner(i, j, -1), corner(p, q, -1), corner(p, q, 1), corner(i, j, 1)];
    }),
  ];
}

/** The outside of a part with a settled size. Others are left off the sheet. */
export function solidOf(part: Part): Face[] {
  if (part.gear) {
    const faces = part.gear.plate
      ? plateFaces(part.gear).flatMap((face) => [face, [...face].reverse()])
      : studsOf(part.gear).flatMap(({ from, to, outerMm }) =>
          cylinder(
            from.map((at, i) => (at + to[i]) / 2) as Point,
            2,
            Math.abs(to[2] - from[2]),
            outerMm / 2000
          )
        );
    return faces.map((face) =>
      face.map((at) => at.map((v, i) => v + part.point[i]) as Point)
    );
  }
  if (!part.sizeMm || pointMass(part)) return [];
  const [length, width, height] = part.sizeMm;
  if (part.kind === "motor" && !part.engineId)
    return cylinder(part.point, 0, length / 1000, Math.min(width, height) / 2000);
  if (part.kind === "lift")
    return cylinder(part.point, 2, height / 1000, Math.min(length, width) / 2000);
  return box(part.point, part.sizeMm);
}

/** A round tube that runs fore and aft. */
function tubeFaces({ from, to, outerMm }: SheetTube): Face[] {
  const length = Math.hypot(...to.map((v, i) => v - from[i]));
  const middle = from.map((v, i) => (v + to[i]) / 2) as Point;
  return cylinder(middle, 0, length, outerMm / 2000);
}

export interface SheetTube {
  from: Point;
  to: Point;
  outerMm: number;
}

export interface SheetInput {
  name: string;
  geometry: Geometry;
  parts: Part[];
  controls: ControlSurface[];
  /** Booms that run fore and aft outside the airframe. */
  booms: SheetTube[];
  cg: Point | null;
}

interface Extent {
  lo: Flat;
  hi: Flat;
}

const extentOf = (points: Flat[]): Extent => ({
  lo: [0, 1].map((i) => points.reduce((m, p) => Math.min(m, p[i]), Infinity)) as Flat,
  hi: [0, 1].map((i) => points.reduce((m, p) => Math.max(m, p[i]), -Infinity)) as Flat,
});

/** The longest of 1, 2 and 5 times a power of ten that is no more than `most`. */
function roundLength(most: number): number {
  const ten = 10 ** Math.floor(Math.log10(most));
  return ([5, 2, 1].find((step) => step * ten <= most) ?? 1) * ten;
}

/** Front, top and right views at one scale, with dimensions in mm, as SVG. */
export function threeView(input: SheetInput) {
  const { name, geometry, controls, booms, cg } = input;
  const { wing, body, thickness } = geometry;
  if (!wing || thickness === null)
    throw Error("Complete the wing before drawing it.");
  const parts = input.parts.filter(
    ({ invalid, provisional }) => !invalid && !provisional
  );
  const shell = partFaces(geometry, thickness, DETAIL);
  const solids = [
    ...shell.map(({ faces }) => ({ faces, color: SHELL })),
    ...parts.map((part) => ({ faces: solidOf(part), color: PART })),
    ...booms.map((boom) => ({ faces: tubeFaces(boom), color: PART })),
  ];
  const discs = parts.flatMap((part) =>
    discsOf(part).map((disc) => ({
      ...disc,
      lift: disc.axis === 2,
      shaft: disc.centre.map((v, i) =>
        i === disc.axis ? disc.level : v
      ) as Point,
    }))
  );
  const rim = ({ axis, shaft, radius }: (typeof discs)[number]) =>
    Array.from({ length: 48 }, (_, i): Point => {
      const turn = (2 * Math.PI * i) / 48;
      const at: Point = [...shaft];
      const [u, v] = axis === 0 ? [1, 2] : [0, 1];
      at[u] += radius * Math.cos(turn);
      at[v] += radius * Math.sin(turn);
      return at;
    });
  const solidPoints = solids.flatMap(({ faces }) => faces.flat());
  const everything = [...solidPoints, ...discs.flatMap(rim), [0, 0, 0] as Point];
  const extents = Object.fromEntries(
    Object.values(PROJECTIONS).map(({ id, flat }) => [
      id,
      extentOf(everything.map(flat)),
    ])
  ) as Record<Projection["id"], Extent>;
  const size = (id: Projection["id"], axis: 0 | 1) =>
    extents[id].hi[axis] - extents[id].lo[axis];

  // The side view stands beside the top view, so the two share the width.
  const room = SHEET_WIDTH - 2 * MARGIN - 4 * ROOM;
  const scale = Math.min(
    room / (size("top", 0) + size("right", 0)),
    (SHEET_WIDTH - 2 * MARGIN - 2 * ROOM - KEY_WIDTH) / size("front", 0)
  );
  const frontTop = MARGIN + TITLE + ROOM;
  const topTop = frontTop + size("front", 1) * scale + ROOM + TITLE + ROOM;
  const lower = Math.max(size("top", 1), size("right", 1)) * scale;
  const sheetHeight = Math.ceil(topTop + lower + ROOM + MARGIN);
  const rightLeft = MARGIN + ROOM + size("top", 0) * scale + 2 * ROOM;
  const corners: Record<Projection["id"], Flat> = {
    front: [MARGIN + ROOM, frontTop],
    top: [MARGIN + ROOM, topTop],
    right: [rightLeft, topTop],
  };
  const place =
    (id: Projection["id"]) =>
    (point: Point): Flat => {
      const [across, down] = PROJECTIONS[id].flat(point);
      const { lo } = extents[id];
      return [
        corners[id][0] + (across - lo[0]) * scale,
        corners[id][1] + (down - lo[1]) * scale,
      ];
    };
  const path = (points: Flat[], close = true) =>
    `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}${close ? "Z" : ""}`;

  const out: string[] = [];
  const text = (
    [x, y]: Flat,
    value: string,
    { anchor = "middle", turn = false, extra = "" } = {}
  ) =>
    out.push(
      `<text x="${n(x)}" y="${n(y)}" text-anchor="${anchor}"${
        turn ? ` transform="rotate(-90 ${n(x)} ${n(y)})"` : ""
      } ${extra}>${escape(value)}</text>`
    );
  /** Labels keep a margin of the sheet colour, so lines may pass under them. */
  const halo = 'paint-order="stroke" stroke="#F1F0EC" stroke-width="6" stroke-linejoin="round"';
  /** A level dimension at height `y`, with lines down or up from each end. */
  const across = (a: Flat, b: Flat, y: number, label: string) => {
    const [from, to] = a[0] < b[0] ? [a, b] : [b, a];
    const witness = [from, to]
      .map(([x, at]) => `M${n(x)} ${n(at)}V${n(y + Math.sign(y - at) * 6)}`)
      .join("");
    out.push(
      `<path class="witness" d="${witness}"/>`,
      `<path class="measure" d="M${n(from[0])} ${n(y)}H${n(to[0])}"/>`
    );
    text([(from[0] + to[0]) / 2, y - 7], label, { extra: halo });
  };
  /** An upright dimension at `x`. */
  const upright = (a: Flat, b: Flat, x: number, label: string) => {
    const [from, to] = a[1] < b[1] ? [a, b] : [b, a];
    const witness = [from, to]
      .map(([at, y]) => `M${n(at)} ${n(y)}H${n(x + Math.sign(x - at) * 6)}`)
      .join("");
    out.push(
      `<path class="witness" d="${witness}"/>`,
      `<path class="measure" d="M${n(x)} ${n(from[1])}V${n(to[1])}"/>`
    );
    text([x - 7, (from[1] + to[1]) / 2], label, { turn: true, extra: halo });
  };
  const mm = (metres: number) => `${toText(metres * 1000, 1)} mm`;

  const light = (() => {
    const at: Point = [-0.45, 0.4, 0.8];
    const length = Math.hypot(...at);
    return at.map((v) => v / length) as Point;
  })();
  const hinges = controlLines(controls, thickness, body);

  for (const { id, title, towards } of Object.values(PROJECTIONS)) {
    const at = place(id);
    const [left, top] = corners[id];
    out.push(`<g data-view="${id}">`);
    text([id === "right" ? left : MARGIN, top - ROOM - 10], title, {
      anchor: "start",
      extra: 'font-size="24" font-weight="600"',
    });
    const drawn = solids
      .flatMap(({ faces, color }) =>
        faces.flatMap((face) => {
          const normal = normalOf(face);
          const length = Math.hypot(...normal);
          if (!length || dot(normal, towards) / length < 1e-3) return [];
          const lit = 0.78 + 0.26 * (dot(normal, light) / length);
          const fill = `rgb(${color
            .map((c) => Math.min(255, Math.round(c * lit)))
            .join()})`;
          const depth =
            face.reduce((sum, point) => sum + dot(point, towards), 0) /
            face.length;
          return [{ d: path(face.map(at)), fill, depth }];
        })
      )
      .sort((a, b) => a.depth - b.depth);
    // Each face is ringed in its own colour, or the sheet shows at the seams.
    out.push(
      '<g stroke-width=".8" stroke-linejoin="round">',
      ...drawn.map(
        ({ d, fill }) => `<path fill="${fill}" stroke="${fill}" d="${d}"/>`
      ),
      "</g>"
    );
    if (id === "top")
      for (const line of hinges) {
        const [first] = line;
        const upper = hinges.indexOf(line) % 2 === 0;
        if (upper && Math.abs(first[1]) > 0)
          out.push(
            `<path data-control="" fill="${CONTROL}" fill-opacity=".8" stroke="${INK}" stroke-width=".8" d="${path(line.map(at))}"/>`
          );
      }
    for (const disc of discs)
      out.push(
        `<path data-disc="" fill="${BLUE}" fill-opacity=".12" stroke="${BLUE}" stroke-width="1.4" d="${path(rim(disc).map(at))}"/>`
      );
    if (cg) {
      const [x, y] = at(cg);
      out.push(
        `<g data-cg=""><circle cx="${n(x)}" cy="${n(y)}" r="7" fill="#fff" stroke="${INK}"/><path fill="${INK}" d="M${n(x)} ${n(y)}v-7a7 7 0 0 1 7 7zM${n(x)} ${n(y)}v7a7 7 0 0 1 -7 -7z"/></g>`
      );
    }
    out.push("</g>");
  }

  const tip = wing.stations[wing.stations.length - 1];
  const root = stationAt(wing.stations, 0);
  const airframe = solidPoints;
  const least = (axis: number) =>
    airframe.reduce((m, p) => (p[axis] < m[axis] ? p : m));
  const most = (axis: number) =>
    airframe.reduce((m, p) => (p[axis] > m[axis] ? p : m));
  const [fore, aft] = [least(0), most(0)];
  const [low, high] = [least(2), most(2)];
  const [portTip, starTip] = [least(1), most(1)];
  const cruise = discs.filter(({ lift }) => !lift);
  const outer = [...cruise].sort((a, b) => b.shaft[1] - a.shaft[1])[0];
  const pair = outer && cruise.find(({ shaft }) => Math.abs(shaft[1] + outer.shaft[1]) < 1e-3 && shaft !== outer.shaft);

  const front = place("front");
  const frontBottom = corners.front[1] + size("front", 1) * scale;
  const overall = starTip[1] - portTip[1];
  if (overall > 2 * tip.y + 1e-3)
    across(
      front(portTip),
      front(starTip),
      frontBottom + 62,
      `Width ${mm(overall)}`
    );
  upright(
    front([0, high[1], high[2]]),
    front([0, low[1], low[2]]),
    corners.front[0] - 50,
    `Height ${mm(high[2] - low[2])}`
  );
  if (outer) {
    const { shaft, radius } = outer;
    const edges = [-radius, radius].map((side) =>
      front([shaft[0], shaft[1] + side, shaft[2]])
    );
    across(edges[0], edges[1], corners.front[1] - 24, `Propeller ${mm(2 * radius)}`);
    const beside = body ? body.width / 2 : null;
    const gap = beside === null ? 0 : shaft[1] - radius - beside;
    if (beside !== null && shaft[1] > 0)
      across(
        front([0, beside, 0]),
        front([0, shaft[1] - radius, shaft[2]]),
        frontBottom + 24,
        gap < 0 ? `Overlap ${mm(-gap)}` : `Gap ${mm(gap)}`
      );
  }
  if (body) {
    const middle = -body.width / 2;
    const cut = airframeHeight(shell, "body");
    if (cut)
      upright(
        front([0, middle, cut[1]]),
        front([0, middle, cut[0]]),
        front([0, middle, 0])[0] + 34,
        `Body ${mm(cut[1] - cut[0])}`
      );
  }

  const plan = place("top");
  const topBottom = corners.top[1] + size("top", 1) * scale;
  const planLeft = corners.top[0];
  const planRight = corners.top[0] + size("top", 0) * scale;
  const [datumX, datumY] = plan([0, 0, 0]);
  out.push(
    `<path data-datum="" stroke="${BLUE}" stroke-dasharray="7 5" d="M${n(planLeft - 14)} ${n(datumY)}H${n(planRight + 62)}"/>`
  );
  text([planRight + 68, datumY + 6], "Datum", {
    anchor: "start",
    extra: `fill="${BLUE}" ${halo}`,
  });
  upright(
    plan([fore[0], fore[1], 0]),
    plan([aft[0], aft[1], 0]),
    planLeft - 62,
    `Length ${mm(aft[0] - fore[0])}`
  );
  if (cg) upright([datumX, datumY], plan(cg), planLeft - 26, `CG ${mm(cg[0])}`);
  upright(
    plan([tip.x, tip.y, 0]),
    plan([tip.x + tip.chord, tip.y, 0]),
    planRight + 44,
    `Tip ${mm(tip.chord)}`
  );
  upright(
    plan([root.x, 0, 0]),
    plan([root.x + root.chord, 0, 0]),
    plan([0, Math.min(tip.y * 0.16, (body?.width ?? 0) / 2 + 0.06), 0])[0] + 24,
    `Root ${mm(root.chord)}`
  );
  if (outer && outer.shaft[1] > 0)
    across(
      pair ? plan(pair.shaft) : [datumX, datumY],
      plan(outer.shaft),
      corners.top[1] - 34,
      pair
        ? `Between propeller centres ${mm(outer.shaft[1] - pair.shaft[1])}`
        : `Propeller centre ${mm(outer.shaft[1])}`
    );
  across(
    plan([tip.x + tip.chord, -tip.y, 0]),
    plan([tip.x + tip.chord, tip.y, 0]),
    topBottom + 50,
    `Span ${mm(2 * tip.y)}`
  );

  const side = place("right");
  const sideBottom = corners.right[1] + size("right", 1) * scale;
  across(
    side(aft),
    side(fore),
    sideBottom + 62,
    `Length ${mm(aft[0] - fore[0])}`
  );
  const [datumSide] = side([0, 0, 0]);
  out.push(
    `<path data-datum="" stroke="${BLUE}" stroke-dasharray="7 5" d="M${n(datumSide)} ${n(corners.right[1] - 20)}V${n(sideBottom + 14)}"/>`
  );
  if (cg)
    across(
      side(cg),
      side([0, 0, 0]),
      corners.right[1] - 30,
      `CG ${mm(cg[0])}`
    );
  const gear = parts.filter((part) => part.gear);
  if (gear.length > 1) {
    const feet = gear.map(({ point }) => point).sort((a, b) => a[0] - b[0]);
    across(
      side([feet[0][0], 0, low[2]]),
      side([feet[feet.length - 1][0], 0, low[2]]),
      sideBottom + 28,
      `Landing gear ${mm(feet[feet.length - 1][0] - feet[0][0])}`
    );
  }

  const keyX = SHEET_WIDTH - MARGIN - KEY_WIDTH;
  const bar = roundLength(KEY_WIDTH / scale);
  let row = MARGIN + 20;
  const line = (value: string, mark = "") => {
    out.push(mark);
    text([keyX + (mark ? 24 : 0), row], value, { anchor: "start" });
    row += 29;
  };
  const short =
    name.length > NAME_LENGTH ? `${name.slice(0, NAME_LENGTH - 1)}…` : name;
  text([keyX, row], short, {
    anchor: "start",
    extra: 'font-size="22" font-weight="600"',
  });
  row += 32;
  line("All three views at the same scale");
  out.push(
    `<path data-scale-bar="" stroke="${INK}" stroke-width="4" d="M${keyX} ${row}h${n(bar * scale)}"/>`
  );
  row += 24;
  line(`${toText(bar, 0)} mm`);
  const swatch = (fill: string, opacity = 1) =>
    `<rect x="${keyX}" y="${row - 12}" width="14" height="14" fill="${fill}" fill-opacity="${opacity}" stroke="${fill}"/>`;
  if (cg)
    line(
      "Centre of gravity",
      `<circle cx="${keyX + 7}" cy="${row - 5}" r="6" fill="#fff" stroke="${INK}"/><path fill="${INK}" d="M${keyX + 7} ${row - 5}v-6a6 6 0 0 1 6 6zM${keyX + 7} ${row - 5}v6a6 6 0 0 1 -6 -6z"/>`
    );
  else line("Centre of gravity not available");
  if (discs.length) line("Propeller swept disc", swatch(BLUE, 0.12));
  if (hinges.length) line("Control surface", swatch(CONTROL, 0.8));
  line("Datum, wing root leading edge", `<path stroke="${BLUE}" stroke-dasharray="5 3" d="M${keyX} ${row - 5}h16"/>`);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SHEET_WIDTH} ${sheetHeight}" width="${SHEET_WIDTH}" height="${sheetHeight}" font-family="Figtree, Helvetica, Arial, sans-serif" font-size="19" fill="${INK}">`,
    '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 1L9 5L0 9" fill="none" stroke="#14171A" stroke-width="1.4"/></marker></defs>',
    "<style>.witness{fill:none;stroke:#5A6068;stroke-width:.8}.measure{fill:none;stroke:#14171A;marker-start:url(#arrow);marker-end:url(#arrow)}</style>",
    `<rect width="${SHEET_WIDTH}" height="${sheetHeight}" fill="#F1F0EC"/>`,
    ...out.filter(Boolean),
    "</svg>",
  ].join("\n");
}

function airframeHeight(
  shell: { id: string; faces: Face[] }[],
  id: string
): [number, number] | null {
  const points = shell.find((part) => part.id === id)?.faces.flat();
  if (!points) return null;
  return [
    points.reduce((m, p) => Math.min(m, p[2]), Infinity),
    points.reduce((m, p) => Math.max(m, p[2]), -Infinity),
  ];
}
